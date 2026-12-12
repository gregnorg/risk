"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { makeMove } from "@/app/games/[id]/actions";
import type { GameView, Move } from "@/lib/conquest";
import { friendlyPath, friendlyRoute, regions, territories } from "@/lib/world";
import { MapAction, ArmyStepper } from "./map-action";
import { armyOptions, TurnPicker } from "./turn-picker";
import { useHydrated } from "./use-hydrated";
import { playerColors, WorldMap } from "./world-map";

type Snapshot = { game: GameView; revision: number };
const stages = { waiting: "Waiting to start", deploy: "Deploy armies", attack: "Attack", fortify: "Fortify", finished: "Game over" };

function territoryOptions(choices: { id: number; name: string }[], placeholder?: string) {
  const options = choices.map(({ id, name }) => ({ value: id, label: name }));
  return placeholder === undefined ? options : [{ value: -1, label: placeholder }, ...options];
}

function remaining(deadline: number, now: number) {
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours ? `${hours}h ${minutes}m` : `${minutes}:${rest}`;
}

export function ConquestBoard({ id, initial, appleMobile }: { id: string; initial: Snapshot; appleMobile: boolean }) {
  const [snapshot, setSnapshot] = useState(initial);
  const [manualSideways, setManualSideways] = useState(false);
  const [menu, setMenu] = useState<"Menu" | "Player stats" | "Game history" | null>(null);
  const hydrated = useHydrated();
  const automaticSideways = appleMobile || (hydrated && navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const sideways = automaticSideways || manualSideways;
  const [now, setNow] = useState<number | null>(null);
  const [selectedSource, setSource] = useState(-1);
  const [selectedTarget, setTarget] = useState(-1);
  const [dice, setDice] = useState(3);
  const [cards, setCards] = useState<number[]>([]);
  const [bonus, setBonus] = useState(-1);
  const [trading, setTrading] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const { game, revision } = snapshot;
  const myTurn = game.turn === game.seat && game.phase !== "finished";
  const participant = game.seat >= 0;
  const title = game.phase === "finished" ? game.winner === null ? "Game ended" : `${game.players[game.winner].name} conquered the world`
    : myTurn ? "Your turn" : `${game.players[game.turn].name}’s turn`;
  const attacking = myTurn && game.phase === "attack";
  const deploying = myTurn && game.phase === "deploy";
  const fortifying = myTurn && game.phase === "fortify";
  const sourceOptions = territories.filter(({ id }) => game.board[id].owner === game.seat && game.board[id].armies > 1);
  const isEnemy = (id: number) => game.board[id].owner !== game.seat;
  const touchAction = automaticSideways && (attacking || fortifying);
  const touchDeployment = automaticSideways && deploying;
  const source = touchAction && !sourceOptions.some(({ id }) => id === selectedSource) ? -1
    : !touchAction && attacking && !sourceOptions.some(({ id }) => id === selectedSource)
    ? sourceOptions.find(({ adjacent }) => adjacent.some(isEnemy))?.id ?? sourceOptions[0]?.id ?? -1
    : selectedSource;
  const targetOptions = territories.filter(({ id }) => deploying ? game.board[id].owner === game.seat : attacking
    ? territories[source]?.adjacent.includes(id) && isEnemy(id)
    : game.phase === "fortify" && friendlyPath(game, source, id));
  const target = (touchAction || touchDeployment) && !targetOptions.some(({ id }) => id === selectedTarget) ? -1
    : !touchAction && attacking && !targetOptions.some(({ id }) => id === selectedTarget)
    ? targetOptions[0]?.id ?? -1
    : selectedTarget;
  const maxSource = (game.board[source]?.armies ?? 1) - 1;
  const occupation = game.occupation;
  const controlsDisabled = pending || (now !== null && now >= game.deadline);
  const occupationMax = occupation ? game.board[occupation.from].armies - 1 : 0;
  const requiredTrade = game.hand.length >= 5;
  const tradePopup = touchDeployment && game.hand.length >= 3 && (requiredTrade || trading);
  const hasPopup = tradePopup || (touchDeployment && target >= 0 && game.troops > 0)
    || (touchAction && (occupation || target >= 0));
  const phaseControl: { label: string; type: "start" | "done-attacking" | "end" } | undefined = myTurn && !occupation
    ? game.phase === "waiting" ? { label: game.roundTurn === 0 ? "Start game" : "Start turn", type: "start" }
      : attacking ? { label: "End attack", type: "done-attacking" }
      : fortifying ? { label: "End turn", type: "end" }
      : undefined
    : undefined;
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
      else if (automaticSideways && (move.type === "deploy" || move.type === "occupy")) {
        setSource(-1);
        setTarget(-1);
      } else if (move.type === "occupy" && occupation && "game" in result && result.game.phase !== "finished") {
        setSource(result.game.board[occupation.to].armies > 1 ? occupation.to : -1);
        setTarget(-1);
      } else if (move.type === "deploy" && "game" in result && result.game.phase === "attack") { setSource(-1); setTarget(-1); }
      else if (move.type === "trade") { setCards([]); setBonus(-1); setTrading(false); }
      else if (move.type === "start" || move.type === "done-attacking" || move.type === "fortify" || move.type === "end") {
        setSource(-1);
        setTarget(-1);
      }
    } catch {
      setError("The action could not be confirmed. Check the board before retrying.");
    } finally {
      setPending(false);
    }
  }

  function chooseTerritory(id: number) {
    if (touchDeployment) {
      if (controlsDisabled || tradePopup) return;
      if (targetOptions.some((option) => option.id === id)) {
        setError("");
        setTarget(id);
      }
    } else if (touchAction) {
      if (controlsDisabled || occupation) return;
      if (targetOptions.some((option) => option.id === id)) {
        setError("");
        setTarget(id);
      } else if (sourceOptions.some((option) => option.id === id)
        && (!attacking || territories[id].adjacent.some(isEnemy))) {
        setError("");
        setSource(id === source ? -1 : id);
        setTarget(-1);
      }
    } else if (game.phase === "deploy") {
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

  const tradeControls = <>
    <p>The next set is worth {game.trade} armies.</p>
    {game.hand.map((card) => <label className="card-option" key={card.id}>
      <input type="checkbox" checked={cards.includes(card.id)} onChange={() => selectCard(card.id)} />
      {cardLabel(card)}
    </label>)}
    {territoryBonusChoices.length > 0 && <TurnPicker label="Territory bonus" sideways={sideways}
      value={bonus} onChange={setBonus}
      options={territoryBonusChoices.map((id) => ({ value: id, label: `${territories[id].name} +2` }))} />}
    <button disabled={cards.length !== 3} onClick={() => void submit({ type: "trade", cards, bonus })}>Trade set</button>
  </>;

  const playerStats = (
    <div className="player-summary">
      <ul className="player-list" aria-label="Players">{game.players.map((player, index) => (
        <li key={index} className={game.turn === index && game.phase !== "finished" ? "current-player" : ""}>
          <span className="swatch" style={{ background: playerColors[index] }} />
          <strong>{player.name}{index === game.seat && " (you)"}</strong>
          <span>{player.out ? "Eliminated" : `${player.count} ${player.count === 1 ? "card" : "cards"}`}</span>
          {!player.out && game.phase !== "finished" && <span>+{player.nextArmies} armies next turn</span>}
        </li>
      ))}</ul>
      {automaticSideways && game.hand.length > 0 && <details>
        <summary>Your cards ({game.hand.length})</summary>
        <ul className="hand">{game.hand.map((card) => <li key={card.id}>{cardLabel(card)}</li>)}</ul>
      </details>}
    </div>
  );
  const history = (
      <ol reversed tabIndex={0} aria-label="Game history entries">
        {[...game.log].reverse().map((entry, index) => <li key={game.log.length - index}>{entry}</li>)}
      </ol>
  );

  return <section className="game-shell" data-sideways={sideways} data-map-only={automaticSideways}>
    {!automaticSideways && <button type="button" className="secondary sideways-toggle" onClick={() => setManualSideways(!manualSideways)}>
      {manualSideways ? "Exit sideways mode" : "Sideways mode"}
    </button>}
    <div className="game-columns">
      <div>
        {automaticSideways && <aside className="map-sidebar" aria-label="Game controls">
          <div className="map-phase-controls">
            <strong>{game.phase === "waiting" ? "Waiting" : deploying ? "Deploy" : stages[game.phase]}</strong>
            {!myTurn && <span>{title}</span>}
            {deploying && <span>{game.troops} left</span>}
            {phaseControl && <button type="button" disabled={controlsDisabled || !!menu}
              onClick={() => void submit({ type: phaseControl.type })}>{phaseControl.label}</button>}
          </div>
          <button type="button" className="secondary" aria-expanded={!!menu}
            onClick={() => setMenu(menu ? null : "Menu")}>{menu ? "Close" : "Menu"}</button>
        </aside>}
        {automaticSideways && menu && <div className="map-menu-layer" onClick={() => setMenu(null)}
          onKeyDown={(event) => { if (event.key === "Escape") setMenu(null); }}>
          <section className="map-menu" aria-label={menu} onClick={(event) => event.stopPropagation()}>
            {menu === "Menu" ? <>
              <button autoFocus className="secondary" onClick={() => setMenu("Player stats")}>Player stats</button>
              <Link href="/games">Back to my games</Link>
              <button className="secondary" onClick={() => setMenu("Game history")}>Game history</button>
            </> : <>
              <div className="map-action-heading">
                <h2>{menu}</h2>
                <button autoFocus className="secondary" onClick={() => setMenu("Menu")}>Back</button>
              </div>
              {menu === "Player stats" ? playerStats : history}
            </>}
          </section>
        </div>}
        <div className="map-frame" inert={automaticSideways && !!menu}>
          <WorldMap holdings={game.board} source={occupation?.from ?? source} target={occupation?.to ?? target}
            route={touchAction && game.phase === "fortify" && target >= 0 ? friendlyRoute(game, source, target) : undefined}
            destinations={(touchAction && !occupation) || (touchDeployment && !tradePopup)
              ? targetOptions.map(({ id }) => id) : undefined}
            onSelect={myTurn && !occupation && (!automaticSideways || ((touchAction || touchDeployment) && !tradePopup))
              ? chooseTerritory : undefined}>
            {automaticSideways && error && !hasPopup && <p className="map-error error" role="alert">{error}</p>}
            {hasPopup && <MapAction key={tradePopup ? "trade" : game.phase}
              from={tradePopup || touchDeployment ? undefined : occupation?.from ?? source}
              to={tradePopup ? undefined : occupation?.to ?? target} holdings={game.board}
              label={tradePopup ? "Trade cards" : touchDeployment ? "Deploy armies" : occupation ? "Move armies" : attacking ? "Attack" : "Fortify"}
              onClose={occupation || (tradePopup && requiredTrade) ? undefined : () => {
                setError("");
                if (tradePopup) setTrading(false);
                else setTarget(-1);
              }}>
              {error && <p className="error" role="alert">{error}</p>}
              <fieldset disabled={controlsDisabled}>
                {tradePopup ? tradeControls : touchDeployment ? <>
                  <small>{game.troops} {game.troops === 1 ? "army" : "armies"} available</small>
                  <ArmyStepper key={`deploy-${target}-${game.troops}`}
                    minimum={1} maximum={game.troops} initial={game.troops} action="Deploy"
                    onSubmit={(count) => void submit({ type: "deploy", to: target, count })} />
                  {game.hand.length >= 3 && <button type="button" className="secondary"
                    onClick={() => { setError(""); setTrading(true); }}>Trade cards</button>}
                </> : occupation ? <ArmyStepper key={`occupy-${occupation.from}-${occupation.to}-${occupationMax}`}
                  minimum={occupation.minimum} maximum={occupationMax} initial={occupationMax} action="Move armies"
                  onSubmit={(count) => void submit({ type: "occupy", count })} />
                : attacking ? <>
                  <div className="map-action-row" role="group" aria-label="Attack dice">
                    <span>Dice</span>
                    {armyOptions(1, diceLimit).map(({ value }) => <button type="button" className="secondary"
                      key={value} aria-pressed={Math.min(dice, diceLimit) === value} onClick={() => setDice(value)}>{value}</button>)}
                  </div>
                  <div className="map-action-row">
                    <button onClick={() => void submit({ type: "attack", from: source, to: target, dice: Math.min(dice, diceLimit), auto: false })}>Attack</button>
                    <button className="secondary" disabled={maxSource < 3}
                      onClick={() => void submit({ type: "attack", from: source, to: target, dice: 3, auto: true })}>Auto attack</button>
                  </div>
                </> : <ArmyStepper key={`fortify-${source}-${target}-${maxSource}`}
                  minimum={1} maximum={maxSource} initial={1} action="Fortify and end turn"
                  onSubmit={(count) => void submit({ type: "fortify", from: source, to: target, count })} />}
              </fieldset>
            </MapAction>}
          </WorldMap>
        </div>
        {!automaticSideways && <>
          <ul className="region-list" aria-label="Region bonuses">{regions.map((region) => (
            <li key={region.name}><span className="swatch" style={{ background: region.color }} />{region.name} +{region.bonus}</li>
          ))}</ul>
          {(game.board[source] || game.board[target]) && <p className="map-selection">
            {[source, target].filter((value) => value >= 0).map(holdingLabel).join(" / ")}
          </p>}

          <div className="section-heading">
            <div><h1>{title}</h1><p className="game-phase">{stages[game.phase]}</p></div>
          </div>

        </>}
        {!automaticSideways && playerStats}
      </div>

      {!automaticSideways && <aside className="panel turn-panel">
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
            <TurnPicker key={`${occupation.from}-${occupation.to}-${occupationMax}`} sideways={sideways}
              label={`Move into ${territories[occupation.to].name}`} name="armies" defaultValue={occupationMax}
              options={armyOptions(occupation.minimum, occupationMax)} />
            <button>Move armies</button>
          </form>}
          {!game.occupation && game.phase === "deploy" && <>
            <p>{game.troops} armies available</p>
            {requiredTrade && <p>Trade in a set before continuing.</p>}
            {!requiredTrade && <form className="stack" onSubmit={(event) => {
              event.preventDefault();
              void submit({ type: "deploy", to: target, count: Number(new FormData(event.currentTarget).get("armies")) });
            }}>
              <TurnPicker label="Territory" sideways={sideways}
                value={game.board[target]?.owner === game.seat ? target : -1} onChange={setTarget}
                options={territoryOptions(territories.filter(({ id }) => game.board[id].owner === game.seat), "Select territory")} />
              {game.troops > 0 && <>
                <TurnPicker key={game.troops} label="Armies" sideways={sideways} name="armies"
                  defaultValue={game.troops} options={armyOptions(1, game.troops)} />
                <button disabled={game.board[target]?.owner !== game.seat}>Deploy</button>
              </>}
            </form>}
          </>}
          {!occupation && (game.phase === "attack" || game.phase === "fortify") && <div className="stack">
            <TurnPicker label="From" sideways={sideways} value={game.board[source]?.owner === game.seat ? source : -1}
              onChange={(value) => { setSource(value); setTarget(-1); }}
              options={territoryOptions(sourceOptions, attacking && sourceOptions.length ? undefined : attacking ? "" : "Select territory")} />
            <TurnPicker label="To" sideways={sideways} value={target} onChange={setTarget}
              options={territoryOptions(targetOptions, attacking && targetOptions.length ? undefined : attacking ? "" : "Select territory")} />
            {game.phase === "attack" ? <>
              <TurnPicker label="Attack dice" sideways={sideways} value={Math.min(dice, diceLimit)}
                onChange={setDice} options={armyOptions(1, diceLimit)} />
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
                {maxSource > 0 && <TurnPicker key={`${source}-${target}-${maxSource}`} label="Armies"
                  sideways={sideways} name="armies" defaultValue={maxSource} options={armyOptions(1, maxSource)} />}
                <button disabled={!connectedFortification || maxSource < 1}>Fortify and end turn</button>
              </form>
              <button className="secondary" onClick={() => void submit({ type: "end" })}>End turn</button>
            </>}
          </div>}
          {!game.occupation && game.phase === "deploy" && game.hand.length >= 3 && <div className="trade-controls stack">
            <h3>Trade cards</h3>
            {tradeControls}
          </div>}
        </fieldset>}
        {participant && !(myTurn && game.phase === "deploy" && !game.occupation && game.hand.length >= 3) && <div className="trade-controls">
          <h3>Your cards</h3>
          {game.hand.length ? <ul className="hand">{game.hand.map((card) => <li key={card.id}>{cardLabel(card)}</li>)}</ul> : <p>No cards yet.</p>}
        </div>}
      </aside>}
    </div>
    {!automaticSideways && <details className="panel history">
      <summary><h2>Game history</h2></summary>
      {history}
    </details>}
  </section>;
}
