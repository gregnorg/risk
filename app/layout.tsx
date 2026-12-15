import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { SignOutLink } from "@/components/sign-out-link";
import { HomeScreenOrientation, MyGamesLink } from "@/components/home-screen";
import { turnPushKeys } from "@/lib/turn-push";
import { countCurrentTurns } from "@/lib/turn-count";
import "./globals.css";

export const metadata: Metadata = {
  title: "WarTable",
  description: "A multiplayer game of world conquest.",
  appleWebApp: { capable: true, title: "WarTable" },
  icons: { apple: "/wartable-180.png" },
};

export const viewport: Viewport = { themeColor: "#101b22" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const session = await auth.api.getSession({ headers: await headers() });
  return (
    <html lang="en">
      <body>
        <div className="app-page">
          <header className="topbar">
            <Link className="brand" href="/">WarTable</Link>
            <nav aria-label="Main">
              <Link href="/games/all">Public games</Link>
              <MyGamesLink key={session?.session.id} signedIn={Boolean(session)}
                initialCount={session ? await countCurrentTurns(session.user.id) : 0}
                pushKey={session ? turnPushKeys()?.publicKey : undefined} />
              {session ? <>
                {session.user.role?.split(",").includes("admin") && <Link href="/admin">Admin</Link>}
                <Link href="/settings" className="settings-link" title="Account settings"
                  aria-label={`${session.user.username || session.user.name}, account settings`}>
                  {session.user.username || session.user.name}
                </Link>
                <SignOutLink />
              </> : <Link href="/login">Log in</Link>}
            </nav>
          </header>
          <HomeScreenOrientation />
          <main>{children}</main>
        </div>
      </body>
    </html>
  );
}
