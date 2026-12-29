import { isReviewedBacklog, type ReviewableAlert } from "@/pipeline/alert-review";
import { lineFixes, releaseLine, type RepoFix } from "@/pipeline/fixes";
import { isExploited, severityLabel, severityRank } from "@/security/plan";
import { affectedInstalls, fixedVersionFor, isMalware, type OsvRange } from "@/sources/osv";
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

interface Install {
  package: string;
  installed: string;
  malware: boolean;
  advisories: Map<string, PlanAdvisory>;
  fixes: RepoFix[];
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
        advisories: new Map(),
        fixes: [],
      };
      entry.malware ||= malware;
      entry.advisories.set(advisory.osvId, {
        id: advisory.osvId,
        severity: severityLabel(advisory.severity),
        exploited: isExploited(advisory),
      });
      entry.fixes.push({ repo, installed, fix: fixedVersionFor(ranges, installed) });
      installs.set(key, entry);
    }
  }

  const fixes: PlannedFix[] = [];
  const manual: ManualFix[] = [];
  for (const entry of installs.values()) {
    const same = [...installs.values()].filter((e) => e.package === entry.package && !e.malware);
    const valid = semver.valid(entry.installed);
    const target =
      entry.malware || !valid
        ? null
        : (lineFixes(
            null,
            same.flatMap((e) => e.fixes)
          )?.find((l) => l.line === releaseLine(valid))?.version ?? null);
    const item = {
      package: entry.package,
      installed: entry.installed,
      advisories: [...entry.advisories.values()].sort(
        (a, b) => urgency([b]) - urgency([a]) || a.id.localeCompare(b.id)
      ),
    };
    if (target) fixes.push({ ...item, target });
    else manual.push({ ...item, reason: entry.malware ? "malware" : "no_fix" });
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
