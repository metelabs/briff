import { opsAlert } from "@/lib/ops/alert-job";
import { refreshRuntimeLifecycle } from "@/lib/runtime-eol-catalog";

import { baseImageScan } from "@/security/base-images";
import { verifyReminder } from "@/lib/auth/verify-reminder";
import { billingCheck, billingNotify } from "@/lib/billing/jobs";
import { deliverTarget } from "@/lib/delivery-targets/deliver";
import { memberMail } from "@/lib/email/member-mail";
import { githubScan } from "@/lib/github/scan";
import { scanCheck } from "@/lib/scan/coverage";
import type { JobType } from "@/lib/jobs/types";
import { opsCheck } from "@/lib/ops/check";
import { firstBulletin } from "@/pipeline/first-bulletin";
import { triageItems } from "@/pipeline/triage";
import { weeklyBulletin } from "@/pipeline/weekly";
import { refreshKnownExploited } from "@/security/known-exploited";
import { securityScanScope } from "@/security/plan";
import { securityScan } from "@/security/scan";
import { collectSources } from "@/sources/collect";
import { refreshPackages } from "@/sources/refresh-packages";

import type { JobHandler } from "./types";

export const handlers: Record<JobType, JobHandler> = {
  "refresh-runtime-lifecycle": refreshRuntimeLifecycle,
  // Fetched here and not in the scan, which reads the stored catalogue; an org's own scan skips it.
  "security-scan": async (ctx) => {
    if (securityScanScope(ctx.payload).orgId === null) await refreshKnownExploited(ctx.db, ctx.log);
    return securityScan(ctx);
  },
  "base-image-scan": baseImageScan,
  "collect-sources": collectSources,
  "triage-items": triageItems,
  "weekly-bulletin": weeklyBulletin,
  "first-bulletin": firstBulletin,
  "refresh-packages": refreshPackages,
  "ops-check": opsCheck,
  "github-scan": githubScan,
  "billing-check": billingCheck,
  "billing-notify": billingNotify,
  "ops-alert": opsAlert,
  "deliver-target": deliverTarget,
  "member-mail": memberMail,
  "scan-check": scanCheck,
  "verify-reminder": verifyReminder,
};
