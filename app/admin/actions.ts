"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { reconcileDeletedPlayers } from "@/lib/conquest-store";
import { auth } from "@/lib/auth";

export async function deletePlayer(form: FormData) {
  const userId = form.get("userId");
  if (typeof userId !== "string" || !userId) redirect("/admin?result=failed");

  try {
    await auth.api.removeUser({ headers: await headers(), body: { userId } });
  } catch {
    redirect("/admin?result=failed");
  }
  // Maintenance retries if the account was deleted but game cleanup was interrupted.
  await reconcileDeletedPlayers().catch(error => console.error("Game cleanup pending", error));
  redirect("/admin?result=deleted");
}
