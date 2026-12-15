import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { currentTurnNumbers } from "@/lib/turn-count";

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  const noStore = { "Cache-Control": "private, no-store" };
  // A background refresh without cookies cannot disprove the count in a push.
  if (!session) return new Response(null, { status: 401, headers: noStore });
  const games = await currentTurnNumbers(session.user.id);
  return Response.json({ count: games.length, games }, { headers: noStore });
}
