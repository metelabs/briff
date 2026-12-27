import { JOB_TYPES, type JobType } from "@/lib/jobs/types";

const NEEDS_PAYLOAD = [
  "github-scan",
  "billing-notify",
  "ops-alert",
  "member-mail",
  "first-bulletin",
] as const satisfies readonly JobType[];
type NeedsPayload = (typeof NEEDS_PAYLOAD)[number];

/** Job types an admin can queue by hand; the others mean nothing without a payload. */
export const RUNNABLE_JOB_TYPES = JOB_TYPES.filter(
  (t): t is Exclude<JobType, NeedsPayload> => !(NEEDS_PAYLOAD as readonly string[]).includes(t)
);
