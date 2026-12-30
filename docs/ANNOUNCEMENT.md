# Announcement drafts

Nothing here has been posted. The repository, the image and the hosted service are already public. Every claim points at
something in this repository; check the list under each text before posting, and re-check
numbers if the code changed since this file was written.

## Hacker News

### Title (max 80 characters)

```
Show HN: Briff – a weekly dependency briefing and same-day CVE emails for repos
```

(79 characters.) Link: `https://github.com/metelabs/briff`.

### First comment

```
Hi HN, I built Briff because I run a few dozen small repos (client sites, side projects,
apps) and kept finding out about security releases for things I actually run from a news
site, days late, with no idea which of my repos were affected.

Briff reads what each repo uses: package pins from 11 ecosystems (npm/pnpm/yarn, Composer,
PyPI, Go modules, Bundler, Cargo, Maven/Gradle, NuGet, pub, SwiftPM and Hex), GitHub Actions
`uses:` references, and runtime files
(Dockerfile FROM lines, compose images, .nvmrc, engines, go.mod, composer.json,
.tool-versions and so on). It never reads source code. You connect repos with a GitHub App
(contents read-only, only those file paths are fetched), a GitHub Action, or a CLI
(`npx briff-scan@0 --dry-run --json` prints exactly what would be uploaded).

From official feeds only (release feeds, vendor security pages, GitHub advisories, OSV) it
sends:

- a weekly email: what changed for the packages and runtimes you use, each item with the
  repos it affects, the version each runs, and the command or step to take;
- a same-day email when a critical or high security release or advisory hits a version you
  run (moderate and low ones wait for the weekly email).

Fix commands never cross the major you have installed. An end-of-life line gets "node 18 is
end-of-life and will not get this fix; move to 22.23.4 or later" instead of a command.

Two replays show what it would have sent, with real dated items and sample repos, run
through the production pipeline on a fake clock (https://app.briff.dev/replay/php2shell and
https://app.briff.dev/replay/node-oct-2026):

- PHP2Shell (October 2026): php.net posted advance notice at 20:32 UTC on 20 Oct; the urgent
  email goes out at 21:00 (+28 min). The GitHub advisories appeared at 13:34 UTC on 21 Oct;
  the fix email with one action per repo goes out at 14:00 (+26 min).
- Node.js October 2026 security releases: the pre-announcement merged 14 Oct 14:05 UTC,
  email at 15:00 (+55 min); the post was rewritten in place with 22.23.4 / 24.22.1 / 26.12.1
  at 12:07 UTC on 21 Oct, "fix released" email at 13:00 (+52 min).

The delay is the hourly collect, not a typo; security sources are polled every hour.

What it does not do: it does not open PRs or touch your repos, it does not scan code for
vulnerabilities, and it cannot see the installed OS package inventory inside a Docker image. Debian, Ubuntu
and Alpine image advisories are candidates from a short base-package list, with rebuild
or migration advice. Runtime support dates refresh daily from endoflife.date, with
"EOL in N days" facts. Curated ecosystem news is scoped to streams using that ecosystem
or runtime. The weekly text uses an LLM (Anthropic); repo names are replaced with aliases
before anything is sent, and the fix commands are computed from your installed versions, not
written by the model. Runtime security emails and OSV advisory emails use no model at all.
docs/PRIVACY.md lists every outbound connection.

It is one Docker image (web + worker) on Postgres; the web app and worker are AGPL-3.0, the
scanner is MIT. Self-hosting is free and has no limits. The hosted version is a public beta at
https://app.briff.dev: free for 10 repos and 2 streams, Pro is $4 a month for 50 repos, Team
$12 for unlimited repos, 10 people and Slack.

Code: https://github.com/metelabs/briff
Self-hosting guide: https://github.com/metelabs/briff/blob/main/docs/SELF-HOSTING.md
```

Check before posting:

- Severity threshold: `emailsImmediately` in `src/security/plan.ts` (critical/high, unknown
  counts as high); runtime urgent path in AGENTS.md ("critical/high/unknown severity only").
- Replay URLs: `src/replay/public-ids.ts`; both pages must answer 200 on app.briff.dev.
- Timelines: `src/replay/replay.test.ts` (php2shell: 28 and 26 minutes; node-oct-2026: the
  send times) and `docs/replay/*.html`.
