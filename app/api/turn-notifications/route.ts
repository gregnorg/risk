import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { hasTurnSubscription, readPushSubscription, saveTurnSubscription, turnPushKeys } from "@/lib/turn-push";

const noStore = { "Cache-Control": "private, no-store" };

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return new Response(null, { status: 401, headers: noStore });
  const enabled = await hasTurnSubscription(session.session.id);
  return Response.json({ enabled }, { headers: noStore });
}

export async function POST(request: Request) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return new Response(null, { status: 401, headers: noStore });
  if (!turnPushKeys()) return new Response(null, { status: 503, headers: noStore });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return new Response(null, { status: 415, headers: noStore });
  }

  const subscription = readPushSubscription(await request.json().catch(() => null));
  if (!subscription) return new Response(null, { status: 400, headers: noStore });
  const saved = await saveTurnSubscription(session.session.id, subscription);
  return new Response(null, { status: saved ? 204 : 401, headers: noStore });
}
