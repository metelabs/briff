export const JOB_TYPES = [
  "refresh-runtime-lifecycle",
  "security-scan",
  "base-image-scan",
  "collect-sources",
  "triage-items",
  "weekly-bulletin",
  // An org's first edition, right after its first scan: payload { orgId } (src/pipeline/first-bulletin.ts).
  "first-bulletin",
  "refresh-packages",
  // Every 30 min: alerts on scheduled job types without a recent success (src/lib/ops/check.ts).
  "ops-check",
  // GitHub App: payload { installationId, repos?, force? } (src/lib/github/scan.ts).
  "github-scan",
  // Daily: reconciles Paddle subscriptions, ends grace periods (src/lib/billing/jobs.ts).
  "billing-check",
  // Billing email to an org's owners: payload { orgId, kind, ... } (src/lib/billing/jobs.ts).
  "billing-notify",
  "ops-alert",
  // One Slack / webhook post: payload { orgId, targetId, event, ... } (src/lib/delivery-targets).
  "deliver-target",
  // One member's mail that failed: payload { orgId, userId, kind, mail } (src/lib/email/member-mail.ts).
  "member-mail",
  // Daily: rescans GitHub installations, reports repos no longer scanned (src/lib/scan/coverage.ts).
  "scan-check",
  // Daily: reminds accounts that never verified their email (src/lib/auth/verify-reminder.ts).
  "verify-reminder",
] as const;

/**
 * Jobs that wait for the model, up to an hour per Message Batch. The worker runs them beside the
 * others, one at a time, so a bulletin being written never holds up a security alert.
 */
export const MODEL_JOB_TYPES: readonly string[] = [
  "triage-items",
  "weekly-bulletin",
  "first-bulletin",
] satisfies (typeof JOB_TYPES)[number][];

/** Which jobs a worker loop takes: those that wait for the model, or every other one. */
export type JobLane = "model" | "main";

export type JobType = (typeof JOB_TYPES)[number];

export function isJobType(value: string): value is JobType {
  return (JOB_TYPES as readonly string[]).includes(value);
}
