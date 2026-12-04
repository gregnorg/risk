export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { maintainGames } = await import("./lib/conquest-store");
    let busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        await maintainGames();
      } catch (error) {
        console.error("Conquest maintenance failed", error);
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(tick, 15_000);
    timer.unref();
  }
}
