import type { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { scanGap } from "@/lib/scan/scan-gap";
import { emailsImmediately, isExploited } from "@/security/plan";

import { TRIAGE_MAX_AGE_DAYS } from "./triage";

// A week without anything to report still gets a short edition: silence would look the same as a
// Briff that stopped working. It only says what was checked.

/** Triage runs at least every 6 hours; an item still waiting after this was missed. */
const TRIAGE_LATE_MS = 8 * 3_600_000;
const DAY_MS = 86_400_000;
const NAMED_REPOS = 3;

export interface QuietFacts {
  /** Repos with a current scan (manual stacks included). */
  checked: number;
  /** Repos Briff no longer sees (`scanGap`). */
  unseen: string[];
  /** Advisories still open on these repos, reviewed backlog left out. */
  openAdvisories: number;
  /** Of those, critical, high or unrated. */
  serious: number;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function quietSummary({ checked, unseen, openAdvisories, serious }: QuietFacts): string {
  const sentences = [
    `A quiet week: no new security advisory and no release that needs you in the ${count(checked, "repo")} Briff checked.`,
  ];
  if (unseen.length > 0) {
    const names = unseen.slice(0, NAMED_REPOS).join(", ");
    const more = unseen.length - NAMED_REPOS;
    sentences.push(
      `Not covered, as there is no recent scan: ${names}${more > 0 ? ` and ${more} more` : ""}.`
    );
  }
  if (openAdvisories > 0)
    sentences.push(
      `${count(openAdvisories, "older advisory is", "older advisories are")} still open${serious > 0 ? `, ${serious} of them critical or high` : ""}; Alerts lists the fixes.`
    );
  return sentences.join(" ");
}

/**
 * The quiet edition's summary, or null when Briff cannot say the week was quiet: no repo has a
 * current scan, or items for these repos were never triaged.
 */
export async function quietWeek(
  db: PrismaClient,
  orgId: string,
  repoIds: readonly string[],
  now: Date
): Promise<string | null> {
  const scoped = withOrg(db, orgId);
  const late = { lt: new Date(now.getTime() - TRIAGE_LATE_MS) };
  const since = { gte: new Date(now.getTime() - TRIAGE_MAX_AGE_DAYS * DAY_MS) };
  const [repos, open, waiting] = await Promise.all([
    scoped.repo.findMany({
      where: { id: { in: [...repoIds] } },
      select: {
        name: true,
        source: true,
        lastScannedAt: true,
        scanIssue: true,
        githubInstallation: { select: { suspendedAt: true } },
      },
      orderBy: { name: "asc" },
    }),
    scoped.alert.findMany({
      where: { repoId: { in: [...repoIds] }, resolvedAt: null, reviewedAt: null },
      distinct: ["advisoryId"],
      select: { advisory: { select: { severity: true, exploitedAt: true } } },
    }),
    scoped.itemMatch.findMany({
      where: {
        item: {
          triage: null,
          createdAt: late,
          OR: [{ publishedAt: since }, { publishedAt: null, createdAt: since }],
        },
      },
      select: { repoIds: true },
    }),
  ]);
  const inStream = new Set(repoIds);
  const missed = waiting.some(({ repoIds: ids }) => {
    const matched = Array.isArray(ids) ? ids.map(String) : [];
    return matched.length === 0 || matched.some((id) => inStream.has(id));
  });
  const unseen = repos.filter((r) => r.source !== "manual" && scanGap(r, now) !== null);
  const checked = repos.length - unseen.length;
  if (missed || checked === 0) return null;
  return quietSummary({
    checked,
    unseen: unseen.map((r) => r.name),
    openAdvisories: open.length,
    serious: open.filter(({ advisory: a }) => emailsImmediately(a.severity, isExploited(a))).length,
  });
}
