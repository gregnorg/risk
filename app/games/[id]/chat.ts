"use server";

import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { chatPage, hasUnread, markRead, postChat } from "@/lib/game-chat";

async function viewer(game: string) {
  if (typeof game !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(game)) return;
  return (await auth.api.getSession({ headers: await headers() }))?.user.id;
}

function validId(id: number) {
  return Number.isInteger(id) && id > 0 && id <= 2147483647;
}

export async function checkChat(game: string) {
  const user = await viewer(game);
  return user ? hasUnread(game, user) : false;
}

export async function loadChat(game: string, before: number | null = null) {
  const user = await viewer(game);
  return user && (before === null || validId(before)) ? chatPage(game, user, before) : [];
}

export async function acknowledgeChat(game: string, id: number) {
  const user = await viewer(game);
  if (user && validId(id)) await markRead(game, user, id);
}

export async function sendChat(game: string, body: string) {
  const user = await viewer(game);
  return user && typeof body === "string" ? postChat(game, user, body) : false;
}