- Package coverage and paths: `packages/scan/src/discover.ts` (`LOCKFILES`), `files.ts`,
  `ecosystems.ts`; registry adapters: `src/sources/registries.ts`; commands:
  `src/pipeline/install-commands.ts`; OSV planning: `src/security/plan.ts`.
- Actions: `packages/scan/src/actions.ts`, `src/sources/github-actions.ts`.
- Base image limits: `packages/scan/src/distros.ts`, `src/security/base-images.ts`.
- Lifecycle products and daily schedule: `src/lib/runtime-eol-catalog.ts`, `src/worker/scheduler.ts`.
- Scoped news: `src/sources/curated.ts`, docs/SOURCES.md.
- Prices and limits: `PLANS` in `src/lib/plans.ts`; self-hosted has none (`limitsFor`).
- Runtime list: docs/SOURCES.md, "Runtime sources".
- EOL sentence: `src/pipeline/runtime-fixes.ts`.
- "A few dozen small repos": adjust to your own number or drop it.
- Hosted registration: confirm the deployed `ALLOW_SIGNUP` setting before posting.

## Reddit r/selfhosted

Title: `Briff: a self-hosted weekly briefing of what changed in the packages and runtimes your repos use, plus same-day security emails`

```
I've open-sourced Briff, which I've been running for my own repos.

It reads package pins from 11 ecosystems (npm/pnpm/yarn, Composer, PyPI, Go modules,
Bundler, Cargo, Maven/Gradle, NuGet, pub, SwiftPM and Hex), GitHub Actions `uses:`
references and runtime files, never application code, then watches official feeds (release
feeds, vendor security pages, GitHub advisories, OSV, endoflife.date) and emails you:

- once a week: what changed for the things you actually run, per repo, with the step to take
  (pinned image → the tag to move to; floating tag → rebuild; EOL line → the line to migrate to);
- the same day: when a critical or high security release or advisory hits a version you run.

Self-hosting: one Docker image from GHCR run twice (web on port 3000, worker), Postgres 16,
any SMTP relay. An Anthropic API key is optional: it enables triage of release notes and news
and the written summary. Security alerts and their fix commands never use a model. All config is runtime env, documented in .env.example; nothing
is needed at build time. Repos come in through a GitHub App you create on your instance, a
GitHub Action, or a CLI. Guide: docs/SELF-HOSTING.md.

Support dates refresh daily from endoflife.date. Debian/Ubuntu/Alpine image advisories
are candidates: Briff cannot see installed OS packages. News feeds follow each stream's
ecosystems. Self-hosted instances have no plans and no limits. If you would rather not run it,
the hosted version is free for 10 repos.

Every outbound connection is listed in docs/PRIVACY.md. AGPL-3.0 (the scanner is MIT).
Replays of two real incidents, with every email it would have sent and when:
https://app.briff.dev/replay/php2shell

https://github.com/metelabs/briff
```

Claims: package parsers in `packages/scan/src/discover.ts`, lifecycle catalog in
`src/lib/runtime-eol-catalog.ts`, base images in `src/security/base-images.ts`, scoped feeds in
`src/sources/curated.ts`, no limits when self-hosted in `limitsFor` (`src/lib/plans.ts`).

Check before posting: docs/SELF-HOSTING.md and README "Self-hosting"; `.env.example`; r/selfhosted rules (flair
"Release" or "Software", self-promotion limits).

## X / Bluesky (each at most 280 characters on X, 300 on Bluesky with the full URL)

1. Launch (277 characters with the full URL; 267 on X):

   ```
   Briff: weekly stack briefings and same-day security emails. 11 package ecosystems, GitHub Actions, runtimes with EOL dates, Docker base images. Never reads app code. Public beta: hosted sign-ups open, or self-host with Docker + Postgres. AGPL.
   https://github.com/metelabs/briff
   ```

2. Replay (237 characters with the full URL; 222 on X):

   ```
   PHP2Shell: php.net's notice at 20:32 UTC, Briff's replay emails at 21:00. Advisories at 13:34 next day, fix email at 14:00 with one step per repo (set 8.4.27, rebuild the 8.3-fpm image, 8.1 is EOL).
   https://app.briff.dev/replay/php2shell
   ```

3. Self-host (244 characters with the full URL; 203 on X):

   ```
   Self-host it: one Docker image (web + worker), Postgres, any SMTP relay. Repo names reach the LLM only as aliases; runtime and advisory alerts use no model. AGPL-3.0, scanner MIT.
   https://github.com/metelabs/briff/blob/main/docs/SELF-HOSTING.md
   ```

