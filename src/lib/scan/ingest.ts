import { loadOrgLimits, OrgLimitError, repoLimitMessage } from "@/lib/org-limits";
import { mergeActionMetadata } from "@scan/actions";
import "server-only";

import type { PrismaClient } from "@/generated/prisma/client";
import type { AlertResolvedBy, RepoSource } from "@/generated/prisma/enums";
import { withOrg, type OrgDb } from "@/lib/db/with-org";
import type { GITHUB_ECOSYSTEM } from "@/lib/stack-catalog";
import {
  mergeDeclarations,
  normalizePackageName,
  type Ecosystem,
  type PackageManager,
} from "@scan/ecosystems";
import { isConstraintRow } from "@scan/runtimes";

import { planAlertResolution } from "@/security/resolution";

import { unreadableFiles } from "./scan-gap";
import type { ScanBody, ScanDependency, ScanRuntime } from "./schema";

/** An alert that comes back is told again only this long after its last mail: two checkouts of one
 * repo on different versions would otherwise mail on every scan. */
const RENOTIFY_AFTER_MS = 7 * 86_400_000;

export interface RepoIngestResult {
  name: string;
  created: boolean;
  dependencies: number;
  direct: number;
  /** Runtime rows stored; null when the upload carried no `runtimes` (older scanner). */
  runtimes: number | null;
  /** A runtime or a runtime version appeared that the repo did not declare before. */
  runtimesChanged: boolean;
  /** Alerts this upload resolved (no affected version left) or reopened. */
  alertsResolved: number;
  alertsReopened: number;
}

/** A dependency row as stored: ecosystem resolved (npm when absent), name normalised. */
export interface IngestDependency {
  /** A scanner ecosystem, or GitHub for a tool picked on a manual stack (never sent to OSV). */
  ecosystem: Ecosystem | typeof GITHUB_ECOSYSTEM;
  name: string;
  version: string;
  direct: boolean;
  dev: boolean;
  manager: PackageManager | null;
  group: string | null;
  requirement: string | null;
  project: string | null;
  constraint: boolean;
  metadata: ScanDependency["metadata"];
  unresolved: boolean;
}

/** The Package key, `(ecosystem, name)`. */
export const packageKey = (ecosystem: string, name: string) => `${ecosystem}\0${name}`;

/**
 * Same package+version listed twice (e.g. from two lockfiles): direct wins. The package is
 * (ecosystem, name): an npm and a Packagist package of the same name stay apart.
 */
export function dedupeDependencies(deps: ScanDependency[]): IngestDependency[] {
  const byKey = new Map<string, IngestDependency>();
  for (const dep of deps) {
    const ecosystem = dep.ecosystem ?? "npm";
    const row: IngestDependency = {
      ecosystem,
      name: normalizePackageName(ecosystem, dep.name),
      version: dep.version,
      direct: dep.direct,
      dev: dep.dev ?? false,
      manager: dep.manager ?? null,
      group: dep.group ?? null,
      requirement: dep.requirement ?? null,
      project: dep.project ?? null,
      constraint: ecosystem === "GitHub Actions" && /^v?\d+(?:\.\d+)?$/.test(dep.version),
      metadata: dep.metadata,
      unresolved: dep.unresolved ?? false,
    };
    const key = `${packageKey(ecosystem, row.name)}@${dep.version}`;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, row);
      continue;
    }
    if (ecosystem === "GitHub Actions")
      prev.metadata = mergeActionMetadata(prev.metadata, row.metadata);
    // Every section either row declares is kept; development-only while none is production.
    const merged = mergeDeclarations(prev, row);
    prev.dev = merged.dev;
    prev.group = merged.group ?? null;
    prev.requirement ??= row.requirement;
    prev.project ??= row.project;
    prev.direct ||= row.direct;
    prev.manager ??= row.manager;
  }
  return [...byKey.values()];
}

