import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { shortDate } from "@/lib/format";
import { PRODUCT_LANGUAGE, strings } from "@/lib/i18n";
import { scanGap } from "@/lib/scan/scan-gap";
import { alertGroupsOf, alertListWording, type AlertPackageGroup } from "@/pipeline/alert-groups";
import { isReviewedBacklog } from "@/pipeline/alert-review";
import { attachInstalls } from "@/pipeline/bulletin-view";

import type { WatchedRepo } from "./answers";

export interface OpenAlertRow {
  repoName: string;
  packageName: string;
  /** Backlog a member marked as reviewed; open all the same. */
  reviewed: boolean;
}

/** The org's repos and every open alert, reviewed backlog included, for one tool call. */
export async function loadWatch(
  db: PrismaClient,
  orgId: string,
  now: Date
): Promise<{
  repos: WatchedRepo[];
  /** Grouped per package like the Alerts page, from the rows `keep` lets through. */
  groups: (keep?: (row: OpenAlertRow) => boolean) => AlertPackageGroup[];
}> {
  const scoped = withOrg(db, orgId);
  const [repos, alerts] = await Promise.all([
    scoped.repo.findMany({
      select: {
        name: true,
        source: true,
        included: true,
        lastScannedAt: true,
        scanIssue: true,
        githubInstallation: { select: { suspendedAt: true } },
      },
      orderBy: { name: "asc" },
    }),
    scoped.alert.findMany({
      where: { resolvedAt: null, repo: { included: true } },
      select: {
        repoId: true,
        kind: true,
        reviewedAt: true,
        repo: { select: { name: true } },
        advisory: {
          select: {
            osvId: true,
            severity: true,
            aliases: true,
            exploitedAt: true,
            affected: true,
            fixedVersion: true,
            package: { select: { id: true, name: true, ecosystem: true } },
          },
        },
      },
    }),
  ]);
  const open = await attachInstalls(scoped, alerts);
  const perRepo = new Map<string, number>();
  const reviewed = new Map<string, number>();
  for (const row of open) {
    const { name } = row.repo;
    perRepo.set(name, (perRepo.get(name) ?? 0) + 1);
    if (isReviewedBacklog(row)) reviewed.set(name, (reviewed.get(name) ?? 0) + 1);
  }
  const wording = alertListWording(strings(PRODUCT_LANGUAGE));
  return {
    repos: repos.map((r) => ({
      name: r.name,
      included: r.included,
      // A picked stack is the user's own list; it does not go stale.
      gap: r.source === "manual" ? null : scanGap(r, now),
      lastScan: r.lastScannedAt ? shortDate(r.lastScannedAt) : null,
      openAlerts: perRepo.get(r.name) ?? 0,
      reviewed: reviewed.get(r.name) ?? 0,
    })),
    groups: (keep = () => true) =>
      alertGroupsOf(
        open.filter((r) =>
          keep({
            repoName: r.repo.name,
            packageName: r.advisory.package.name,
            reviewed: isReviewedBacklog(r),
          })
        ),
        wording
      ),
  };
}
