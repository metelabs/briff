import "server-only";

import { z } from "zod";

import { enqueueJobOnceIn, type JobWriter } from "@/lib/jobs/queue";
import type { JobContext, JobResult } from "@/worker/types";

import { sendOpsAlert } from "./alerts";

const noticeSchema = z.object({
  jobType: z.string().min(1),
  headline: z.string(),
  summary: z.string(),
  error: z.string().nullish(),
});

/** An alert about something that will not come up again, so its delivery must be retried. */
export type OpsNotice = z.infer<typeof noticeSchema>;

/** Queues the alert once per key, ever; pass the transaction that records what it is about. */
export async function queueOpsAlert(tx: JobWriter, key: string, notice: OpsNotice): Promise<void> {
  await enqueueJobOnceIn(tx, "ops-alert", {
    dedupeKey: `ops-alert:${key}`,
    payload: { ...notice },
  });
}

/** ops-alert: sends one queued alert; throws when no channel took it, so the runner retries. */
export async function opsAlert(ctx: JobContext): Promise<JobResult> {
  const notice = noticeSchema.parse(ctx.payload);
  const now = new Date();
  const outcome = await sendOpsAlert(
    ctx.db,
    { kind: "failed", at: now, ...notice },
    ctx.log,
    now,
    ctx.heartbeat
  );
  if (outcome === "failed") throw new Error("ops-alert: no channel took the alert");
  return { counts: { [outcome]: 1 } };
}
