"use client";

import { useRouter } from "next/navigation";
import { GameChat, useUnreadChat } from "./game-chat";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { attackSummary } from "@/lib/attack-luck";
import { applyStep, type TurnReplay } from "@/lib/turn-replay";
import { sendMove } from "@/lib/recover-move";
import { makeMove } from "@/app/games/[id]/actions";
import type { GameView, Move } from "@/lib/conquest";
import { fortifySources, friendlyPath, friendlyRoute, territories } from "@/lib/world";
import { MapAction, ArmyStepper } from "./map-action";
import { armyOptions, TurnPicker } from "./turn-picker";
import { useHydrated } from "./use-hydrated";
import { playerColors, WorldMap } from "./world-map";

type Snapshot = { game: GameView; revision: number };
const cardColors = { Red: "#ff918c", Green: "#85df9f", Blue: "#89bfff", Wild: "#f2b45d" };
const stages = { waiting: "Waiting to start", deploy: "Deploy armies", attack: "Attack", fortify: "Fortify", finished: "Game over" };

function remaining(deadline: number, now: number) {
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours ? `${hours}h ${minutes}m` : `${minutes}:${rest}`;
}

function MenuLayer({ mobile, close, children }: { mobile: boolean; close: () => void; children: ReactNode }) {
  const layer = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const element = layer.current;
    if (!mobile || !viewport || !element) return;

    // iOS can pan the visible area as well as shrink it when the keyboard opens.
    const fit = () => {
      Object.assign(element.style, {
        top: `${viewport.offsetTop}px`, left: `${viewport.offsetLeft}px`,
        width: `${viewport.width}px`, height: `${viewport.height}px`,
      });
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
    };
  }, [mobile]);

  const overlay = <div ref={layer} className={mobile ? "map-menu-layer mobile-chat" : "map-menu-layer"}
    onClick={close} onKeyDown={event => { if (event.key === "Escape") close(); }}>
    {children}
  </div>;
  // Size chat independently of the rotated board and its sidebar.
  return mobile ? createPortal(overlay, document.body) : overlay;
}

function AttackLine({ text, show }: { text: string; show?: () => void }) {
  const match = / · Dice were ((?:very )?(?:unlucky|lucky)|fair)( ☘️)?$/.exec(text);
  if (!match) return text;
  return <>
    {text.slice(0, match.index)} · Dice were{" "}
    <strong data-luck={match[1]}>{match[1]}{match[2] && <span aria-hidden="true">{match[2]}</span>}</strong>
    {show && <>{" "}<button type="button" className="show-dice" aria-haspopup="dialog" onClick={show}>Show dice</button></>}
  </>;
}

