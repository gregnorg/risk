import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { readGame } from "@/lib/conquest-store";
import { ConquestBoard } from "@/components/conquest-board";

export default async function GamePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await auth.api.getSession({ headers: await headers() });
  const snapshot = await readGame(id, session?.user.id);
  if (!snapshot) notFound();
  return <ConquestBoard key={id} id={id} initial={snapshot} />;
}
