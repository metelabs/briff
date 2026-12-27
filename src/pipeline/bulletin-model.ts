import type { BaseImageGroup } from "@/security/base-image-view";
import type { Language } from "@/lib/i18n";
import type { Ecosystem } from "@scan/ecosystems";

import type { Bucket } from "./buckets";
import type { Section, TodoKind } from "./bulletin";
import type { RepoUpgrade } from "./upgrades";

// What the email and the /b/<id> page render, and the pure helpers over it. No database:
// loadBulletinView (bulletin-view.ts) fills it through withOrg; the landing page's sample
// and the replay build it from the pipeline's own output.

export interface BulletinViewItem {
  itemId: string;
  bucket: Bucket;
  headline: string;
  line: string;
  /** act: command or step; know: short phrase after `todo`. Empty on older bulletins. */
  action: string;
  todo: TodoKind | null;
  title: string;
  url: string;
  sourceName: string;
  affectedRepos: string[];
  dueAt: Date | null;
  /**
   * Items folded into this one: older releases of the same package (`release`),
   * or blog posts on the same story as a security item.
   */
  folded: { title: string; url: string; release: boolean }[];
  /** Per repo: installed version(s) -> the version the action moves it to; empty when none. */
  upgrades: RepoUpgrade[];
}

/** One line per package: every advisory of the period for it, across the stream's repos. */
export interface BulletinViewAlert {
  packageName: string;
  /** The package's ecosystem when it is not npm (the per-repo commands follow it). */
  ecosystem?: Exclude<Ecosystem, "npm">;
  /** The most severe advisory's severity. */
  severity: string | null;
  /** Advisory ids, most severe first; the line links the first. */
  osvIds: string[];
  repos: string[];
  /** Per release line, e.g. `4.7.10` or `15.5.9 (budget) · 14.2.35 (tracker)`. */
  fixed: string | null;
  /** Installed versions are known but some release line has no fix on it (no major upgrades). */
  noLineFix: boolean;
  /**
   * No affected repo has the package as a direct dependency: labelled "transitive", listed
   * after the direct lines, and without a fix (the update belongs to whatever pulls it in).
   */
  transitive: boolean;
  /** One entry per affected repo: its affected installed versions and the fix for its line. */
  installs: RepoUpgrade[];
}

/** Advisories behind alert lines (a line can stand for several). */
export function advisoryCount(alerts: readonly Pick<BulletinViewAlert, "osvIds">[]): number {
  return alerts.reduce((n, a) => n + a.osvIds.length, 0);
}

/** Bulletin page lists this many alert lines, then a count of the advisories left. */
export const BULLETIN_ALERT_LIMIT = 15;

export interface BulletinView {
  id: string;
  orgId: string;
  weekLabel: string;
  /** Null for bulletins whose stream was deleted. */
  streamId: string | null;
  streamName: string | null;
  language: Language;
  subject: string;
  summary: string;
  minorCount: number;
  model: string;
  promptVersion: string;
  /** Written in economy mode (the org was past its monthly LLM budget); absent = false. */
  condensed?: boolean;
  createdAt: Date;
  emailStatus: string;
  /** When the bulletin email went out; null until it was sent. */
  emailSentAt: Date | null;
  /**
   * A bulletin stored by the removed admin "Preview synthesis"; such rows remain until the
   * columns are dropped, and are never emailed.
   */
  preview: boolean;
  act: BulletinViewItem[];
  know: BulletinViewItem[];
  rest: BulletinViewItem[];
  /**
   * The minor updates behind `minorCount` that were stored with the bulletin (capped, so it
   * can be shorter); empty for bulletins stored before they were.
   */
  minor: BulletinViewItem[];
  /** New advisories of the period, one line per package. */
  alerts: BulletinViewAlert[];
  /** Advisories of the period from a repo's first scan; their own, secondary group. */
  backlogAlerts: BulletinViewAlert[];
  baseImageAlerts?: BaseImageGroup[];
}

/** Rows stored before synthesis-v2 have no section; security and deadlines read as "act". */
export function sectionOf(section: Section | null, bucket: Bucket): Section {
  if (section) return section;
  return bucket === "security" || bucket === "deadline" ? "act" : "know";
}

/** Everything the email does not list: rest items plus minor ones (`minor` is within `minorCount`). */
export function restCount(view: Pick<BulletinView, "rest" | "minorCount">): number {
  return view.rest.length + view.minorCount;
}

export function allItems(
  view: Pick<BulletinView, "act" | "know" | "rest" | "minor">
): BulletinViewItem[] {
  return [...view.act, ...view.know, ...view.rest, ...view.minor];
}

/** `Bulletin.model` of an edition no model wrote (outputWithoutModel). */
export const NO_MODEL = "rule";

/** `Bulletin.model` of a week with nothing to report (quiet-week.ts): no model was needed. */
export const QUIET_WEEK = "quiet";

/** Older advisories can still be open in a quiet week, so it never says "nothing needs you". */
export const isQuiet = (view: Pick<BulletinView, "model">): boolean => view.model === QUIET_WEEK;

const NO_MODEL_NOTE =
  "Written without AI this week: items show their own titles, and every fix is worked out from your installed versions as usual.";

/** How this edition differs from a normal one, for its page and email; null when it does not. */
export function editionNote(view: Pick<BulletinView, "model" | "condensed">): string | null {
  if (view.model === NO_MODEL) return NO_MODEL_NOTE;
  return view.condensed ? CONDENSED_NOTE : null;
}

const NAMED_PACKAGES = 3;

/**
 * What a first scan's older advisories mean for this edition, for its page and email; null when none
 * is critical, high or unrated. They are no news of the week, so "1 item needs your attention" does
 * not count them, and on its own would read as if nothing else was wrong.
 */
export function backlogNote(view: Pick<BulletinView, "backlogAlerts">): string | null {
  const serious = view.backlogAlerts.filter(
    (a) => !/^(low|moderate|medium)$/i.test(a.severity ?? "")
  );
  if (serious.length === 0) return null;
  const count = advisoryCount(view.backlogAlerts);
  const packages = view.backlogAlerts.length;
  const names = serious.slice(0, NAMED_PACKAGES).map((a) => a.packageName);
  const more = serious.length - names.length;
  const listed = more > 0 ? [...names, `${more} more`] : names;
  const which =
    listed.length === 1 ? listed[0] : `${listed.slice(0, -1).join(", ")} and ${listed.at(-1)}`;
  return `The first scan also found ${count} older ${count === 1 ? "advisory" : "advisories"} in ${packages} ${packages === 1 ? "package" : "packages"}, the most serious in ${which}. They come on top of this week's items; Alerts shows what to do for each.`;
}

/** Shown on a condensed bulletin's page and in its email. */
export const CONDENSED_NOTE =
  "Condensed edition: this organisation reached its monthly AI budget, so a smaller model wrote this bulletin. Same-day security alerts are not affected.";