Check before posting: count characters in the client (links count as 23 on X); the PHP2Shell
steps are the `To do` lines in `src/replay/replay.test.ts`. On Bluesky, a link in the text
needs the link card or a facet; paste the URL so the client makes the card.

## FAQ answers for the threads

Paste these when the question comes up; each is one paragraph.

**Why not Dependabot or Renovate?**

```
Keep them; Briff does a different job. Dependabot and Renovate open pull requests repo by repo,
for packages and also for Docker images and version files. They are the better tool when
someone looks at every repo. Briff is for the view across them: it has no write access to your
repos, reads the lockfiles and runtime files of all of them, and sends one email a week with the repos
each item affects and the one step to take, plus a same-day email for critical and high
advisories. It also says things a pull request does not: that a runtime reaches end of life in
N days, that a floating tag already points to the fix and only needs a rebuild, or that a
vendor announced a security release before the advisory exists (the PHP2Shell replay shows an
email 28 minutes after php.net's advance notice). Fix commands stay on the release line you
run, so it never tells you to jump a major to silence an alert. If you want the pull request too,
briff-fix is a GitHub Action that runs in your own CI and opens one per repo with the npm security
fixes, and a second one with routine updates if you ask for it. It does not raise majors, Docker
images or the versions of GitHub Actions.
```

Sources for the comparison, read again before posting:
[Dependabot supported ecosystems](https://docs.github.com/en/code-security/reference/supply-chain-security/supported-ecosystems-and-repositories)
(Docker and Docker Compose included), [Renovate managers](https://docs.renovatebot.com/modules/manager/)
and [Renovate's Node.js files](https://docs.renovatebot.com/node/).

**What data leaves your server?**

```
On a self-hosted instance, only what docs/PRIVACY.md lists, connection by connection.
Package names and installed versions go to OSV for the security scan; public package names
go to the registries for "latest version" lookups; feed URLs are plain GETs. If you set an
Anthropic key, triage and the weekly summary send public item text plus your package names
and versions, but never repo names, org names, emails or tokens: every repo name in a
request is replaced with a per-request alias (repo-1, repo-2, ...) on the server and mapped
back after the answer (src/llm/pseudonym.ts), and an integration test fails if a repo, org,
user or token value reaches a prompt. Runtime and advisory alerts use no model at all. Leave
the Anthropic key empty and nothing goes to Anthropic; leave SMTP empty and no email leaves.
The scanner uploads only {package, version, direct} and {runtime, version, file} per repo;
`npx briff-scan@0 --dry-run --json` prints exactly that.
```

Check before posting: docs/PRIVACY.md ("Outbound connections", "Repo names and the LLM"),
`src/pipeline/llm-payload.integration.test.ts`, the PHP2Shell timeline in
`src/replay/replay.test.ts`.

## Checklist before posting (founder)

1. **The release is live.** The open release PR is merged and deployed.

   ```bash
   curl -s https://app.briff.dev/api/health | head -c 30; echo
   gh release view -R metelabs/briff --json tagName -q .tagName
   ```

   You should see: `{"ok":true,"db":"ok"` and the version of the merged release PR.

2. **The links work logged out.**

   ```bash
   for u in https://briff.dev https://app.briff.dev/replay/php2shell \
     https://app.briff.dev/replay/node-oct-2026 https://app.briff.dev/pricing \
     https://github.com/metelabs/briff/blob/main/docs/SELF-HOSTING.md; do
     printf '%s %s\n' "$(curl -sL -o /dev/null -w '%{http_code}' "$u")" "$u"; done
   ```

   You should see: `200` on every line.

3. **A stranger can start.** In a private window, sign up at `https://app.briff.dev/signup` with an
   address that has no account, open the verification link, and upload one repo with the command
   the page shows. You should see: the repo on **Repos** and its alerts on **Alerts** within a few
   minutes. Delete the organisation afterwards under **Settings → Your data**.
4. **A stranger can self-host.** On a machine without a GHCR login, follow docs/SELF-HOSTING.md
   from the first step. You should see: the sign-up page on port 3000.
5. **Post.** Show HN on a weekday, 14:00–16:00 UTC, and stay in the thread for the first two hours
   (answers above). Reddit and X/Bluesky after the HN post is up.