/** Whether `next` declares a runtime (name + version) that `previous` did not. */
export function runtimesAdded(
  previous: readonly Pick<ScanRuntime, "name" | "version" | "normalized">[],
  next: readonly Pick<ScanRuntime, "name" | "version" | "normalized">[]
): boolean {
  const key = (r: Pick<ScanRuntime, "name" | "version" | "normalized">) =>
    `${r.name}\0${r.normalized ?? r.version}`;
  const before = new Set(previous.map(key));
  return next.some((r) => !before.has(key(r)));
}

/** One row per (name, source, version), the unique key of RepoRuntime. */
export function dedupeRuntimes(runtimes: ScanRuntime[]): ScanRuntime[] {
  const byKey = new Map<string, ScanRuntime>();
  for (const runtime of runtimes) {
    byKey.set(`${runtime.name}\0${runtime.source}\0${runtime.version}`, runtime);
  }
  return [...byKey.values()];
}

/** Package ids keyed by `packageKey(ecosystem, name)`; missing packages are created. */
export async function ensurePackages(
  db: PrismaClient,
  deps: readonly Pick<IngestDependency, "ecosystem" | "name">[]
) {
  const byEcosystem = new Map<string, Set<string>>();
  for (const dep of deps) {
    byEcosystem.set(dep.ecosystem, (byEcosystem.get(dep.ecosystem) ?? new Set()).add(dep.name));
  }
  const ids = new Map<string, string>();
  const CHUNK = 2000;
  for (const [ecosystem, names] of byEcosystem) {
    const unique = [...names];
    for (let i = 0; i < unique.length; i += CHUNK) {
      const slice = unique.slice(i, i + CHUNK);
      await db.package.createMany({
        data: slice.map((name) => ({ ecosystem, name })),
        skipDuplicates: true,
      });
      const rows = await db.package.findMany({
        where: { ecosystem, name: { in: slice } },
        select: { id: true, name: true },
      });
      for (const row of rows) ids.set(packageKey(ecosystem, row.name), row.id);
    }
  }
  return ids;
}

/**
 * Upserts each repo (new repos start excluded) and atomically replaces its
 * dependency rows, and its runtime rows when the upload carries runtimes.
 */
