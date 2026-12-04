"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { MoveError } from "@/lib/conquest";
import { createGame } from "@/lib/conquest-store";

export async function startGame(_: string, form: FormData): Promise<string> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  const players = form.getAll("player").filter((id): id is string => typeof id === "string" && id !== "");
  let id: string;
  try {
    id = await createGame(session.user.id, players);
  } catch (error) {
    if (error instanceof MoveError) return error.message;
    throw error;
  }
  redirect(`/games/${id}`);
}
