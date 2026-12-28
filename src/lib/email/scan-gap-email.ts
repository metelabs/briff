import type { RenderedEmail } from "./bulletin-email";
import {
  emailHeadline,
  emailNote,
  emailParagraph,
  instanceFooter,
  primaryButton,
} from "./components";
import { emailShell, safeUrl } from "./layout";

const LISTED = 20;
const REASON = "You get this email because you are a member of an organisation on Briff.";

/** "Briff no longer sees these repos": sent once per gap (src/lib/scan/coverage.ts). */
export function renderScanGapEmail(
  repos: readonly { name: string; reason: string }[],
  instanceUrl: string
): RenderedEmail {
  const url = `${instanceUrl.replace(/\/$/, "")}/repos?show=all`;
  const one = repos.length === 1;
  const heading = one
    ? "A repo is not fully scanned"
    : `${repos.length} repos are not fully scanned`;
  const lead = `Briff compares new advisories with the last scan it has. ${
    one ? "This repo's scan is" : "The scans of these repos are"
  } out of date or incomplete, so an advisory for something it misses would not reach you.`;
  const lines = repos.slice(0, LISTED).map((r) => `${r.name}: ${r.reason}`);
  if (repos.length > LISTED) lines.push(`${repos.length - LISTED} more on the Repos page`);
  const note =
    "Check the scanner's last run, or the GitHub App's access to the repo. You hear about a repo again only after a complete scan in between.";
  const footer = instanceFooter(REASON, instanceUrl);
  const subject = `Briff · ${heading.charAt(0).toLowerCase()}${heading.slice(1)}`;
  return {
    subject,
    html: emailShell({
      language: "en",
      title: subject,
      body: [
        emailHeadline(heading),
        emailParagraph(lead),
        ...lines.map(emailParagraph),
        primaryButton(url, "Open Repos"),
        emailNote(note),
      ].join("\n"),
      footer,
      assetBaseUrl: instanceUrl,
    }),
    text: [
      heading,
      "",
      lead,
      "",
      ...lines.map((l) => `- ${l}`),
      "",
      `Open Repos: ${safeUrl(url)}`,
      "",
      note,
      "",
      "--",
      footer,
    ].join("\n"),
  };
}