export async function ingestScan(
  db: PrismaClient,
  orgId: string,
  body: ScanBody,
  now: Date = new Date(),
  options: {
    skipRepoLimit?: boolean;
    /**
     * Every upload of an existing repo is a complete read (the GitHub App never replaces a
     * snapshot with a partial one). Only then may a package that is gone resolve an alert;
     * a briff-scan upload says it per repo (`complete`), as a lockfile can fail to parse.
     */
    completeSnapshots?: boolean;
  } = {}
): Promise<RepoIngestResult[]> {
  const scoped = withOrg(db, orgId);
  const repos = body.repos.map((repo) => ({
    ...repo,
    dependencies: dedupeDependencies(repo.dependencies),
    runtimes: repo.runtimes ? dedupeRuntimes(repo.runtimes) : undefined,
  }));
  /** The stored repo's id (null when new), or the limits that refuse a new one. */
  const findSlot = async (tx: Pick<RepoTx, "repo" | "org">, name: string) => {
    const existing = await tx.repo.findUnique({
      where: { orgId_source_name: { orgId, source: body.source, name } },
      select: { id: true },
    });
    if (existing) return { existingId: existing.id, refused: null };
    const limits = await loadOrgLimits(tx, orgId);
    const full = limits.repoLimit !== null && (await tx.repo.count()) >= limits.repoLimit;
    return { existingId: null, refused: full ? limits : null };
  };

  const results: RepoIngestResult[] = [];
  for (const repo of repos) {
    // Asked before the packages are created: a refused repo must not grow the shared catalog. The
    // answer under the lock below is the one that counts.
    const before = await findSlot(scoped, repo.name);
    if (before.refused) {
      if (options.skipRepoLimit) continue;
      throw new OrgLimitError(repoLimitMessage(before.refused));
    }
    const packageIds = await ensurePackages(db, repo.dependencies);
    const result = await scoped.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(68422::int, hashtext(${orgId}))`;
      const { existingId, refused } = await findSlot(tx, repo.name);
      if (refused) {
        if (options.skipRepoLimit) return null;
        throw new OrgLimitError(repoLimitMessage(refused));
      }
      return writeRepoSnapshot(tx, orgId, {
        source: body.source,
        existingId,
        repo: { ...repo, path: repo.path ?? null },
        scanIssue: unreadableFiles(repo.skippedFiles),
        packageIds,
        now,
        completeSnapshots:
          options.completeSnapshots ?? (repo.complete === true && !repo.skippedFiles),
        resolvedBy: options.completeSnapshots ? "github_app" : "briff_scan",
      });
    });
    if (result) results.push(result);
  }
  return results;
}

type RepoTx = Parameters<Parameters<OrgDb["$transaction"]>[0]>[0];

/** One repo's content as stored: deduped dependencies, and runtimes when known. */
export interface RepoSnapshot {
  name: string;
  path: string | null;
  ecosystem: string;
  dependencies: IngestDependency[];
  /** Absent: the stored runtimes are left as they are. */
  runtimes?: ScanRuntime[];
}

/**
 * Writes one repo's snapshot inside the caller's transaction (which holds the org lock):
 * upserts the repo (new repos start excluded), replaces its dependency rows, resolves or
 * reopens its alerts, and replaces its runtime rows when the snapshot carries them. Shared by
 * scan uploads and manual stacks (src/lib/manual-stack-store.ts).
 */
export async function writeRepoSnapshot(
  tx: RepoTx,
  orgId: string,
  args: {
    source: RepoSource;
    existingId: string | null;
    repo: RepoSnapshot;
    packageIds: ReadonlyMap<string, string>;
    now: Date;
    completeSnapshots: boolean;
    /** Why this read is not the whole repo (`Repo.scanIssue`). */
    scanIssue?: string | null;
    /** The snapshot is the user's own list (manual stacks); see planAlertResolution. */
    authoritative?: boolean;
    resolvedBy: AlertResolvedBy;
  }
): Promise<RepoIngestResult & { repoId: string }> {
  const { source, repo, packageIds, now, completeSnapshots, resolvedBy } = args;
  const scanIssue = args.scanIssue ?? null;
  const existing = args.existingId ? { id: args.existingId } : null;
  const saved = existing
    ? await tx.repo.update({
        where: { id: existing.id },
        data: {
          path: repo.path,
          ecosystem: repo.ecosystem,
          lastScannedAt: now,
          scanIssue,
          // The same gap goes on: told once, not after every upload.
          ...(scanIssue === null && { scanGapNotifiedAt: null }),
        },
      })
    : await tx.repo.create({
        data: {
          orgId,
          name: repo.name,
          source,
          path: repo.path,
          ecosystem: repo.ecosystem,
          included: false,
          firstSeenAt: now,
          lastScannedAt: now,
          scanIssue,
        },
      });

  const alerts = existing
    ? await tx.alert.findMany({
        where: { repoId: saved.id },
        select: {
          id: true,
          resolvedAt: true,
          advisory: {
            select: {
              packageId: true,
              affected: true,
              packages: true,
              package: { select: { ecosystem: true, name: true } },
            },
          },
        },
      })
    : [];
  const alertPackageIds = [...new Set(alerts.map((a) => a.advisory.packageId))];
  const previous =
    alertPackageIds.length > 0
      ? (
          await tx.dependency.findMany({
            where: { repoId: saved.id, packageId: { in: alertPackageIds } },
            select: { packageId: true, installedVersion: true, unresolved: true, constraint: true },
          })
        ).map(({ installedVersion, ...d }) => ({ ...d, version: installedVersion }))
      : [];

  await tx.dependency.deleteMany({ where: { repoId: saved.id } });
  const rows = repo.dependencies.flatMap((dep) => {
    const packageId = packageIds.get(packageKey(dep.ecosystem, dep.name));
    return packageId
      ? [
          {
            orgId,
            repoId: saved.id,
            packageId,
            installedVersion: dep.version,
            direct: dep.direct,
            dev: dep.dev,
            manager: dep.manager,
            group: dep.group,
            requirement: dep.requirement,
            project: dep.project,
            constraint: dep.constraint,
            metadata: dep.metadata,
            unresolved: dep.unresolved,
          },
        ]
      : [];
  });
  if (rows.length > 0) await tx.dependency.createMany({ data: rows });

  const plan = planAlertResolution(
    alerts.map((a) => ({
      id: a.id,
      resolvedAt: a.resolvedAt,
      packageId: a.advisory.packageId,
      ecosystem: a.advisory.package.ecosystem,
      packageName: a.advisory.package.name,
      affected: a.advisory.affected,
      covered: a.advisory.packages,
    })),
    previous,
    completeSnapshots,
    repo.dependencies.flatMap((dep) => {
      const packageId = packageIds.get(packageKey(dep.ecosystem, dep.name));
      return packageId
        ? [
            {
              packageId,
              ecosystem: dep.ecosystem,
              name: dep.name,
              version: dep.version,
              unresolved: dep.unresolved,
              constraint: dep.constraint,
            },
          ]
        : [];
    }),
    args.authoritative ?? false
  );
  if (plan.resolve.length > 0)
    await tx.alert.updateMany({
      where: { id: { in: plan.resolve } },
      data: {
        resolvedAt: now,
        resolvedBy,
      },
    });
  if (plan.reopen.length > 0) {
    await tx.alert.updateMany({
      where: { id: { in: plan.reopen } },
      data: { resolvedAt: null, resolvedBy: null },
    });
    // The repo had moved past it: that is news again, unless members heard about it days ago. A
    // backlog alert not mailed yet stays one, or the first-scan summary would leave it out.
    await tx.alert.updateMany({
      where: {
        id: { in: plan.reopen },
        OR: [
          { deliveredAt: null, kind: "new" },
          { deliveredAt: { lt: new Date(now.getTime() - RENOTIFY_AFTER_MS) } },
        ],
      },
      data: { kind: "new", deliveredAt: null, reviewedAt: null, reopenedAt: now },
    });
  }

  let runtimesChanged = false;
  if (repo.runtimes) {
    const previous = await tx.repoRuntime.findMany({
      where: { repoId: saved.id },
      select: { name: true, version: true, normalized: true },
    });
    runtimesChanged = runtimesAdded(previous, repo.runtimes);
    await tx.repoRuntime.deleteMany({ where: { repoId: saved.id } });
    if (repo.runtimes.length > 0) {
      await tx.repoRuntime.createMany({
        data: repo.runtimes.map((r) => ({
          orgId,
          repoId: saved.id,
          name: r.name,
          version: r.version,
          normalized: r.normalized ?? null,
          source: r.source,
          unresolved: r.unresolved ?? false,
          image: r.image ?? null,
          constraint: isConstraintRow({ ...r, unresolved: r.unresolved ?? false }),
        })),
      });
    }
  }

  return {
    name: repo.name,
    repoId: saved.id,
    created: !existing,
    dependencies: rows.length,
    direct: rows.filter((r) => r.direct).length,
    runtimes: repo.runtimes ? repo.runtimes.length : null,
    runtimesChanged,
    alertsResolved: plan.resolve.length,
    alertsReopened: plan.reopen.length,
  };
}

export type ScannerOrgResolution =
  { ok: true; orgId: string } | { ok: false; reason: "no_org" | "ambiguous_org" | "unknown_org" };

/** The scanner token is instance-wide; it maps to SCANNER_ORG_ID or the only org. */
export async function resolveScannerOrg(
  db: PrismaClient,
  configuredOrgId: string | undefined
): Promise<ScannerOrgResolution> {
  if (configuredOrgId) {
    const org = await db.org.findUnique({ where: { id: configuredOrgId }, select: { id: true } });
    return org ? { ok: true, orgId: org.id } : { ok: false, reason: "unknown_org" };
  }
  const orgs = await db.org.findMany({
    select: { id: true },
    take: 2,
    orderBy: { createdAt: "asc" },
  });
  if (orgs.length === 0) return { ok: false, reason: "no_org" };
  if (orgs.length > 1) return { ok: false, reason: "ambiguous_org" };
  return { ok: true, orgId: orgs[0].id };
}
