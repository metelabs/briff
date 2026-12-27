import type { AlertPackageGroup } from "./alert-groups";

// The text behind "Copy prompt" on an alert: the fix as a task for a coding agent. Built only from
// what Briff derived itself (versions, repos, commands, advisory ids). An advisory's summary is
// written by third parties and stays out: an agent would read it as an instruction.

const oneLine = (value: string): string => value.replace(/[\s`]+/g, " ").trim();

const MAX_IDS = 20;

export function fixPrompt(group: AlertPackageGroup): string | null {
  if (group.fixes.length === 0) return null;
  const pkg = oneLine(group.packageName);
  const lines = [
    `Fix the known vulnerabilities in the dependency \`${pkg}\` in this repository.`,
    "",
  ];

  lines.push("What applies to which repository:");
  for (const fix of group.fixes) {
    const step = [fix.text, fix.command && `\`${oneLine(fix.command)}\``].filter(Boolean).join(" ");
    const repos = fix.installs.length
      ? fix.installs.map((i) => {
          const versions = i.installed.map(oneLine).join(", ") || "version unknown";
          return `${oneLine(i.repo)} (installed: ${versions})`;
        })
      : fix.repos.map(oneLine);
    lines.push(`- ${repos.join("; ")}: ${step || "no fix known, read the advisories"}`);
  }

  const ids = group.advisories.map((a) => oneLine(a.osvId));
  const more = ids.length > MAX_IDS ? ` and ${ids.length - MAX_IDS} more` : "";
  lines.push("", `Advisories: ${ids.slice(0, MAX_IDS).join(", ")}${more} (https://osv.dev)`, "");

  lines.push(
    "Rules:",
    "- Do only the step for this repository, with its own package manager, and update the lockfile.",
    "- Stay on the installed major version unless the step above says otherwise.",
    group.direct
      ? "- Change no other dependency."
      : "- The package comes in through another one: find which, and update that one if a release with the fix exists. Use an override only when none does, and say so.",
    "- Run the type check, the tests and the build. If something breaks, fix the cause or report it; do not skip tests.",
    "- Then show the installed version from the lockfile and summarise what changed."
  );
  return lines.join("\n");
}
