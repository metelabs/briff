import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import {
  RUNTIME_ITEM_LOOKBACK_MS,
  RUNTIME_SECURITY_REASON,
  parseRuntimeMeta,
  runtimeItemWindow,
} from "@/lib/runtime-security";

import { matchItem, SCORES, type MatchResult, type MatchSource } from "./matcher";
import { loadOrgStacks } from "./stack";

// collect-sources matches an item to orgs only when the item is new, so a repo that
// declares the runtime later (a later scan chunk, a repo included later) would never
// reach the item. Reconciliation is state, not an event: every completed scan and every
// collect urgent pass recompute, per open runtime security item, the included repos whose
// runtime rows name the item's runtime, and add the missing ones to `ItemMatch.repoIds`.
// Repos are never removed (a repo the email already named stays named). The urgent pass
// then emails the repos missing from `urgentRepoIds` as one follow-up
// (src/pipeline/runtime-urgent.ts). Idempotent: a second run writes nothing.

export interface ReconcileResult {
  created: number;
  /** Matches that gained repos. */
  updated: number;
}

/** Repos of `wanted` missing from `existing`, appended in a stable order; null when none. */
export function addedRepoIds(
  existing: readonly string[],
  wanted: readonly string[]
): string[] | null {
  const have = new Set(existing);
  const added = [...new Set(wanted)].filter((id) => !have.has(id)).sort();
  return added.length > 0 ? [...existing, ...added] : null;
}

function stringIds(value: unknown): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}

/**
 * Brings the org's matches of open runtime security items (≤ URGENT_MAX_AGE_HOURS since
 * published or since `fixAddedAt`) up to date with its included repos. Three queries per
 * org whatever the number of items: the items, the runtime rows, the matches.
 */
export async function reconcileRuntimeMatches(
  db: PrismaClient,
  orgId: string,
  now: Date = new Date()
): Promise<ReconcileResult> {
  const result: ReconcileResult = { created: 0, updated: 0 };
  const since = new Date(now.getTime() - RUNTIME_ITEM_LOOKBACK_MS);
  const candidates = await db.item.findMany({
    where: {
      source: { class: "security", runtime: { not: null } },
      triage: { reason: RUNTIME_SECURITY_REASON },
      OR: [{ publishedAt: { gte: since } }, { publishedAt: null, createdAt: { gte: since } }],
    },
    select: {
      id: true,
      publishedAt: true,
      createdAt: true,
      metadata: true,
      source: { select: { runtime: true, serviceId: true } },
    },
  });
  const items = candidates.filter((item) => {
    const window = runtimeItemWindow(item, parseRuntimeMeta(item.metadata), now);
    return window.itemRecent || window.fixRecent;
  });
  if (items.length === 0) return result;

  const scoped = withOrg(db, orgId);
  const runtimes = [...new Set(items.map((i) => i.source.runtime as string))];
  const rows = await scoped.repoRuntime.findMany({
    where: { name: { in: runtimes }, repo: { included: true } },
    select: { repoId: true, name: true },
  });
  const reposOf = new Map<string, string[]>();
  for (const row of rows) reposOf.set(row.name, [...(reposOf.get(row.name) ?? []), row.repoId]);

  const existing = await scoped.itemMatch.findMany({
    where: { itemId: { in: items.map((i) => i.id) } },
    select: { id: true, itemId: true, repoIds: true, reason: true, score: true },
  });
  const byItem = new Map(existing.map((m) => [m.itemId, m]));

  const fresh = [];
  for (const item of items) {
    const runtime = item.source.runtime as string;
    const wanted = reposOf.get(runtime);
    if (!wanted) continue;
    const reason = `runtime:${runtime}`;
    const match = byItem.get(item.id);
    if (!match) {
      fresh.push({
        orgId,
        itemId: item.id,
        packageId: null,
        serviceId: item.source.serviceId,
        repoIds: addedRepoIds([], wanted) ?? [],
        reason,
        score: SCORES.runtime,
      });
      continue;
    }
    const repoIds = addedRepoIds(stringIds(match.repoIds), wanted);
    // The urgent pass only reads runtime matches; a match made through a package or service
    // of the same source becomes one once a repo declares the runtime.
    const toRuntime = !match.reason.startsWith("runtime:");
    if (!repoIds && !toRuntime) continue;
    await scoped.itemMatch.update({
      where: { id: match.id },
      data: {
        ...(repoIds ? { repoIds } : {}),
        ...(toRuntime ? { reason, score: Math.max(match.score, SCORES.runtime) } : {}),
      },
    });
    result.updated++;
  }
  if (fresh.length > 0) {
    result.created = (
      await scoped.itemMatch.createMany({ data: fresh, skipDuplicates: true })
    ).count;
  }
  return result;
}

