"use client";

import { useEffect, useRef, useState } from "react";
import { acknowledgeChat, checkChat, loadChat, sendChat } from "@/app/games/[id]/chat";
import { ChatKeyboard } from "./chat-keyboard";
import type { ChatMessage } from "@/lib/game-chat";

export function useUnreadChat(id: string, enabled: boolean) {
  const [unread, setUnread] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let timer: number;
    async function poll() {
      try {
        if (!document.hidden) {
          const value = await checkChat(id);
          if (!stopped) setUnread(value);
        }
      } catch {
        // Keep the previous marker until the next successful check.
      } finally {
        if (!stopped) timer = window.setTimeout(poll, 3000);
      }
    }
    void poll();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [enabled, id]);
  return { unread: enabled && unread, setUnread };
}

function merge(current: ChatMessage[], page: ChatMessage[]) {
  const messages = new Map(current.map((message) => [message.id, message]));
  for (const message of page) messages.set(message.id, message);
  return [...messages.values()].sort((a, b) => b.id - a.id);
}

export function GameChat({ id, setUnread, mobile }: {
  id: string; setUnread: (unread: boolean) => void; mobile: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [native, setNative] = useState(false);
  const [typing, setTyping] = useState(false);
  const custom = mobile && !native;

  useEffect(() => {
    if (!native) return;
    const portrait = window.matchMedia("(orientation: portrait)");
    function resetKeyboard() {
      if (!portrait.matches) return;
      input.current?.blur();
      setNative(false);
    }
    resetKeyboard();
    portrait.addEventListener("change", resetKeyboard);
    return () => portrait.removeEventListener("change", resetKeyboard);
  }, [native]);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [older, setOlder] = useState(false);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const firstPage = useRef(true);
  const newest = messages[0]?.id;

  useEffect(() => {
    let stopped = false;
    let timer: number;
    async function poll() {
      try {
        if (!document.hidden) {
          const page = await loadChat(id);
          if (stopped) return;
          setMessages((current) => merge(current, page));
          if (firstPage.current) {
            setOlder(page.length === 50);
            firstPage.current = false;
          }
          setLoading(false);
          setOffline(false);
        }
      } catch {
        if (!stopped) setOffline(true);
      } finally {
        if (!stopped) timer = window.setTimeout(poll, 3000);
      }
    }
    void poll();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [id, refresh]);

  useEffect(() => {
    if (!newest) return;
    let stopped = false;
    let timer: number;
    async function acknowledge(message: number) {
      try {
        if (!document.hidden) {
          await acknowledgeChat(id, message);
          if (!stopped) setUnread(false);
          return;
        }
      } catch {
        // Retry only while the chat remains open.
      }
      if (!stopped) timer = window.setTimeout(() => acknowledge(message), 3000);
    }
    void acknowledge(newest);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [id, newest, setUnread]);

  async function loadOlder() {
    setError("");
    try {
      const page = await loadChat(id, messages[messages.length - 1].id);
      setMessages((current) => merge(current, page));
      setOlder(page.length === 50);
    } catch {
      setError("Could not load older messages.");
    }
  }

  async function send() {
    if (sending || !draft.trim()) return;
    setSending(true);
    setError("");
    try {
      if (await sendChat(id, draft)) {
        setDraft("");
        setTyping(false);
        setRefresh((value) => value + 1);
      } else setError("Message rejected. Check your sign-in and game membership.");
    } catch {
      setError("Could not confirm delivery. Check chat before retrying.");
    } finally {
      setSending(false);
    }
  }

  return <>
    <form className="chat-form" onSubmit={(event) => { event.preventDefault(); void send(); }}>
      <input ref={input} aria-label="Message" placeholder="Message players…" maxLength={1000} value={draft}
        readOnly={custom} inputMode={custom ? "none" : "text"}
        onFocus={() => setTyping(true)} onClick={() => setTyping(true)}
        disabled={sending} onChange={(event) => setDraft(event.target.value)} />
      {mobile && <button type="button" className="secondary keyboard-toggle" onClick={() => {
        input.current?.blur();
        setTyping(!custom);
        setNative(custom);
      }}>{custom ? "Device keyboard" : "Game keyboard"}</button>}
      <button disabled={sending || !draft.trim()}>Send</button>
    </form>
    {(error || offline) && <span className="error" role="alert">{error || "Chat unavailable. Retrying…"}</span>}
    <div className="chat-messages" aria-live="polite">
      {!messages.length && !offline && (loading ? "Loading…" : "No messages yet.")}
      {messages.map((message) => <article key={message.id}>
        <strong>{message.name}{message.mine && " (you)"}</strong>
        <time dateTime={message.sent.toISOString()}>{message.sent.toLocaleString(undefined, {
          month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
        })}</time>
        <div>{message.body}</div>
      </article>)}
      {older && <button className="secondary" onClick={loadOlder}>Older messages</button>}
    </div>
    {custom && typing && <ChatKeyboard input={input} disabled={sending} onChange={setDraft}
      onDone={() => { input.current?.blur(); setTyping(false); }} />}
  </>;
}
