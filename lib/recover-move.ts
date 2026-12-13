// Keep the original revision on retry. The server checks it under a row lock,
// so even a delayed first request cannot apply the same move twice.
export async function sendMove<T, S extends { revision: number }>(
  revision: number,
  send: (revision: number) => Promise<T>,
  refresh: () => Promise<S>,
) {
  try {
    return await send(revision);
  } catch {
    const latest = await refresh();
    if (latest.revision > revision) return { ...latest, error: undefined };
    if (latest.revision !== revision) throw new Error("Unexpected game revision");
    return send(revision);
  }
}
