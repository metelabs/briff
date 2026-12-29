import semver from "semver";

// What `GET /api/fixes` answers. The app builds it (src/lib/fixes/plan.ts), the action reads it.

export interface PlanAdvisory {
  id: string;
  /** CRITICAL, HIGH, MODERATE, LOW or UNKNOWN. */
  severity: string;
  /** Known to be used in real attacks (CISA). */
  exploited: boolean;
}

/** One installed version and the version on its release line that closes every advisory on it. */
export interface PlannedFix {
  package: string;
  installed: string;
  target: string;
  advisories: PlanAdvisory[];
}

export type ManualReason = "no_fix" | "malware";

export interface ManualFix {
  package: string;
  installed: string;
  reason: ManualReason;
  advisories: PlanAdvisory[];
}

export interface FixPlan {
  version: 1;
  repo: string;
  /** In a stream, so Briff checks it. */
  watched: boolean;
  /** Most urgent first. */
  fixes: PlannedFix[];
  manual: ManualFix[];
  /** Packages with open advisories in ecosystems the action cannot update. */
  otherPackages: number;
}

export const NPM_NAME = /^(?:@[a-z0-9~][a-z0-9._~-]*\/)?[a-z0-9~][a-z0-9._~-]*$/i;
const ADVISORY_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/;
const SEVERITY = /^[A-Z]{1,20}$/;

function record(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("Briff sent an answer this version of briff-fix does not understand.");
  return value as Record<string, unknown>;
}

function matching(value: unknown, pattern: RegExp): string {
  if (typeof value !== "string" || !pattern.test(value))
    throw new Error("Briff sent an answer this version of briff-fix does not understand.");
  return value;
}

function version(value: unknown): string {
  const valid = typeof value === "string" ? semver.valid(value) : null;
  if (!valid) throw new Error("Briff sent a version that is not one.");
  return valid;
}

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

function advisories(value: unknown): PlanAdvisory[] {
  return list(value).map((entry) => {
    const a = record(entry);
    return {
      id: matching(a.id, ADVISORY_ID),
      severity: matching(a.severity, SEVERITY),
      exploited: a.exploited === true,
    };
  });
}

/** Checks the answer: its names and versions reach npm's command line and a pull request. */
export function parsePlan(value: unknown): FixPlan {
  const plan = record(value);
  if (plan.version !== 1) throw new Error("Update briff-fix: Briff answers in a newer format.");
  return {
    version: 1,
    repo: typeof plan.repo === "string" ? plan.repo : "",
    watched: plan.watched === true,
    fixes: list(plan.fixes).map((entry) => {
      const f = record(entry);
      return {
        package: matching(f.package, NPM_NAME),
        installed: version(f.installed),
        target: version(f.target),
        advisories: advisories(f.advisories),
      };
    }),
    manual: list(plan.manual).map((entry) => {
      const m = record(entry);
      return {
        package: matching(m.package, NPM_NAME),
        // Shown only, never installed: it may be a version npm would not accept.
        installed: matching(m.installed, /^[A-Za-z0-9.+_-]{1,100}$/),
        reason: m.reason === "malware" ? "malware" : "no_fix",
        advisories: advisories(m.advisories),
      };
    }),
    otherPackages: typeof plan.otherPackages === "number" ? plan.otherPackages : 0,
  };
}
