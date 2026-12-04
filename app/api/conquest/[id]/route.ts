import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { readGame } from "@/lib/conquest-store";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth.api.getSession({ headers: await headers() });
  const result = await readGame((await params).id, session?.user.id);
  return Response.json(result, { status: result ? 200 : 404, headers: { "Cache-Control": "private, no-store" } });
}