/** The weekly bulletin's window: older items would not be in an edition any more. */
const BACKFILL_DAYS = 7;
const BACKFILL_PAGE = 500;

/** What the matcher needs of a `Source` row. */
export function matchSourceOf(source: {
  kind: string;
  url: string;
  keywords: string[];
  runtime: string | null;
  service: { key: string } | null;
}): MatchSource {
  return {
    kind: source.kind,
    url: source.url,
    serviceKey: source.service?.key ?? null,
    traits: source.keywords,
    runtime: source.runtime,
  };
}

/**
 * Matches the last week's items to an org after a scan. collect-sources matches an item once, when
 * it is new, so a repo connected on Friday would miss what happened to its packages since Monday.
 * Adds matches and repos, never removes; a second run writes nothing. The repos of runtime matches
 * belong to `reconcileRuntimeMatches`, whose follow-up emails read them.
 */
export async function backfillMatches(
  db: PrismaClient,
  orgId: string,
  serviceIds: ReadonlyMap<string, string>,
  now: Date = new Date(),
  heartbeat: () => Promise<void> = async () => {}
): Promise<ReconcileResult> {
  const result: ReconcileResult = { created: 0, updated: 0 };
  const [stack] = await loadOrgStacks(db, [orgId]);
  if (!stack || (stack.packages.size === 0 && stack.runtimes.size === 0)) return result;
  const since = new Date(now.getTime() - BACKFILL_DAYS * 86_400_000);
  const scoped = withOrg(db, orgId);

  for (let cursor: string | undefined; ;) {
    await heartbeat();
    const items = await db.item.findMany({
      where: {
        OR: [{ publishedAt: { gte: since } }, { publishedAt: null, createdAt: { gte: since } }],
      },
      select: {
        id: true,
        title: true,
        rawText: true,
        source: {
          select: {
            kind: true,
            url: true,
            keywords: true,
            runtime: true,
            service: { select: { key: true } },
          },
        },
      },
      orderBy: { id: "asc" },
      take: BACKFILL_PAGE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (items.length === 0) return result;
    cursor = items[items.length - 1].id;

    const existing = new Map(
      (
        await scoped.itemMatch.findMany({
          where: { itemId: { in: items.map((i) => i.id) } },
          select: { id: true, itemId: true, repoIds: true, reason: true },
        })
      ).map((m) => [m.itemId, m])
    );
    const fresh = [];
    for (const item of items) {
      const match = matchItem(item, matchSourceOf(item.source), stack);
      if (!match) continue;
      const known = existing.get(item.id);
      if (!known) {
        fresh.push(matchRow(orgId, item.id, match, serviceIds));
        continue;
      }
      if (known.reason.startsWith("runtime:")) continue;
      const have = stringIds(known.repoIds);
      // No repos means the whole stack (a platform-wide item): naming some would narrow it.
      const repoIds = have.length > 0 ? addedRepoIds(have, match.repoIds) : null;
      if (!repoIds) continue;
      await scoped.itemMatch.update({ where: { id: known.id }, data: { repoIds } });
      result.updated++;
    }
    if (fresh.length > 0) {
      const created = await scoped.itemMatch.createMany({ data: fresh, skipDuplicates: true });
      result.created += created.count;
    }
    if (items.length < BACKFILL_PAGE) return result;
  }
}

export function matchRow(
  orgId: string,
  itemId: string,
  match: MatchResult,
  serviceIds: ReadonlyMap<string, string>
) {
  return {
    orgId,
    itemId,
    packageId: match.packageId,
    serviceId: match.serviceKey ? (serviceIds.get(match.serviceKey) ?? null) : null,
    repoIds: match.repoIds,
    reason: match.reason,
    score: match.score,
  };
}