function DiceDetails({ rounds, close }: {
  rounds: NonNullable<GameView["turnRolls"]>[number]; close: () => void;
}) {
  return <MenuLayer mobile={false} close={close}>
    <section className="map-menu dice-details" role="dialog" aria-modal="true" aria-label="Attack dice"
      onClick={event => event.stopPropagation()}>
      <div className="map-action-heading">
        <h2>Attack dice · {rounds.length} {rounds.length === 1 ? "round" : "rounds"}</h2>
        <button autoFocus className="secondary" onClick={close}>Close</button>
      </div>
      <div className="dice-scroll" tabIndex={0} role="region" aria-label="Dice by round">
        <table>
          <thead><tr><th>Round</th><th>Attacker</th><th>Defender</th><th>Attacker lost</th><th>Defender lost</th></tr></thead>
          <tbody>{rounds.map(({ attacker, defender }, index) => {
            const pairs = Math.min(attacker.length, defender.length);
            const defeated = attacker.slice(0, pairs).filter((die, i) => die > defender[i]).length;
            return <tr key={index}>
              <th scope="row">{index + 1}</th>
              <td>{attacker.join(" ")}</td><td>{defender.join(" ")}</td>
              <td>{pairs - defeated}</td><td>{defeated}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>
    </section>
  </MenuLayer>;
}

export function ConquestBoard({ id, initial, appleMobile }: { id: string; initial: Snapshot; appleMobile: boolean }) {
  const [snapshot, setSnapshot] = useState(initial);
  const router = useRouter();
  const [menu, setMenu] = useState<"Menu" | "Chat" | "Player stats" | "Game history" | null>(null);
  const hydrated = useHydrated();
  const sideways = appleMobile || (hydrated && navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const [now, setNow] = useState<number | null>(null);
  const [selectedSource, setSource] = useState(-1);
  const [selectedTarget, setTarget] = useState(-1);
  const [diceIndex, setDiceIndex] = useState<number>();
  const [dice, setDice] = useState(3);
  const [cards, setCards] = useState<number[]>([]);
  const [bonus, setBonus] = useState(-1);
  const [trading, setTrading] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setError] = useState("");
  const [unconfirmed, setUnconfirmed] = useState<number | null>(null);
  const error = message || (unconfirmed === snapshot.revision
    ? "Move unconfirmed. Check your connection and refresh the board before retrying." : "");
  const { game, revision } = snapshot;
  const [playback, setPlayback] = useState<{
    revision: number; steps: TurnReplay["steps"]; board: GameView["board"]; index: number;
  }>();
  const replay = playback?.revision === revision ? playback : undefined;
  const step = replay?.steps[replay.index];

  function startReplay() {
    if (game.phase !== "waiting" || !game.replay?.steps.length) return;
    const { board, steps } = game.replay;
    setPlayback({ revision, steps, board: applyStep(board, steps[0]), index: 0 });
  }

  useEffect(() => {
    if (!replay) return;
    const timer = window.setTimeout(() => {
      const index = replay.index + 1;
      const next = replay.steps[index];
      setPlayback(next ? { ...replay, index, board: applyStep(replay.board, next) } : undefined);
    }, 500);
    return () => window.clearTimeout(timer);
  }, [replay]);

  const mobileChat = sideways && menu === "Chat";
  const participant = game.seat >= 0;
  const { unread, setUnread } = useUnreadChat(id, participant && menu !== "Chat");
  const marker = unread && <span className="chat-marker" role="img" aria-label="Unread chat messages" />;
  const myTurn = game.turn === game.seat && game.phase !== "finished";
  const title = game.phase === "finished" ? game.winner === null ? "Game ended" : `${game.players[game.winner].name} won the game`
    : myTurn ? "Your turn" : `${game.players[game.turn].name}’s turn`;
  const attacking = myTurn && game.phase === "attack";
  const deploying = myTurn && game.phase === "deploy";
  const fortifying = myTurn && game.phase === "fortify";
  const sourceOptions = fortifying ? fortifySources(game)
    : territories.filter(({ id }) => game.board[id].owner === game.seat && game.board[id].armies > 1);
  const isEnemy = (id: number) => game.board[id].owner !== game.seat;
  const moving = attacking || fortifying;
  const source = moving && sourceOptions.some(({ id }) => id === selectedSource) ? selectedSource : -1;
  const targetOptions = territories.filter(({ id }) => deploying ? game.board[id].owner === game.seat : attacking
    ? territories[source]?.adjacent.includes(id) && isEnemy(id)
    : game.phase === "fortify" && friendlyPath(game, source, id));
  const target = targetOptions.some(({ id }) => id === selectedTarget) ? selectedTarget : -1;
  const maxSource = (game.board[source]?.armies ?? 1) - 1;
  const occupation = game.occupation;
  const controlsDisabled = pending || (!game.practice && now !== null && now >= game.deadline);
  const occupationMax = occupation ? game.board[occupation.from].armies - 1 : 0;
  const requiredTrade = game.hand.length >= 5;
  const tradePopup = deploying && (requiredTrade || (trading && game.hasTradeSet));
  const hasPopup = tradePopup || (deploying && target >= 0 && game.troops > 0)
    || (moving && (occupation || target >= 0));
  const phaseControl: { label: string; type: "done-attacking" | "end" } | undefined = myTurn && !occupation
    ? attacking ? { label: "End attack", type: "done-attacking" }
      : fortifying ? { label: "End turn", type: "end" }
      : undefined
    : undefined;
  const territoryBonusChoices = cards.filter((card) => game.board[card]?.owner === game.seat);
  const diceLimit = Math.min(3, Math.max(1, maxSource));
  const cardLabel = (card: GameView["hand"][number]) => {
    const owned = game.board[card.id]?.owner === game.seat;
    return <span style={{ color: cardColors[card.symbol] }} title={card.symbol}>
      {owned ? <strong>{card.name}</strong> : card.name}
    </span>;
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
    setUnconfirmed(null);
    setError("");
    try {
      const result = await sendMove(revision, (expected) => makeMove(id, expected, move), async (): Promise<Snapshot> => {
        const response = await fetch(`/api/conquest/${id}`, { cache: "no-store" });
        if (!response.ok) throw new Error("Unable to refresh game");
        return response.json();
      });
      if ("game" in result) {
        setSnapshot((current) => result.revision >= current.revision ? result : current);
        if (result.game.turn !== game.turn || result.game.phase === "finished") {
          window.dispatchEvent(new Event("wartable:turn-change"));
        }
      }
      if (result.error) setError(result.error);
      else if (move.type === "trade") {
        setCards([]);
        setBonus(-1);
        setTrading("game" in result && result.game.phase === "deploy" && result.game.hasTradeSet);
      } else if (move.type !== "attack") {
        setSource(-1);
        setTarget(-1);
      }
    } catch {
      setUnconfirmed(revision);
    } finally {
      setPending(false);
    }
  }

  function chooseTerritory(id: number) {
    if (deploying) {
      if (controlsDisabled || tradePopup) return;
      if (targetOptions.some((option) => option.id === id)) {
        setError("");
        setTarget(id);
      }
    } else if (moving) {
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
    }
  }

  function selectCard(id: number) {
    const next = cards.includes(id) ? cards.filter((card) => card !== id) : [...cards.slice(-2), id];
    setCards(next);
    setBonus(next.find((card) => game.board[card]?.owner === game.seat) ?? -1);
  }

  function doneTrading() {
    setTrading(false);
    setCards([]);
    setBonus(-1);
    setError("");
  }

  const tradeControls = <>
    <small>{requiredTrade ? "Trade until you have fewer than 5 cards." : "Trading is optional."}</small>
    {game.hand.map((card) => <label className="card-option" key={card.id}>
      <input type="checkbox" checked={cards.includes(card.id)} onChange={() => selectCard(card.id)} />
      {cardLabel(card)}
    </label>)}
    {territoryBonusChoices.length > 0 && <TurnPicker label="Territory bonus" sideways={sideways}
      value={bonus} onChange={setBonus}
      options={territoryBonusChoices.map((id) => ({ value: id, label: `${territories[id].name} +2` }))} />}
    <div className="map-action-row">
      <button disabled={cards.length !== 3} onClick={() => void submit({ type: "trade", cards, bonus })}>
        Trade set (+{game.trade} armies)
      </button>
      <button type="button" className="secondary" disabled={requiredTrade} onClick={doneTrading}>Done trading</button>
    </div>
  </>;

  const activeSeat = game.phase === "finished" ? -1 : game.turn;
  const standings = game.players.map((player, index) => {
    const holdings = game.board.filter(tile => tile.owner === index);
    return { ...player, countries: holdings.length, armies: holdings.reduce((total, tile) => total + tile.armies, 0) };
  });
  const playerStats = menu === "Player stats" && (
    <div className="player-summary">
      <table aria-label="Player stats">
        <thead><tr>
          <th scope="col">Player</th>
          <th scope="col">Countries occupied</th>
          <th scope="col">Armies</th>
          <th scope="col">Cards</th>
          <th scope="col">Expected armies</th>
        </tr></thead>
        <tbody>{standings.map((player, index) => {
          return <tr key={index} aria-current={index === activeSeat ? "true" : undefined}>
            <th scope="row">
              <span className="swatch" style={{ background: playerColors[index] }} />{" "}
              {player.out ? <s>{player.name}</s> : player.name}{index === game.seat && " (you)"}
              {index === activeSeat && <small>Current turn</small>}
            </th>
            <td>{player.countries}</td>
            <td>{player.armies}</td>
            <td>{player.count}</td>
            <td>{player.nextArmies ? `+${player.nextArmies}` : "—"}</td>
          </tr>;
        })}</tbody>
      </table>
      {game.phase !== "finished" && <div className="stats-trade">
        Next card trade-in <strong>{game.trade} armies</strong>
      </div>}
      {participant && <div className="stats-hand">
        <strong>Your cards</strong>
        {game.hand.length ? <ul className="hand">{game.hand.map(card =>
          <li key={card.id}>{cardLabel(card)}</li>)}</ul> : <span>None</span>}
      </div>}
    </div>
  );
  const turnTime = game.practice
    ? <small>{game.turn === 0 ? "Gold" : "Teal"}</small>
    : <small className="turn-clock">{now === null ? "…" : remaining(game.deadline, now)} left</small>;
  const rounds = diceIndex === undefined ? undefined : game.turnRolls?.[diceIndex];
  const showDice = (index?: number) => index !== undefined && game.turnRolls?.[index]?.length
    ? () => setDiceIndex(index) : undefined;
  const history = (
      <ol reversed tabIndex={0} aria-label="Game history entries">
        {[...game.log].reverse().map((entry, index) => {
          const logIndex = game.log.length - 1 - index;
          return <li key={logIndex}><AttackLine text={entry} show={showDice(logIndex)} /></li>;
        })}
      </ol>
  );

  return <section className="game-shell" data-sideways={sideways}>
    <aside inert={mobileChat || !!rounds} className="map-sidebar" aria-label="Game controls">
      <div className="map-phase-controls">
        {replay ? <>
          <strong>Replay</strong>
          <span>{replay.index + 1} / {replay.steps.length}</span>
          {step?.legacy && <small>Partial history</small>}
        </> : game.phase === "waiting" ? <>
          {myTurn ? <button type="button" className="turn-box" disabled={controlsDisabled || !!menu}
            onClick={() => void submit({ type: "start" })}>
            {game.roundTurn === 0 ? "Start game" : "Start turn"}{turnTime}
          </button> : <div className="turn-box waiting-turn">
            <span title={title}>{title}</span>{turnTime}
          </div>}
          {!!game.replay?.steps.length &&
            <button type="button" className="secondary" disabled={controlsDisabled || !!menu}
              onClick={startReplay}>Replay</button>}
        </> : <>
          <strong>{deploying ? "Deploy" : stages[game.phase]}</strong>
          {game.phase !== "finished" && turnTime}
          {!myTurn && <span>{title}</span>}
          {deploying && <span>{game.troops} left</span>}
          {phaseControl && <button type="button" disabled={controlsDisabled || !!menu}
            onClick={() => void submit({ type: phaseControl.type })}>{phaseControl.label}</button>}
        </>}
      </div>
      {!replay && <button type="button" className="sidebar-stats" aria-label="Open player stats"
        disabled={!!menu} onClick={() => setMenu("Player stats")}>
        <span className="stat-line stat-icons" aria-hidden="true">
          <span />
          <svg viewBox="0 0 20 20"><title>Countries</title>
            <circle cx="10" cy="10" r="8" /><ellipse cx="10" cy="10" rx="3.6" ry="8" /><path d="M2 10h16" />
          </svg>
          <svg viewBox="0 0 20 20"><title>Armies</title>
            <circle cx="10" cy="3.5" r="2" fill="currentColor" stroke="none" />
            <path d="M10 7v5m-5-2 5-3 5 3m-9 8 4-6 4 6" strokeWidth="2" />
          </svg>
          <svg viewBox="0 0 20 20"><title>Cards</title>
            <rect x="4.5" y="2" width="11" height="16" rx="1.7" /><path d="M7.5 5h1m3 10h1" />
          </svg>
          <svg viewBox="0 0 20 20"><title>Expected armies</title><path d="M4 10h12M10 4v12" strokeWidth="2.4" /></svg>
        </span>
        {standings.map((player, index) => (
          <span key={index} className="stat-line" title={player.name} data-out={player.out}
            aria-current={index === activeSeat ? "true" : undefined}>
            <span className="swatch" style={{ background: playerColors[index] }} />
            <span>{player.countries}</span><span>{player.armies}</span><span>{player.count}</span>
            <span>{player.nextArmies ? `+${player.nextArmies}` : "—"}</span>
          </span>
        ))}
        {game.phase !== "finished" && <span className="sidebar-trade">Trade <b>+{game.trade}</b></span>}
      </button>}
      {!replay && <button type="button" className="secondary" aria-expanded={!!menu}
        onClick={() => setMenu(menu ? null : "Menu")}>{menu ? "Close" : "Menu"}{marker}</button>}
    </aside>
    {menu && <MenuLayer mobile={mobileChat} close={() => setMenu(null)}>
      <section className="map-menu" inert={!!rounds} aria-label={menu} onClick={(event) => event.stopPropagation()}>
        {menu === "Menu" ? <>
          <button autoFocus className="secondary" onClick={() => setMenu("Player stats")}>Player stats</button>
          <button className="secondary" disabled={!participant} title={participant ? undefined : "Players only"}
            onClick={() => setMenu("Chat")}>Chat{marker}</button>
          <button className="secondary" onClick={() => setMenu("Game history")}>Game history</button>
          <button className="secondary" onClick={() => router.push("/games")}>Back to my games</button>
        </> : <>
          <div className="map-action-heading">
            <h2>{menu}</h2>
            <button autoFocus className="secondary" onClick={() => setMenu("Menu")}>Back</button>
          </div>
          {menu === "Player stats" ? playerStats : menu === "Chat" ? (participant && <GameChat mobile={mobileChat} id={id} setUnread={setUnread} />) : history}
        </>}
      </section>
    </MenuLayer>}
    {rounds && <DiceDetails rounds={rounds} close={() => setDiceIndex(undefined)} />}
    <div className="attack-result" role="status" aria-atomic="true" inert={!!menu || !!rounds}>
      {step ? <span className="replay-action">{step.label ?? game.log[step.index].split(". Attacker lost ")[0]}</span>
        : game.lastAttack && <AttackLine text={attackSummary(game.lastAttack)} show={showDice(game.lastAttack.logIndex)} />}
    </div>
    <div className="map-frame" inert={!!menu || !!rounds}>
      <WorldMap holdings={replay?.board ?? game.board} highlights={step?.active} source={occupation?.from ?? source} target={occupation?.to ?? target}
        route={fortifying && target >= 0 ? friendlyRoute(game, source, target) : undefined}
        destinations={(moving && !occupation) || (deploying && !tradePopup)
          ? (fortifying && source < 0 ? sourceOptions : targetOptions).map(({ id }) => id) : undefined}
        onSelect={(moving || deploying) && !occupation && !tradePopup
          ? chooseTerritory : undefined}>
        {error && !hasPopup && <p className="map-error error" role="alert">{error}</p>}
        {hasPopup && <MapAction key={tradePopup ? "trade" : game.phase}
          from={tradePopup || deploying ? undefined : occupation?.from ?? source}
          to={tradePopup ? undefined : occupation?.to ?? target} holdings={game.board}
          label={tradePopup ? "Trade cards" : deploying ? "Deploy armies" : occupation ? "Move armies" : attacking ? "Attack" : "Fortify"}
          onClose={occupation || (tradePopup && requiredTrade) ? undefined : () => {
            setError("");
            if (tradePopup) doneTrading();
            else setTarget(-1);
          }}>
          {error && <p className="error" role="alert">{error}</p>}
          <fieldset disabled={controlsDisabled}>
            {tradePopup ? tradeControls : deploying ? <>
              <small>{game.troops} {game.troops === 1 ? "army" : "armies"} available</small>
              <ArmyStepper key={`deploy-${target}-${game.troops}`}
                minimum={1} maximum={game.troops} initial={game.troops} action="Deploy"
                onSubmit={(count) => void submit({ type: "deploy", to: target, count })} />
              {game.hasTradeSet && <button type="button" className="secondary"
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
              minimum={1} maximum={maxSource} initial={maxSource} action="Fortify and end turn"
              onSubmit={(count) => void submit({ type: "fortify", from: source, to: target, count })} />}
          </fieldset>
        </MapAction>}
      </WorldMap>
    </div>
  </section>;
}
