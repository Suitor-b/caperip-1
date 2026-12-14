import { pruneRateEvents } from "./ratelimit";
import { sweepExpired } from "./rotation";
import { clearOldFingerprints } from "./speeds";

const INTERVAL_MS = 15 * 60 * 1000;

let lastRun = 0;
let running: Promise<void> | null = null;

async function runCleanup(): Promise<void> {
  await Promise.all([
    sweepExpired(),
    pruneRateEvents(),
    clearOldFingerprints(),
  ]).catch((err) => console.error("[cleanup]", err));
}

// Called from hooks.server.ts via platform.ctx.waitUntil(). Workers have no
// durable timers, so this is best-effort: the first request after the interval
// performs the sweep. Deletes are idempotent, so overlapping isolates are fine.
export function runCleanupIfDue(): Promise<void> {
  if (running) return running;
  if (Date.now() - lastRun < INTERVAL_MS) return Promise.resolve();

  lastRun = Date.now();
  running = runCleanup().finally(() => {
    running = null;
  });
  return running;
}
