"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useHydrated } from "./use-hydrated";

function installed() {
  return window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

async function setBadge(count: number) {
  try {
    if (count === 0) await navigator.clearAppBadge?.();
    else await navigator.setAppBadge?.(count);
  } catch {
    // The in-app count remains available when the platform badge is unavailable.
  }
}

export function HomeScreenOrientation() {
  const hydrated = useHydrated();

  useEffect(() => {
    if (!installed()) return;
    const orientation = screen.orientation as (ScreenOrientation & {
      lock?: (value: "landscape") => Promise<void>;
    }) | undefined;
    void orientation?.lock?.("landscape").catch(() => {
      // iPhone rotates with the device and uses the portrait prompt.
    });
  }, []);

  return hydrated && installed()
    ? <p className="rotate-prompt">Turn your iPhone sideways for landscape play.</p>
    : null;
}

export function MyGamesLink({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const hydrated = useHydrated();
  const [count, setCount] = useState(0);
  const [permission, setPermission] = useState<NotificationPermission | null>(null);
  const supportsBadge = hydrated && installed() && typeof Notification !== "undefined" &&
    typeof navigator.setAppBadge === "function";

  useEffect(() => {
    if (!signedIn) {
      void setBadge(0);
      return;
    }

    let request: AbortController | undefined;
    async function refresh() {
      if (document.hidden) return;
      request?.abort();
      const current = new AbortController();
      request = current;
      if (supportsBadge) setPermission(Notification.permission);
      try {
        const response = await fetch("/api/turn-count", { signal: current.signal, cache: "no-store" });
        if (!response.ok) return;
        const { count: nextCount }: { count: number } = await response.json();
        if (current.signal.aborted) return;
        setCount(nextCount);
        if (supportsBadge) void setBadge(nextCount);
      } catch {
        // Keep the last known count until the next successful refresh.
      }
    }

    void refresh();
    const interval = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("wartable:turn-change", refresh);
    return () => {
      request?.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("wartable:turn-change", refresh);
    };
  }, [pathname, signedIn, supportsBadge]);

  async function enableBadge() {
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === "granted") window.dispatchEvent(new Event("wartable:turn-change"));
    } catch {
      // The in-app count remains available if the permission request fails.
    }
  }

  if (!signedIn) return null;
  return <>
    <Link href="/games" className="my-games-link">
      My games
      {count > 0 && <span className="turn-badge" aria-label={`${count} ${count === 1 ? "game" : "games"} awaiting your turn`}>{count}</span>}
    </Link>
    {supportsBadge && permission === "default" &&
      <button type="button" className="signout-link" onClick={enableBadge}>Enable Home Screen badge</button>}
  </>;
}
