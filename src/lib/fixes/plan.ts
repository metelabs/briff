import { isReviewedBacklog, type ReviewableAlert } from "@/pipeline/alert-review";
import { lineFixes, releaseLine } from "@/pipeline/fixes";
import { isExploited, severityLabel, severityRank } from "@/security/plan";
import {
  affectedInstalls,
  fixedVersionFor,
  isAffected,
  isMalware,
  type OsvRange,
} from "@/sources/osv";
import {
  NPM_NAME,
  type FixPlan,
  type ManualFix,
  type PlanAdvisory,
  type PlannedFix,
} from "@fix/plan";
import semver from "semver";

// The npm updates one repo needs, for the briff-fix action (pure). The versions follow the rules of
// every other fix Briff names (`lineFixes`): on the installed release line, or none.

export interface FixPlanRow extends ReviewableAlert {
  advisory: {
    osvId: string;
    severity: string | null;
    aliases: unknown;
    exploitedAt: Date | null;
    affected: unknown;
    package: { name: string; ecosystem: string };
  };
  installedVersions: string[];
}

interface Found {
  advisory: PlanAdvisory;
  /** The version that closes it for this install, on whatever line. */
  fix: string | null;
  /** The version that closes it for another installed version; null when that one has no fix. */
  fixFor: (version: string) => string | null;
  affects: (version: string) => boolean;
}

/**
 * The version on the installed line that closes all of `fixable`. An advisory can affect a line
 * again after its first fix, so the highest fix is checked against every one of them.
 */
function cleanTarget(repo: string, installed: string, fixable: readonly Found[]): string | null {
  const line = releaseLine(semver.valid(installed) ?? installed);
  let target =
    lineFixes(
      null,
      fixable.map(({ fix }) => ({ repo, installed, fix }))
    )?.[0].version ?? null;
  for (;;) {
    const version = target;
    const open = version && fixable.find((f) => f.affects(version));
    if (!version || !open) return version;
    const next = open.fixFor(version);
    // Only upwards on the same line, so this ends.
    if (!next || releaseLine(next) !== line || !semver.gt(next, version)) return null;
    target = next;
  }
}

interface Install {
  package: string;
  installed: string;
  malware: boolean;
  found: Map<string, Found>;
}

const urgency = (list: readonly PlanAdvisory[]): number =>
  Math.max(...list.map((a) => severityRank(a.severity) + (a.exploited ? 100 : 0)));

function byUrgency<T extends { package: string; installed: string; advisories: PlanAdvisory[] }>(
  a: T,
  b: T
): number {
  return (
    urgency(b.advisories) - urgency(a.advisories) ||
    a.package.localeCompare(b.package) ||
    a.installed.localeCompare(b.installed)
  );
}

export function fixPlan(repo: string, watched: boolean, rows: readonly FixPlanRow[]): FixPlan {
  const installs = new Map<string, Install>();
  const other = new Set<string>();
  // Backlog someone marked as reviewed was looked at and left as it is.
  for (const row of rows.filter((r) => !isReviewedBacklog(r))) {
    const { advisory } = row;
    const { name, ecosystem } = advisory.package;
    if (ecosystem !== "npm") {
      other.add(`${ecosystem}\0${name}`);
      continue;
    }
    if (!NPM_NAME.test(name)) continue;
    const ranges = advisory.affected as OsvRange[];
    const aliases = Array.isArray(advisory.aliases) ? advisory.aliases : [];
    const malware = isMalware([advisory.osvId, ...aliases]);
    for (const installed of affectedInstalls(ranges, row.installedVersions, (v) => v)) {
      const key = `${name}\0${installed}`;
      const entry: Install = installs.get(key) ?? {
        package: name,
        installed,
        malware: false,
        found: new Map(),
      };
      entry.malware ||= malware;
      entry.found.set(advisory.osvId, {
        advisory: {
          id: advisory.osvId,
          severity: severityLabel(advisory.severity),
          exploited: isExploited(advisory),
        },
        fix: fixedVersionFor(ranges, installed),
        fixFor: (version) => fixedVersionFor(ranges, version),
        affects: (version) => isAffected(ranges, version),
      });
      installs.set(key, entry);
    }
  }

  const fixes: PlannedFix[] = [];
  const manual: ManualFix[] = [];
  for (const { package: name, installed, malware, found } of installs.values()) {
    const line = releaseLine(semver.valid(installed) ?? installed);
    const onLine = (f: Found) => f.fix !== null && releaseLine(f.fix) === line;
    const fixable = malware ? [] : [...found.values()].filter(onLine);
    const target = cleanTarget(repo, installed, fixable);
    // An advisory fixed only on a higher line stays open after the update, and is listed as such.
    const left = target ? [...found.values()].filter((f) => !onLine(f)) : [...found.values()];
    const sorted = (list: Found[]) =>
      list
        .map((f) => f.advisory)
        .sort((a, b) => urgency([b]) - urgency([a]) || a.id.localeCompare(b.id));
    if (target) fixes.push({ package: name, installed, target, advisories: sorted(fixable) });
    if (left.length > 0)
      manual.push({
        package: name,
        installed,
        reason: malware ? "malware" : "no_fix",
        advisories: sorted(left),
      });
  }
  return {
    version: 1,
    repo,
    watched,
    fixes: fixes.sort(byUrgency),
    manual: manual.sort(byUrgency),
    otherPackages: other.size,
  };
}
