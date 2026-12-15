"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";

function Setting({ children, submit, label, disabled }: {
  children: ReactNode;
  submit: () => Promise<string>;
  label: string;
  disabled?: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  return <form method="post" onChange={() => { setMessage(""); setError(""); }} onSubmit={async event => {
    event.preventDefault();
    setPending(true);
    setMessage("");
    setError("");
    try {
      setMessage(await submit());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to save. Try again.");
    } finally {
      setPending(false);
    }
  }}>
    <fieldset disabled={pending}>
      {children}
      <button disabled={disabled}>{pending ? "Working…" : label}</button>
    </fieldset>
    {message && <div role="status">{message}</div>}
    {error && <div role="alert" className="error">{error}</div>}
  </form>;
}

export function SettingsForm({ username, email, gameEmails, saveEmails }: {
  username: string;
  email: string;
  gameEmails: boolean;
  saveEmails: (enabled: boolean) => Promise<void>;
}) {
  const router = useRouter();
  const [name, setName] = useState(username);
  const [address, setAddress] = useState("");
  const [enabled, setEnabled] = useState(gameEmails);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState("");

  return <>
    <Setting label="Save username" disabled={name === username} submit={async () => {
      const { error } = await authClient.updateUser({ username: name, name });
      if (error) throw new Error(error.message || "Unable to change username.");
      router.refresh();
      return "Username updated.";
    }}>
      <label>Username
        <input name="username" autoComplete="username" required minLength={3} maxLength={24}
          pattern="[A-Za-z0-9_.]+" value={name} onChange={event => setName(event.target.value)} />
      </label>
      <small>Use 3–24 letters, numbers, periods or underscores.</small>
    </Setting>
    <Setting label="Send verification link" disabled={!address || address.toLowerCase() === email.toLowerCase()} submit={async () => {
      const { error } = await authClient.changeEmail({ newEmail: address, callbackURL: "/settings" });
      if (error) throw new Error(error.message || "Unable to request an email change.");
      return "Check the new inbox for a verification link. Your address stays the same until you confirm it.";
    }}>
      <label>New email address
        <input type="email" autoComplete="email" required value={address} onChange={event => setAddress(event.target.value)} />
      </label>
      <small>Your current address is {email}.</small>
    </Setting>
    <Setting label="Send password reset link" submit={async () => {
      const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
      if (error) throw new Error(error.message || "Unable to request a password reset.");
      return "Check your inbox. The link expires in one hour.";
    }}>
      <h2>Password</h2>
      <small>Send a reset link to {email}.</small>
    </Setting>
    <Setting label="Save email preference" disabled={enabled === gameEmails} submit={async () => {
      await saveEmails(enabled);
      router.refresh();
      return enabled ? "Game emails enabled." : "Game emails turned off.";
    }}>
      <h2>Game emails</h2>
      <label className="email-option">
        <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
        Send turn reminders, elimination notices and game results
      </label>
      <small>Password resets and email verification links will still arrive when requested.</small>
    </Setting>
    <div className="delete-account">
      {deleting ? <Setting label="Permanently delete my account" disabled={!password} submit={async () => {
        const { error } = await authClient.deleteUser({ password });
        if (error) throw new Error(error.message || "Could not delete your account.");
        window.location.replace("/");
        return "Account deleted.";
      }}>
        <h2>Delete your account?</h2>
        <small>This permanently removes your login and chat messages and signs you out everywhere.
          Your armies become neutral in active games. Your username stays in game history.</small>
        <label>Current password
          <input type="password" autoComplete="current-password" required autoFocus
            value={password} onChange={event => setPassword(event.target.value)} />
        </label>
        <button type="button" className="secondary" onClick={() => {
          setPassword("");
          setDeleting(false);
        }}>Cancel</button>
      </Setting> : <button type="button" className="secondary" onClick={() => setDeleting(true)}>
        Delete my account
      </button>}
    </div>
  </>;
}
