import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { countCurrentTurns } from "@/lib/conquest-store";

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  const count = session ? await countCurrentTurns(session.user.id) : 0;

  return Response.json({ count }, { headers: { "Cache-Control": "private, no-store" } });
}
