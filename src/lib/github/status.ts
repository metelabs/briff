// Where the GitHub App flow sends the browser back to (`/repos?github=<status>`) and the line
// the Repos page shows for it. Pure: shared by the routes and the page.

export const GITHUB_FLOW_STATUSES = [
  "connected",
  "updated",
  "requested",
  "not-configured",
  "invalid-state",
  "forbidden",
  "other-org",
  "at-limit",
  "failed",
] as const;
export type GithubFlowStatus = (typeof GITHUB_FLOW_STATUSES)[number];

export function isGithubFlowStatus(value: unknown): value is GithubFlowStatus {
  return (GITHUB_FLOW_STATUSES as readonly unknown[]).includes(value);
}

export const GITHUB_FLOW_MESSAGES: Record<GithubFlowStatus, { ok: boolean; text: string }> = {
  connected: {
    ok: true,
    text: "GitHub connected. Briff is scanning your repos; they appear here within a minute.",
  },
  updated: {
    ok: true,
    text: "Repo selection updated. Briff scans the repos you added as soon as GitHub reports them.",
  },
  requested: {
    ok: true,
    text: "Install requested. Once an owner of the GitHub organisation approves it, connect GitHub again.",
  },
  "not-configured": {
    ok: false,
    text: "The GitHub App is not set up on this instance. Use the GitHub Action or the local scanner.",
  },
  "invalid-state": {
    ok: false,
    text: "That GitHub link expired or was started in another session. Connect GitHub again from here.",
  },
  forbidden: {
    ok: false,
    text: "Your GitHub account cannot connect that installation: it needs the account it belongs to, or access to every repo it covers. Sign in to GitHub as an owner, then connect again.",
  },
  "other-org": {
    ok: false,
    text: "That GitHub installation is already connected to another Briff organisation.",
  },
  "at-limit": {
    ok: false,
    text: "GitHub installation limit reached on your plan. Upgrade for more installations, or add repos to an installation you already connected. An app installed on GitHub but refused here can be uninstalled there.",
  },
  failed: { ok: false, text: "Connecting GitHub failed. Try again in a minute." },
};
