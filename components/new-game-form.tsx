"use client";

import { useActionState, useState } from "react";
import { startGame } from "@/app/games/new/actions";

export function NewGameForm({ players }: { players: { id: string; name: string }[] }) {
  const [error, action, pending] = useActionState(startGame, "");
  const [selected, setSelected] = useState([""]);
  return <form action={action} className="stack">
    {selected.map((player, index) => <label key={index}>Opponent {index + 1}
      <select name="player" required value={player} onChange={(event) => {
        const id = event.target.value;
        setSelected((current) => current.map((value, i) => i === index ? id : value));
      }}>
        <option value="">Choose a player</option>
        {players.filter(({ id }) => id === player || !selected.includes(id)).map(({ id, name }) =>
          <option key={id} value={id}>{name}</option>)}
      </select>
    </label>)}
    <div className="actions">
      {selected.length < Math.min(5, players.length) && <button type="button" className="secondary"
        onClick={() => setSelected([...selected, ""])}>Add opponent</button>}
      {selected.length > 1 && <button type="button" className="secondary"
        onClick={() => setSelected(selected.slice(0, -1))}>Remove last</button>}
    </div>
    {error && <p className="error" role="alert">{error}</p>}
    <button disabled={pending || selected.some((player) => !player)}>Start game</button>
  </form>;
}
