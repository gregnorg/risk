"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import type { Move } from "@/lib/conquest";
import { submitMove } from "@/lib/conquest-store";

function isMove(value: unknown): value is Move {
  if (typeof value !== "object" || value === null || !("type" in value)) return false;
  const move = value as Record<string, unknown>;
  switch (move.type) {
    case "start": case "end": case "done-deploying": case "done-attacking":
      return true;
    case "deploy":
      return Number.isInteger(move.to) && Number.isInteger(move.count);
    case "attack":
      return Number.isInteger(move.from) && Number.isInteger(move.to) && Number.isInteger(move.dice) && typeof move.auto === "boolean";
    case "occupy":
      return Number.isInteger(move.count);
    case "fortify":
      return Number.isInteger(move.from) && Number.isInteger(move.to) && Number.isInteger(move.count);
    case "trade":
      return Array.isArray(move.cards) && move.cards.length === 3 && move.cards.every(Number.isInteger) && Number.isInteger(move.bonus);
    default:
      return false;
  }
}

export async function makeMove(id: string, revision: number, move: Move) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return { error: "Sign in to play." };
  if (typeof id !== "string" || !Number.isInteger(revision) || !isMove(move)) return { error: "Invalid action." };
  return await submitMove(id, session.user.id, revision, move) ?? { error: "Game not found." };
}
