import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { auth } from "@/lib/auth";
import { readGame } from "@/lib/conquest-store";
import { ConquestBoard } from "@/components/conquest-board";

export default async function GamePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  const snapshot = await readGame(id, session?.user.id);
  if (!snapshot) notFound();
  const mobileLayout = /Android|iPhone|iPad|iPod/i.test(requestHeaders.get("user-agent") ?? "") ||
    requestHeaders.get("sec-ch-ua-platform") === '"Android"';
  return <ConquestBoard key={id} id={id} initial={snapshot} mobileLayout={mobileLayout} />;
}
