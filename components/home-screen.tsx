"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { useHydrated } from "./use-hydrated";

function installedOnApple() {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function installed() {
  return window.matchMedia("(display-mode: standalone)").matches || installedOnApple();
}

type InstallPromptEvent = Event & {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
};

export function InstallAppButton() {
  const hydrated = useHydrated();
  const instructionsId = useId();
  const [prompt, setPrompt] = useState<InstallPromptEvent>();
  const [installing, setInstalling] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [instructions, setInstructions] = useState("");

  useEffect(() => {
    function capturePrompt(event: Event) {
      event.preventDefault();
      setPrompt(event as InstallPromptEvent);
    }
    function finishInstall() {
      setAccepted(true);
      setPrompt(undefined);
    }
    window.addEventListener("beforeinstallprompt", capturePrompt);
    window.addEventListener("appinstalled", finishInstall);
    return () => {
      window.removeEventListener("beforeinstallprompt", capturePrompt);
      window.removeEventListener("appinstalled", finishInstall);
    };
  }, []);

  function showInstructions() {
    const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    setInstructions(appleMobile
      ? "In Safari, tap Share, then Add to Home Screen. Turn on Open as Web App if shown, then tap Add."
      : "Open your browser menu and choose Install app or Add to Home Screen if available. In Safari on Mac, choose File → Add to Dock.");
  }

  async function install() {
    if (!prompt) {
      if (instructions) setInstructions("");
      else showInstructions();
      return;
    }
    setInstructions("");
    setPrompt(undefined);
    setInstalling(true);
    try {
      const { outcome } = await prompt.prompt();
      if (outcome === "accepted") setAccepted(true);
    } catch {
      showInstructions();
    } finally {
      setInstalling(false);
    }
  }

  if (!hydrated || accepted || installed()) return null;
  return <>
    <button type="button" className="button secondary" onClick={install} disabled={installing}
      aria-expanded={prompt ? undefined : Boolean(instructions)} aria-controls={prompt ? undefined : instructionsId}>
      Install app
    </button>
    <div id={instructionsId} className="install-instructions" role="status" hidden={!instructions}>
      {instructions}
    </div>
  </>;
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
  useEffect(() => {
    if (!installedOnApple()) return;
    const orientation = screen.orientation as (ScreenOrientation & {
      lock?: (value: "landscape") => Promise<void>;
    }) | undefined;
    void orientation?.lock?.("landscape").catch(() => {
      // Browsers without orientation lock can rotate with the device.
    });
  }, []);

  return null;
}

export function MyGamesLink({ signedIn, pushKey, initialCount }: {
  signedIn: boolean; pushKey?: string; initialCount: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const onHomePage = pathname === "/";
  const hydrated = useHydrated();
  const [count, setCount] = useState(initialCount);
  const [permission, setPermission] = useState<NotificationPermission | null>(null);
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>();
  const [pushEnabled, setPushEnabled] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [pushError, setPushError] = useState("");
  const supportsBadge = hydrated && installed() && typeof Notification !== "undefined" &&
    typeof navigator.setAppBadge === "function";

  const supportsPush = supportsBadge && installedOnApple() && Boolean(pushKey) &&
    "serviceWorker" in navigator && "PushManager" in window;

  useEffect(() => {
    if (!supportsPush || !signedIn) return;
    const controller = new AbortController();
    async function prepareNotifications() {
      try {
        await navigator.serviceWorker.register("/turn-worker.js");
        const worker = await navigator.serviceWorker.ready;
        const subscription = await worker.pushManager.getSubscription();
        const response = await fetch("/api/turn-notifications", { signal: controller.signal });
        if (!response.ok) throw new Error("Could not check turn notifications.");
        const { enabled }: { enabled: boolean } = await response.json();
        if (controller.signal.aborted) return;
        setRegistration(worker);
        setPushEnabled(enabled && Boolean(subscription));
      } catch {
        if (!controller.signal.aborted) setPushError("Turn notifications are unavailable. Reload to try again.");
      }
    }
    void prepareNotifications();
    return () => controller.abort();
  }, [signedIn, supportsPush]);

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
        const { count: nextCount, games }: { count: number; games: number[] } = await response.json();
        if (current.signal.aborted) return;
        setCount(nextCount);
        if (supportsBadge) void setBadge(nextCount);
        // The server-rendered list can be stale even if two turns swapped and the count stayed equal.
        const shown = document.querySelector<HTMLElement>("[data-turn-games]")?.dataset.turnGames;
        if (shown !== undefined && shown !== games.join(",")) router.refresh();
      } catch {
        // Keep the last known count until the next successful refresh.
      }
    }

    void refresh();
    const interval = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("wartable:turn-change", refresh);
    return () => {
      request?.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("wartable:turn-change", refresh);
    };
  }, [pathname, router, signedIn, supportsBadge]);

  async function enablePush() {
    if (!registration || !pushKey || enrolling) return;
    setEnrolling(true);
    setPushError("");
    try {
      // Subscribe inside the tap handler so iOS can show its permission prompt.
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: pushKey,
      });
      const response = await fetch("/api/turn-notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(subscription.toJSON()),
      });
      if (!response.ok) throw new Error("Could not save turn notifications.");
      setPushEnabled(true);
    } catch {
      setPushError(Notification.permission === "denied"
        ? "Allow WarTable notifications in iPhone Settings."
        : "Turn notifications couldn’t be enabled. Try again.");
    } finally {
      setEnrolling(false);
      setPermission(Notification.permission);
      window.dispatchEvent(new Event("wartable:turn-change"));
    }
  }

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
    {onHomePage && supportsPush && !pushEnabled && permission !== "denied" && registration &&
      <button type="button" className="signout-link" onClick={enablePush} disabled={enrolling}>
        {enrolling ? "Enabling…" : "Enable turn notifications"}
      </button>}
    {onHomePage && pushError && <span role="status">{pushError}</span>}
    {supportsBadge && (!supportsPush || Boolean(pushError)) && permission === "default" &&
      <button type="button" className="signout-link" onClick={enableBadge}>Enable Home Screen badge</button>}
  </>;
}
