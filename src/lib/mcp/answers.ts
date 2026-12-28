import type { AlertPackageGroup } from "@/pipeline/alert-groups";
import { fixPrompt } from "@/pipeline/fix-prompt";

// The text a coding agent gets back (pure). Only what Briff derived itself: versions, repos,
// commands, advisory ids. An advisory's summary and a bulletin's text start from what third
// parties wrote, and an agent could take them for instructions, so neither is ever returned.

export interface WatchedRepo {
  name: string;
  included: boolean;
  /** Why Briff does not see what the repo runs now; null when it does. */
  gap: string | null;
  lastScan: string | null;
  openAlerts: number;
  /** Of those, first-scan backlog someone marked as reviewed: still open, off the default lists. */
  reviewed: number;
}

const MAX_PACKAGES = 50;
const MAX_REPOS = 200;
const MAX_NOTES = 20;

const oneLine = (value: string): string => value.replace(/[\s`]+/g, " ").trim();
const lastSegment = (name: string): string => name.slice(name.lastIndexOf("/") + 1);

/**
 * The repos an agent means: by full name, else by the last part, since it often knows only its
 * folder or git remote ("shop" for "acme/shop" and the other way round).
 */
export function matchRepos<T extends { name: string }>(repos: readonly T[], asked: string): T[] {
  const want = asked
    .trim()
    .toLowerCase()
    .replace(/\.git$/, "");
  const exact = repos.filter((r) => r.name.toLowerCase() === want);
  if (exact.length > 0) return exact;
  // Two full names that differ only in the owner are two repos.
  return repos.filter((r) => {
    const name = r.name.toLowerCase();
    return (!name.includes("/") || !want.includes("/")) && lastSegment(name) === lastSegment(want);
  });
}

export function unknownRepo(asked: string, repos: readonly WatchedRepo[]): string {
  const known = repos.slice(0, MAX_REPOS).map((r) => oneLine(r.name));
  return `Briff has no repo named "${oneLine(asked)}". Known repos: ${known.join(", ") || "none"}.`;
}

/** What makes "no open alerts" less than an all-clear. */
export function coverageNotes(repos: readonly WatchedRepo[]): string[] {
  const notes = repos.flatMap((r) =>
    !r.included
      ? [`Note: ${oneLine(r.name)} is in no stream, so Briff does not check it.`]
      : r.gap
        ? [`Note: ${oneLine(r.name)} is not fully scanned (${oneLine(r.gap)}).`]
        : []
  );
  const more = notes.length - MAX_NOTES;
  return more > 0
    ? [
        ...notes.slice(0, MAX_NOTES),
        `Note: ${more} more repos are not fully checked; call repos for all.`,
      ]
    : notes;
}

function reviewedNote(repos: readonly WatchedRepo[]): string[] {
  const count = repos.reduce((sum, r) => sum + r.reviewed, 0);
  if (count === 0) return [];
  const which = count === 1 ? "1 older advisory is" : `${count} older advisories are`;
  return [`Note: ${which} still open but marked as reviewed in Briff, so not listed here.`];
}

function alertLine(group: AlertPackageGroup): string {
  const severities = group.severities.map(([label, count]) => `${count} ${label}`).join(", ");
  const facts = [
    severities,
    ...(group.exploited ? ["used in real attacks"] : []),
    ...(group.direct ? [] : ["comes in through another package"]),
  ];
  return `- ${oneLine(group.packageName)} (${group.ecosystem ?? "npm"}): ${facts.join("; ")}; repos: ${group.repos.map(oneLine).join(", ")}`;
}

export function openAlertsAnswer(
  groups: readonly AlertPackageGroup[],
  repos: readonly WatchedRepo[],
  asked: readonly WatchedRepo[] | null
): string {
  const where = asked ? ` in ${asked.map((r) => oneLine(r.name)).join(", ")}` : "";
  const notes = [...reviewedNote(asked ?? repos), ...coverageNotes(asked ?? repos)];
  if (repos.length === 0) return reposAnswer(repos);
  if (groups.length === 0) return [`No open security alerts${where}.`, ...notes].join("\n");
  const more = groups.length - MAX_PACKAGES;
  return [
    `Open security alerts${where}, one line per package:`,
    ...groups.slice(0, MAX_PACKAGES).map(alertLine),
    ...(more > 0 ? [`${more} more packages; ask for one repo to see fewer.`] : []),
    ...notes,
    "Call fix_steps with a package (and the repo you work in) for the versions and commands.",
  ].join("\n");
}

export function fixStepsAnswer(groups: readonly AlertPackageGroup[], pkg: string): string {
  const steps = groups.flatMap((g) => fixPrompt(g) ?? []);
  return steps.length > 0
    ? steps.join("\n\n")
    : `No open alert for "${oneLine(pkg)}". Call open_alerts for the packages that have one.`;
}

export function reposAnswer(repos: readonly WatchedRepo[]): string {
  if (repos.length === 0) return "No repos are connected to Briff yet.";
  const more = repos.length - MAX_REPOS;
  return [
    ...repos.slice(0, MAX_REPOS).map((r) => {
      const state = !r.included
        ? "in no stream, not checked"
        : [
            `${r.openAlerts} open ${r.openAlerts === 1 ? "advisory" : "advisories"}${r.reviewed ? ` (${r.reviewed} marked as reviewed)` : ""}`,
            r.gap ? `not fully scanned (${oneLine(r.gap)})` : `last scan ${r.lastScan}`,
          ].join("; ");
      return `- ${oneLine(r.name)}: ${state}`;
    }),
    ...(more > 0 ? [`${more} more repos.`] : []),
  ].join("\n");
}
