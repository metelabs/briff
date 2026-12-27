import type { AlertFixLine, AlertPackageGroup } from "./alert-groups";

// The text behind "Copy prompt" on an alert: the fix as a task for a coding agent. Built only from
// what Briff derived itself (versions, repos, commands, advisory ids). An advisory's summary is
// written by third parties and stays out: an agent would read it as an instruction.

const oneLine = (value: string): string => value.replace(/[\s`]+/g, " ").trim();

/** As it is, since spaces inside a quoted path matter; none when it would break out of its line. */
const commandText = (command: string): string =>
  /[\r\n`]/.test(command) ? "(copy the command from Briff)" : `\`${command}\``;

const MAX_IDS = 20;

/** A package can be direct in one repo and come in through another package in the next. */
function dependencyRules(group: AlertPackageGroup): string[] {
  const isTransitive = (repo: string, fix: AlertFixLine) =>
    fix.installs.some((i) => i.repo === repo && i.transitive);
  // `repos`, not `installs`: a malware line has none, and its repos need a rule too.
  const names = (transitive: boolean) => [
    ...new Set(
      group.fixes.flatMap((f) => f.repos.filter((r) => isTransitive(r, f) === transitive))
    ),
  ];
  const [direct, transitive] = [names(false).map(oneLine), names(true).map(oneLine)];
  const mixed = direct.length > 0 && transitive.length > 0;
  const inRepos = (repos: string[]) => (mixed ? `In ${repos.join(", ")}: ` : "");
  const rules: string[] = [];
  if (transitive.length === 0 || mixed) {
    rules.push(`- ${inRepos(direct)}Change no other dependency.`);
  }
  if (transitive.length > 0) {
    rules.push(
      `- ${inRepos(transitive)}The package comes in through another one. Find which, and update that one if a release with the fix exists. Use an override only when none does, and say so.`
    );
  }
  return rules;
}

export function fixPrompt(group: AlertPackageGroup): string | null {
  if (group.fixes.length === 0) return null;
  const pkg = oneLine(group.packageName);
  const lines = [
    `Fix the known vulnerabilities in the dependency \`${pkg}\` in this repository.`,
    "",
  ];

  lines.push("What applies to which repository:");
  for (const fix of group.fixes) {
    const step = [fix.text && oneLine(fix.text), fix.command && commandText(fix.command)]
      .filter(Boolean)
      .join(" ");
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
    ...dependencyRules(group),
    "- Run the type check, the tests and the build. If something breaks, fix the cause or report it; do not skip tests.",
    "- Then show the installed version from the lockfile and summarise what changed."
  );
  return lines.join("\n");
}
