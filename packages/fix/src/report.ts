import { createHash } from "node:crypto";

import type { ManualFix, PlanAdvisory, PlannedFix } from "./plan";
import { MIN_AGE_DAYS } from "./routine";
import type { SkipReason, UpdateResult } from "./update";

/** `security`: what Briff has open advisories for. `routine`: newer releases of the project's own packages. */
export type Kind = "security" | "routine";

// The pull request's text (pure). Package names stay in backticks: a bare `@scope` would notify
// the GitHub team of that name.

/** What one directory with a package-lock.json got. */
export interface ProjectReport extends UpdateResult {
  /** "" for the repository's root. */
  dir: string;
  /** Updates someone declined by closing their pull request. */
  declined: PlannedFix[];
}

/** GitHub refuses a pull request text over 65,536 characters. */
const MAX_ROWS = 100;

const why = (advisories: readonly PlanAdvisory[]): string => {
  const shown = advisories
    .slice(0, 5)
    .map(
      (a) =>
        `[${a.id}](https://osv.dev/vulnerability/${a.id}) (${a.severity.toLowerCase()}${a.exploited ? ", **used in attacks**" : ""})`
    );
  const more = advisories.length - shown.length;
  return shown.join(", ") + (more > 0 ? ` and ${more} more` : "");
};

const code = (text: string): string => `\`${text.replace(/[`\r\n|]/g, " ")}\``;
const where = (dir: string): string => (dir ? ` in ${code(dir)}` : "");

function reasonText(reason: SkipReason): string {
  switch (reason.kind) {
    case "manifest":
      return `package.json asks for ${code(reason.spec)}; change it by hand`;
    case "held":
      return reason.by.length > 0
        ? `held back by ${reason.by.slice(0, 3).map(code).join(", ")}, and no version npm may pick accepts the fix`
        : "npm kept the old version";
    case "major":
      return `npm would move ${code(reason.name)} to another major version`;
    case "peer":
      return `${code(reason.name)} would then need ${code(`${reason.peer}@${reason.spec}`)}; update them together by hand`;
    case "npm":
      return `npm could not do it: ${code(reason.message)}`;
    case "time":
      return "no time left in this run; the next one goes on";
  }
}

/** One fix, stable between runs whatever version npm picks in the end. */
export function fixKey(dir: string, fix: PlannedFix): string {
  return createHash("sha256")
    .update(`${dir}\0${fix.package}\0${fix.installed}\0${fix.target}`)
    .digest("hex")
    .slice(0, 12);
}

export const keysOf = (projects: readonly ProjectReport[]): string[] =>
  projects.flatMap((p) => p.applied.map((a) => fixKey(p.dir, a.fix))).sort();

const MARKER = /<!-- briff-fix ([0-9a-f,]*) -->/;

export const markerOf = (keys: readonly string[]): string => `<!-- briff-fix ${keys.join(",")} -->`;

/** The fixes a pull request of this action held; null for any other text. */
export function markedKeys(body: string | null | undefined): string[] | null {
  const found = MARKER.exec(body ?? "");
  return found ? found[1].split(",").filter(Boolean) : null;
}

export function pullRequestBody(
  projects: readonly ProjectReport[],
  manual: readonly ManualFix[],
  otherPackages: number,
  maxRows = MAX_ROWS,
  kind: Kind = "security"
): string {
  const security = kind === "security";
  const updates = projects.flatMap((p) =>
    p.applied.map(({ fix, to }) =>
      [
        `| ${code(fix.package)}${where(p.dir)}`,
        fix.installed,
        to.join(", ") || "removed",
        ...(security ? [why(fix.advisories)] : []),
      ]
        .join(" | ")
        .concat(" |")
    )
  );
  const line = (dir: string, fix: PlannedFix, text: string) =>
    `- ${code(fix.package)} ${fix.installed}${where(dir)} ${security ? "needs" : "→"} ${fix.target}: ${text}.${security ? ` ${why(fix.advisories)}` : ""}`;
  const byHand = [
    ...projects.flatMap((p) =>
      p.skipped.map(({ fix, reason }) => line(p.dir, fix, reasonText(reason)))
    ),
    ...projects.flatMap((p) =>
      p.declined.map((fix) => line(p.dir, fix, "its pull request was closed without merging"))
    ),
    ...manual.map((m) =>
      m.reason === "malware"
        ? `- ${code(m.package)} ${m.installed} is a **malicious release**: remove it and replace every secret it could read. ${why(m.advisories)}`
        : `- ${code(m.package)} ${m.installed} has no fix on its release line; read the advisory. ${why(m.advisories)}`
    ),
  ];
  const moved = projects.flatMap((p) =>
    p.moved.map(
      (m) =>
        `${code(m.name)}${where(p.dir)} ${m.from.join(", ") || "new"} → ${m.to.join(", ") || "removed"}`
    )
  );
  const listed = (rows: readonly string[]) => [
    ...rows.slice(0, maxRows),
    ...(rows.length > maxRows
      ? ["", `${rows.length - maxRows} more are in the job's summary.`]
      : []),
  ];
  return [
    ...(updates.length > 0
      ? [
          security
            ? "These packages have known vulnerabilities in the installed version. The new versions stay on the same release line."
            : `Newer releases of the packages this project asks for, on the same release line and at least ${MIN_AGE_DAYS} days old. Packages with a known vulnerability get a pull request of their own.`,
          "",
          ...(security
            ? ["| Package | From | To | Why |", "| --- | --- | --- | --- |"]
            : ["| Package | From | To |", "| --- | --- | --- |"]),
          ...listed(updates),
        ]
      : ["Nothing could be updated automatically."]),
    ...(moved.length > 0
      ? [
          "",
          "<details>",
          `<summary>${moved.length} other ${moved.length === 1 ? "package" : "packages"} moved with them, within the versions this project accepts</summary>`,
          "",
          ...listed(moved.map((m) => `- ${m}`)),
          "",
          "</details>",
        ]
      : []),
    ...(byHand.length > 0 ? ["", "### Not in this pull request", "", ...listed(byHand)] : []),
    ...(otherPackages > 0
      ? [
          "",
          `${otherPackages} more ${otherPackages === 1 ? "package has" : "packages have"} open advisories outside npm; Briff lists them under Alerts.`,
        ]
      : []),
    "",
    "---",
    "",
    "Opened by [briff-fix](https://github.com/metelabs/briff/tree/main/packages/fix), running in this repository's own workflow. It changed only `package.json` and `package-lock.json`, and ran no package's scripts. It updates this pull request while it is open; push a commit to it and briff-fix leaves it alone. Close it, and the same updates are not proposed again.",
    "",
    "If no checks started, approve them above or see [Checks do not start](https://github.com/metelabs/briff/tree/main/packages/fix#checks-do-not-start).",
  ].join("\n");
}
