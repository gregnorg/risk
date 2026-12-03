"use client";

import { useState } from "react";
import { connected, ROUTES, sideName, TERRITORIES, type TerritoryBoard, type TerritorySide } from "@/lib/territory";

export function TerritoryMap({ board, selected, targets = [], onSelect }: {
  board: TerritoryBoard;
  selected?: number;
  targets?: number[];
  onSelect?: (index: number) => void;
}) {
  return <div className="territory-map" role="group" aria-label="Borderlands territory map">
    {ROUTES.map(([from, to]) => {
      const a = TERRITORIES[from];
      const b = TERRITORIES[to];
      return <i key={`${from}:${to}`} className="territory-route" aria-hidden="true"
        style={{ left: `${a.x}%`, top: `${a.y}%`, width: `${Math.hypot(b.x - a.x, (b.y - a.y) * 0.58)}%`,
          transform: `rotate(${Math.atan2((b.y - a.y) * 0.58, b.x - a.x)}rad)` }} />;
    })}
    {board.map(({ owner, units }, index) => {
      const { name, x, y } = TERRITORIES[index];
      const stronghold = index === 0 || index === 6;
      const className = `territory-site territory-${owner}${targets.includes(index) ? " territory-target" : ""}`;
      const label = `${name}, ${sideName[owner]}, ${units} units${stronghold ? ", stronghold" : ""}`;
      const style = { left: `${x}%`, top: `${y}%` };
      const content = <><strong>{name}</strong><span>{units}{stronghold ? " · Fort" : ""}<span className="territory-side">{sideName[owner]}</span></span></>;
      return onSelect
        ? <button type="button" key={name} className={className} style={style} aria-label={label}
            aria-pressed={selected === index} onClick={() => onSelect(index)}>{content}</button>
        : <div key={name} className={className} style={style} aria-label={label}>{content}</div>;
    })}
  </div>;
}

export function TerritoryGame({ board, gameId, moveCount, side, action }: {
  board: TerritoryBoard;
  gameId: string;
  moveCount: number;
  side: TerritorySide | null;
  action: (formData: FormData) => void | Promise<void>;
}) {
  const [from, setFrom] = useState<number>();
  const [to, setTo] = useState<number>();
  const source = from === undefined ? undefined : board[from];
  const maxUnits = Math.min(3, (source?.units ?? 1) - 1);
  const targets = from === undefined || maxUnits < 1 ? [] : board.flatMap(({ owner }, index) =>
    owner !== side && connected(from, index) ? [index] : []);
  const target = to === undefined || !targets.includes(to) ? undefined : to;

  function select(index: number) {
    if (board[index].owner === side) {
      setFrom(index === from ? undefined : index);
      setTo(undefined);
    } else if (targets.includes(index)) {
      setTo(index === to ? undefined : index);
    }
  }

  return <>
    <TerritoryMap board={board} onSelect={side ? select : undefined} selected={target ?? from} targets={targets} />
    {side && <form action={action} className="territory-orders">
      <input type="hidden" name="gameId" value={gameId} />
      <input type="hidden" name="move_count" value={moveCount} />
      <input type="hidden" name="from" value={from ?? -1} />
      <input type="hidden" name="to" value={target ?? from ?? -1} />
      {from === undefined ? <p>You command {sideName[side]}. Select one of your territories.</p> : target === undefined ? <>
        <p>{TERRITORIES[from].name} selected. {targets.length > 0 && "Select a highlighted enemy territory to attack."}</p>
        <button className="button" name="order" value="reinforce" disabled={(source?.units ?? 5) >= 5}>Reinforce {TERRITORIES[from].name}</button>
      </> : <>
        <p>Attack {TERRITORIES[target].name} from {TERRITORIES[from].name}.</p>
        <label>Units to send
          <select key={from} name="units" defaultValue={maxUnits}>
            {Array.from({ length: maxUnits }, (_, index) => <option key={index + 1}>{index + 1}</option>)}
          </select>
        </label>
        <button className="button" name="order" value="attack">Roll for battle</button>
      </>}
    </form>}
    <details className="territory-rules">
      <summary>How to play Borderlands</summary>
      <p>Blue protects Northwatch. Orange protects Ember Fort. Capture the enemy fort to win.</p>
      <p>On each turn, reinforce one of your territories with two units up to five, or send one to three units against a connected enemy territory. Leave at least one unit behind.</p>
      <p>Each side rolls one die. The attacker adds the units sent, and the defender adds up to three stationed units. A higher attack removes up to one defender per unit sent. A tie or a higher defense costs the attacker one unit. When the final defender falls, the units sent occupy the territory.</p>
    </details>
  </>;
}
