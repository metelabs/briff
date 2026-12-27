import { hostname } from "node:os";

import { getDb } from "@/lib/db/client";
import { sealStoredTargets } from "@/lib/delivery-targets/store";
import { getEnv } from "@/lib/env";
import { enqueueJob, releaseStaleJobs } from "@/lib/jobs/queue";
import { isJobType, type JobLane, type JobType } from "@/lib/jobs/types";
import { log as rootLog } from "@/lib/log";
import { flushSentry, initSentry } from "@/lib/sentry";

import { handlers } from "./handlers";
import { heartbeatFile } from "./heartbeat-file";
import { drainQueue } from "./runner";
import { startScheduler } from "./scheduler";

const POLL_INTERVAL_MS = 5_000;
const STALE_CHECK_INTERVAL_MS = 5 * 60_000;
// Well inside docker-healthcheck.sh's 180s window, also while one job runs for minutes.
const HEARTBEAT_TIMER_MS = 30_000;

const log = rootLog.child({ role: "worker" });

function parseOnceArgs(argv: string[]): JobType[] | null {
  const index = argv.indexOf("--once");
  if (index === -1) return null;
  const types = argv.slice(index + 1).filter((a) => !a.startsWith("--"));
  const unknown = types.filter((t) => !isJobType(t));
  if (unknown.length > 0) throw new Error(`unknown job types: ${unknown.join(", ")}`);
  return types.filter(isJobType);
}

async function main(): Promise<void> {
  getEnv(); // fail fast on bad configuration
  await initSentry("worker");
  const db = getDb();
  const workerId = `${hostname()}:${process.pid}`;
  try {
    const sealed = await sealStoredTargets(db);
    if (sealed > 0) log.info({ sealed }, "worker: encrypted stored integrations");
  } catch (err) {
    // They stay readable as they are; the next start tries again.
    log.error({ err }, "worker: could not encrypt stored integrations");
  }

  // `--once [types...]`: enqueue the given types, drain the queue, exit. Used for
  // manual runs and verification; the long-running mode is the default.
  const onceTypes = parseOnceArgs(process.argv.slice(2));
  if (onceTypes) {
    for (const type of onceTypes) await enqueueJob(db, type);
    const ran = await drainQueue(db, handlers, workerId, log);
    log.info({ ran }, "worker: --once finished");
    await flushSentry();
    await db.$disconnect();
    return;
  }

  let stopping = false;
  const wake = new Set<() => void>();
  const stop = (signal: string) => {
    log.info({ signal }, "worker: stopping after the current jobs");
    stopping = true;
    for (const resolve of wake) resolve();
  };
  process.on("SIGTERM", () => stop("SIGTERM"));
  process.on("SIGINT", () => stop("SIGINT"));

  const heartbeat = heartbeatFile(log);
  const heartbeatTimer = setInterval(() => void heartbeat(), HEARTBEAT_TIMER_MS);
  heartbeatTimer.unref();

  const tasks = startScheduler(db, log);
  log.info({ workerId, schedules: tasks.length }, "worker: started");

  let lastStaleCheck = 0;
  const releaseStale = async () => {
    if (Date.now() - lastStaleCheck <= STALE_CHECK_INTERVAL_MS) return;
    const released = await releaseStaleJobs(db);
    if (released > 0) log.warn({ released }, "worker: released stale jobs");
    lastStaleCheck = Date.now();
  };

  const runLane = async (lane: JobLane): Promise<void> => {
    while (!stopping) {
      await heartbeat();
      try {
        if (lane === "main") await releaseStale();
        await drainQueue(db, handlers, `${workerId}:${lane}`, log, () => stopping, heartbeat, lane);
      } catch (err) {
        log.error({ err, lane }, "worker: loop error");
      }
      if (stopping) break;
      await new Promise<void>((resolve) => {
        const done = () => {
          clearTimeout(timer);
          wake.delete(done);
          resolve();
        };
        const timer = setTimeout(done, POLL_INTERVAL_MS);
        wake.add(done);
      });
    }
  };
  await Promise.all([runLane("main"), runLane("model")]);

  clearInterval(heartbeatTimer);
  for (const task of tasks) await task.stop();
  await flushSentry();
  await db.$disconnect();
  log.info({}, "worker: stopped");
}

main().catch((err: unknown) => {
  log.error({ err }, "worker: fatal");
  process.exit(1);
});
