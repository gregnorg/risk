"use client";

import { useEffect, useState } from "react";
import { makeMove } from "@/app/games/[id]/actions";
import type { GameView, Move } from "@/lib/conquest";
import { friendlyPath, regions, territories } from "@/lib/world";
import { playerColors, WorldMap } from "./world-map";

type Snapshot = { game: GameView; revision: number };
const stages = { waiting: "Waiting to start", deploy: "Deploy armies", attack: "Attack", fortify: "Fortify", finished: "Game over" };

function remaining(deadline: number, now: number) {
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours ? `${hours}h ${minutes}m` : `${minutes}:${rest}`;
}

export function ConquestBoard({ id, initial }: { id: string; initial: Snapshot }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [sideways, setSideways] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  const [selectedSource, setSource] = useState(-1);
  const [selectedTarget, setTarget] = useState(-1);
  const [dice, setDice] = useState(3);
  const [cards, setCards] = useState<number[]>([]);
  const [bonus, setBonus] = useState(-1);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const { game, revision } = snapshot;
  const myTurn = game.turn === game.seat && game.phase !== "finished";
  const participant = game.seat >= 0;
  const title = game.phase === "finished" ? game.winner === null ? "Game ended" : `${game.players[game.winner].name} conquered the world`
    : myTurn ? "Your turn" : `${game.players[game.turn].name}’s turn`;
  const attacking = myTurn && game.phase === "attack";
  const sourceOptions = territories.filter(({ id }) => game.board[id].owner === game.seat && game.board[id].armies > 1);
  const isEnemy = (id: number) => game.board[id].owner !== game.seat;
  const source = attacking && !sourceOptions.some(({ id }) => id === selectedSource)
    ? sourceOptions.find(({ adjacent }) => adjacent.some(isEnemy))?.id ?? sourceOptions[0]?.id ?? -1
    : selectedSource;
  const targetOptions = territories.filter(({ id }) => attacking
    ? territories[source]?.adjacent.includes(id) && isEnemy(id)
    : game.phase === "fortify" && friendlyPath(game, source, id));
  const target = attacking && !targetOptions.some(({ id }) => id === selectedTarget)
    ? targetOptions[0]?.id ?? -1
    : selectedTarget;
  const maxSource = (game.board[source]?.armies ?? 1) - 1;
  const occupation = game.occupation;
  const occupationMax = occupation ? game.board[occupation.from].armies - 1 : 0;
  const requiredTrade = game.hand.length >= 5;
  const territoryBonusChoices = cards.filter((card) => game.board[card]?.owner === game.seat);
  const diceLimit = Math.min(3, Math.max(1, maxSource));
  const connectedFortification = friendlyPath(game, source, target);
  const holdingLabel = (index: number) => {
    const { owner, armies } = game.board[index];
    return `${territories[index].name} · ${owner === null ? "Neutral" : game.players[owner].name} · ${armies}`;
  };
  const cardLabel = (card: GameView["hand"][number]) => {
    const territory = territories[card.id];
    const color = territory ? regions[territory.region].color : undefined;
    const owned = territory && game.board[card.id]?.owner === game.seat;
    return <span style={{ color, fontWeight: owned ? 700 : undefined }}>{card.name} · {card.symbol}</span>;
  };

  useEffect(() => {
    const updateClock = () => setNow(Date.now());
    const tick = window.setInterval(updateClock, 250);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    if (game.phase === "finished") return;
    const controller = new AbortController();
    const interval = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const response = await fetch(`/api/conquest/${id}`, { signal: controller.signal });
        if (!response.ok) return;
        const next: Snapshot = await response.json();
        setSnapshot((current) => next.revision >= current.revision ? next : current);
      } catch {
        // The next refresh can recover an interrupted connection.
      }
    }, 3000);
    return () => { window.clearInterval(interval); controller.abort(); };
  }, [game.phase, id]);

  async function submit(move: Move) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      const result = await makeMove(id, revision, move);
      if ("game" in result) {
        setSnapshot((current) => result.revision >= current.revision ? result : current);
        if (result.game.turn !== game.turn || result.game.phase === "finished") {
          window.dispatchEvent(new Event("wartable:turn-change"));
        }
      }
      if (result.error) setError(result.error);
      else if (move.type === "occupy" && occupation && "game" in result && result.game.phase !== "finished") {
        if (result.game.board[occupation.to].armies > 1) setSource(occupation.to);
        setTarget(-1);
      } else if (move.type === "deploy" && "game" in result && result.game.phase === "attack") setTarget(-1);
      else if (move.type === "trade") { setCards([]); setBonus(-1); }
    } catch {
      setError("The action could not be confirmed. Check the board before retrying.");
    } finally {
      setPending(false);
    }
  }

  function chooseTerritory(id: number) {
    if (game.phase === "deploy") {
      setTarget(id);
    } else if (attacking) {
      if (sourceOptions.some((option) => option.id === id)) {
        setSource(id);
        setTarget(-1);
      } else if (targetOptions.some((option) => option.id === id)) {
        setTarget(id);
      }
    } else if (game.board[id].owner === game.seat && (source < 0 || target >= 0 || id === source)) {
      setSource(id);
      setTarget(-1);
    } else {
      setTarget(id);
    }
  }

  function selectCard(id: number) {
    const next = cards.includes(id) ? cards.filter((card) => card !== id) : [...cards.slice(-2), id];
    setCards(next);
    setBonus(next.find((card) => game.board[card]?.owner === game.seat) ?? -1);
  }

  const timer = game.phase !== "finished" && (
    <div className="timer" title={new Date(game.deadline).toISOString()}>
      <span>{game.phase === "waiting" ? "Start within" : "Time remaining"}</span>
      <strong>{now === null ? "…" : remaining(game.deadline, now)}</strong>
    </div>
  );

  return <section className="game-shell" data-sideways={sideways}>
    <button type="button" className="secondary sideways-toggle" onClick={() => setSideways(!sideways)}>
      {sideways ? "Exit sideways mode" : "Sideways mode"}
    </button>
    <div className="game-columns">
      <div>
        <div className="map-frame">
          <WorldMap holdings={game.board} source={game.occupation?.from ?? source} target={game.occupation?.to ?? target} onSelect={chooseTerritory} />
        </div>
        <ul className="region-list" aria-label="Region bonuses">{regions.map((region) => (
          <li key={region.name}><span className="swatch" style={{ background: region.color }} />{region.name} +{region.bonus}</li>
        ))}</ul>
        {(game.board[source] || game.board[target]) && <p className="map-selection">
          {[source, target].filter((value) => value >= 0).map(holdingLabel).join(" / ")}
        </p>}

        <div className="section-heading">
          <div><h1>{title}</h1><p className="game-phase">{stages[game.phase]}</p></div>
        </div>

        <ul className="player-list" aria-label="Players">{game.players.map((player, index) => (
          <li key={player.name} className={game.turn === index && game.phase !== "finished" ? "current-player" : ""}>
            <span className="swatch" style={{ background: playerColors[index] }} />
            <strong>{player.name}{index === game.seat && " (you)"}</strong>
            <span>{player.out ? "Eliminated" : `${player.count} ${player.count === 1 ? "card" : "cards"}`}</span>
          </li>
        ))}</ul>
      </div>

      <aside className="panel turn-panel">
        <h2>{myTurn ? "Turn controls" : "Game status"}</h2>
        {(!myTurn || game.phase !== "waiting") && timer}
        {!myTurn && <p>{game.phase === "finished" ? title : participant ? "Actions unlock on your turn." : "Watching live."}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {myTurn && <fieldset disabled={pending || (now !== null && now >= game.deadline)}>
          {game.phase === "waiting" && <div className="actions start-turn">
            <button onClick={() => {
              setSource(-1); setTarget(-1); void submit({ type: "start" });
            }}>Start turn</button>
            {timer}
          </div>}
          {occupation && <form className="stack" onSubmit={(event) => {
            event.preventDefault();
            void submit({ type: "occupy", count: Number(new FormData(event.currentTarget).get("armies")) });
          }}>
            <label>Move into {territories[occupation.to].name}
              <select key={`${occupation.from}-${occupation.to}`} name="armies" defaultValue={occupationMax} required>
                {Array.from({ length: occupationMax - occupation.minimum + 1 }, (_, index) => {
                  const armies = occupation.minimum + index;
                  return <option key={armies} value={armies}>{armies}</option>;
                })}
              </select>
            </label>
            <button>Move armies</button>
          </form>}
          {!game.occupation && game.phase === "deploy" && <>
            <p>{game.troops} armies available</p>
            {requiredTrade && <p>Trade in a set before continuing.</p>}
            {!requiredTrade && <form className="stack" onSubmit={(event) => {
              event.preventDefault();
              void submit({ type: "deploy", to: target, count: Number(new FormData(event.currentTarget).get("armies")) });
            }}>
              <label>Territory
                <select aria-label="Territory" value={game.board[target]?.owner === game.seat ? target : -1} onChange={(event) => setTarget(Number(event.target.value))}>
                  <option value={-1}>Select territory</option>
                  {territories.filter(({ id }) => game.board[id].owner === game.seat).map(({ id, name }) =>
                    <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
              {game.troops > 0 && <>
                <label>Armies
                  <select key={game.troops} name="armies" defaultValue={game.troops} required>
                    {Array.from({ length: game.troops }, (_, index) => {
                      const armies = index + 1;
                      return <option key={armies} value={armies}>{armies}</option>;
                    })}
                  </select>
                </label>
                <button disabled={game.board[target]?.owner !== game.seat}>Deploy</button>
              </>}
            </form>}
          </>}
          {!game.occupation && (game.phase === "attack" || game.phase === "fortify") && <div className="stack">
            <label>From
              <select aria-label="From" value={game.board[source]?.owner === game.seat ? source : -1} onChange={(event) => {
                setSource(Number(event.target.value)); setTarget(-1);
              }}>
                {(!attacking || sourceOptions.length === 0) && <option value={-1}>{attacking ? "" : "Select territory"}</option>}
                {sourceOptions.map(({ id, name }) =>
                  <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label>To
              <select aria-label="To" value={target} onChange={(event) => setTarget(Number(event.target.value))}>
                {(!attacking || targetOptions.length === 0) && <option value={-1}>{attacking ? "" : "Select territory"}</option>}
                {targetOptions.map(({ id, name }) =>
                  <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            {game.phase === "attack" ? <>
              <label>Attack dice
                <select aria-label="Attack dice" value={Math.min(dice, diceLimit)} onChange={(event) => setDice(Number(event.target.value))}>
                  {Array.from({ length: diceLimit }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
                </select>
              </label>
              <div className="actions">
                <button disabled={target < 0 || maxSource < 1} onClick={() => void submit({ type: "attack", from: source, to: target, dice: Math.min(dice, diceLimit), auto: false })}>Attack</button>
                <button disabled={target < 0 || maxSource < 3} className="secondary"
                  onClick={() => void submit({ type: "attack", from: source, to: target, dice: 3, auto: true })}>Auto attack</button>
              </div>
              <button className="secondary" onClick={() => {
                setSource(-1); setTarget(-1); void submit({ type: "done-attacking" });
              }}>Finish attacking</button>
            </> : <>
              <form className="stack" onSubmit={(event) => {
                event.preventDefault();
                if (!connectedFortification || maxSource < 1) return;
                const count = Number(new FormData(event.currentTarget).get("armies"));
                void submit({ type: "fortify", from: source, to: target, count });
              }}>
                {maxSource > 0 && <label>Armies
                  <select key={`${source}-${target}-${maxSource}`} name="armies" defaultValue={maxSource} required>
                    {Array.from({ length: maxSource }, (_, index) => {
                      const armies = index + 1;
                      return <option key={armies} value={armies}>{armies}</option>;
                    })}
                  </select>
                </label>}
                <button disabled={!connectedFortification || maxSource < 1}>Fortify and end turn</button>
              </form>
              <button className="secondary" onClick={() => void submit({ type: "end" })}>End turn</button>
            </>}
          </div>}
          {!game.occupation && game.phase === "deploy" && game.hand.length >= 3 && <div className="trade-controls stack">
            <h3>Trade cards</h3>
            <p>The next set is worth {game.trade} armies.</p>
            {game.hand.map((card) => <label className="card-option" key={card.id}>
              <input type="checkbox" checked={cards.includes(card.id)} onChange={() => selectCard(card.id)} />
              {cardLabel(card)}
            </label>)}
            {territoryBonusChoices.length > 0 && <label>Territory bonus
              <select aria-label="Territory bonus" value={bonus} onChange={(event) => setBonus(Number(event.target.value))}>
                {territoryBonusChoices.map((card) => <option key={card} value={card}>{territories[card].name} +2</option>)}
              </select>
            </label>}
            <button disabled={cards.length !== 3} onClick={() => void submit({ type: "trade", cards, bonus })}>Trade set</button>
          </div>}
        </fieldset>}
        {participant && !(myTurn && game.phase === "deploy" && !game.occupation && game.hand.length >= 3) && <div className="trade-controls">
          <h3>Your cards</h3>
          {game.hand.length ? <ul className="hand">{game.hand.map((card) => <li key={card.id}>{cardLabel(card)}</li>)}</ul> : <p>No cards yet.</p>}
        </div>}
      </aside>
    </div>
    <details className="panel history">
      <summary><h2>Game history</h2></summary>
      <ol reversed tabIndex={0} aria-label="Game history entries">
        {[...game.log].reverse().map((entry, index) => <li key={game.log.length - index}>{entry}</li>)}
      </ol>
    </details>
  </section>;
}
