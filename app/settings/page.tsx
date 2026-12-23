import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { gameEmailsEnabled, setGameEmails } from "@/lib/game-email";
import { SettingsForm } from "./settings-form";

async function currentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/login");
  return session.user;
}

async function saveEmails(enabled: boolean) {
  "use server";
  const user = await currentUser();
  if (typeof enabled !== "boolean") throw new Error("Invalid email preference.");
  await setGameEmails(user.id, enabled);
}

export default async function SettingsPage({ searchParams }: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await currentUser();
  const { error } = await searchParams;
  return <section className="panel auth-panel settings-panel">
    <h1>Settings</h1>
    <p>User ID <code style={{ overflowWrap: "anywhere" }}>{user.id}</code></p>
    {error && <p role="alert" className="error">The verification link could not be used. Request a new one below.</p>}
    <SettingsForm username={user.username ?? ""} email={user.email}
      gameEmails={await gameEmailsEnabled(user.id)} saveEmails={saveEmails} />
  </section>;
}
