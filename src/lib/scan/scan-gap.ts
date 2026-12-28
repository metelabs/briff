import { shortDate } from "@/lib/format";

/** The GitHub Action also runs weekly; a day more keeps a late run from counting as a gap. */
export const SCAN_GAP_DAYS = 8;
const DAY_MS = 86_400_000;

export interface CoverageRepo {
  lastScannedAt: Date | null;
  scanIssue: string | null;
  githubInstallation: { suspendedAt: Date | null } | null;
}

/** `Repo.scanIssue` of a scan that could not read some files; null when it read them all. */
export function unreadableFiles(count: number | undefined): string | null {
  if (!count) return null;
  return `${count === 1 ? "1 file" : `${count} files`} could not be read`;
}

/** Why Briff no longer sees what this repo runs now, or null when it does. */
export function scanGap(repo: CoverageRepo, now: Date): string | null {
  if (repo.githubInstallation?.suspendedAt) return "the GitHub App is suspended";
  if (repo.scanIssue) return repo.scanIssue;
  if (!repo.lastScannedAt) return "never scanned";
  if (now.getTime() - repo.lastScannedAt.getTime() > SCAN_GAP_DAYS * DAY_MS)
    return `last scan ${shortDate(repo.lastScannedAt)}`;
  return null;
}
