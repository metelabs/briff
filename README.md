<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="public/brand/lockup-dark.svg">
    <img src="public/brand/lockup.svg" alt="Briff" height="40">
  </picture>
</p>

# Briff

[![CI](https://github.com/metelabs/briff/actions/workflows/ci.yml/badge.svg)](https://github.com/metelabs/briff/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/metelabs/briff?sort=semver)](https://github.com/metelabs/briff/releases)
[![License: AGPL-3.0-only](https://img.shields.io/badge/license-AGPL--3.0--only-blue)](LICENSE)

**Status: public beta.** Pre-1.0: the payload of `briff-scan` 0.x stays compatible, but
configuration and pages can still change between minor releases; read the
[changelog](CHANGELOG.md) before upgrading ([docs/UPGRADING.md](docs/UPGRADING.md)).

Briff watches the packages and runtimes your repositories actually use and tells you what
changed for them. Once a week it sends one email: the releases, deprecations, deadlines and
security fixes that touch your stack, each with the repos it affects and what to run. When a
security advisory hits an installed version, it emails the same day. It learns your stack from
lockfiles and runtime files only; it never reads source code.

Briff is a Next.js app and a worker on Postgres. Two ways to start:

- **Hosted beta:** sign up at [app.briff.dev](https://app.briff.dev). Sign-ups are open: each
  new organisation starts on the Free plan (10 repos, 2 streams including the default one, 1
  member); Pro and Team are paid through Paddle from Settings → Billing
  ([docs/BILLING.md](docs/BILLING.md)).
- **Self-hosted:** one Docker image and Postgres, no plans and no limits; the step-by-step guide is
  on the docs site at [app.briff.dev/docs/self-hosting/install](https://app.briff.dev/docs/self-hosting/install)
  (offline: [docs/SELF-HOSTING.md](docs/SELF-HOSTING.md)), the short version is under
  [Self-hosting](#self-hosting) below.

## What you get

- **Weekly bulletin** (Monday 04:00 UTC, per stream): items sorted into _act_, _know_ and the
  rest. Every act item names the affected repos, the version each one runs and the version
  to move to. Fix commands never cross the installed major; an end-of-life line gets a
  migration sentence instead.
- **Same-day security alerts**: OSV advisories for installed versions (checked every 4 hours and after each upload, critical
  and high emailed at once) and runtime security releases (Node.js, PHP, Python, ... checked
  hourly), with a follow-up when the fix is published or a newly scanned repo turns out to be
  affected.
- **Runtime and end-of-life view**: what every repo runs (Dockerfile `FROM`, compose images,
  `.nvmrc`, `engines`, `go.mod`, ...) against the end-of-life table and the newest release.
- **Streams**: named repo sets with their own bulletin, e.g. one per client or team.
- **Teams**: invite teammates by email as members or owners; everyone gets the bulletins and
  alerts, and one account can switch between several organisations.

Sources are official feeds only (release feeds, vendor blogs, security advisories, OSV); no
HTML scraping. The list and the matching rules are in [docs/SOURCES.md](docs/SOURCES.md).

## What Briff reads

- **Packages:** npm/pnpm/yarn; Composer; PyPI (Poetry, uv, Pipfile and requirements);
  Go modules; RubyGems/Bundler; crates.io/Cargo; Maven (`pom.xml`, Gradle lockfiles and
  version catalogs); NuGet; pub (Dart/Flutter); SwiftPM; Hex (Elixir). Package pins feed
  OSV checks, registry metadata and ecosystem-specific fix advice on the installed line.
- **GitHub Actions:** literal workflow `uses:` references, with tag/SHA pinning advice.
  Local actions, Docker references and expressions are skipped.
- **Runtimes:** Node.js, PHP, Python, Go, Ruby, Java, .NET, Rust, PostgreSQL, MySQL,
  MariaDB, Redis, Valkey, nginx, Deno and Bun, from version files, manifests and images.
  Support dates refresh daily from endoflife.date, including Debian, Ubuntu and Alpine,
  with “EOL in N days” facts. Rust and Valkey have no lifecycle catalog entry.
- **Docker base images:** an alert when a fix for a short base-package list (including
  OpenSSL, zlib, libc and curl) is published for the image's Debian, Ubuntu or Alpine
  release, grouped per image with one action: rebuild on the latest tag, or migrate an
  end-of-life distro. Briff cannot see the installed packages inside an image, so older
  fixes are assumed to be in it and open issues are only counted; packages added by
  Dockerfile commands are not covered.
- **Curated news:** ecosystem feeds are scoped to streams whose repos use the matching
  ecosystem or runtime. See [docs/SOURCES.md](docs/SOURCES.md) for the feeds and rules.

The exact file paths come from `packages/scan/src/files.ts` and `discover.ts`;
[docs/GITHUB-APP.md](docs/GITHUB-APP.md) lists them for readers.

## What Briff would have sent

- [PHP2Shell, October 2026](docs/replay/php2shell.html): an urgent email 28 minutes after
  php.net's advance notice, the fix email (one PHP block, one action per repo, five sources)
  26 minutes after the advisories, and the weekly act item.
- [Node.js security releases, October 2026](docs/replay/node-oct-2026.html): the
  announcement, then the "fix released" follow-up with one action per repo.

Each page is a replay: the real dated items from the sources, a few sample repos, and
Briff's own pipeline run hour by hour with a fake clock (no database, no SMTP, no LLM).
The left column is what happened in the world, with sources; the right column is each email
rendered by the production template, with its send time and the delay from the item that
triggered it. Every incident becomes a replay case in `src/replay/replay.test.ts`.
Regenerate with `npm run replay -- php2shell --out docs/replay/php2shell.html`.

## How Briff reads your repos

Three ways, all built on the same parser code ([`packages/scan`](packages/scan), MIT):

| Way                      | Setup                                                        | Docs                                     |
| ------------------------ | ------------------------------------------------------------ | ---------------------------------------- |
| GitHub App               | "Connect GitHub" in the app; contents and metadata read-only | [docs/GITHUB-APP.md](docs/GITHUB-APP.md) |
| GitHub Action            | a scan token as a repo secret and a 20-line workflow         | [docs/SCANNER.md](docs/SCANNER.md)       |
| CLI (`npx briff-scan@0`) | a scan token; one repo or every repo under a folder          | [docs/SCANNER.md](docs/SCANNER.md)       |

What is sent is `{package, installed version, direct}` and `{runtime, version, file}` per
repo, plus the repo name. Run `npx briff-scan@0 --dry-run --json` to see the exact payload.
The GitHub App fetches only the lockfile, manifest and runtime file paths listed in
docs/GITHUB-APP.md and does not store their contents.

Every outbound connection the server makes and what it carries is listed in
[docs/PRIVACY.md](docs/PRIVACY.md). Repo names reach the language model only as per-request
aliases (`repo-1`, `repo-2`, ...).

## Self-hosting

Briff is one Docker image (`ghcr.io/metelabs/briff`) run twice, as `web` and `worker`, next to
Postgres 16. [`compose.yaml`](compose.yaml) runs all three and
[`.env.selfhost.example`](.env.selfhost.example) documents every variable:

```bash
curl -fsSLO https://raw.githubusercontent.com/metelabs/briff/main/compose.yaml
curl -fsSL -o .env https://raw.githubusercontent.com/metelabs/briff/main/.env.selfhost.example
# set POSTGRES_PASSWORD, BETTER_AUTH_SECRET, BETTER_AUTH_URL and BRIFF_VERSION in .env
docker compose pull && docker compose up -d
```

The full guide is on the docs site, **[app.briff.dev/docs](https://app.briff.dev/docs/self-hosting/install)**
(every instance serves the same pages at `/docs`; offline, read
[docs/SELF-HOSTING.md](docs/SELF-HOSTING.md)): requirements, install, the
first account as instance admin, what works without SMTP, an Anthropic key or a GitHub App,
connecting repos, a Caddy example, updates, backups, health, logs and troubleshooting.
[docs/UPGRADING.md](docs/UPGRADING.md) covers versions and breaking changes.
`scripts/smoke.sh` checks a stack end to end. There is no separate self-hosted tier; the image
builds from this repository with `docker build .` without secrets or env.
Health, job failure alerts (email and an optional webhook) and optional Sentry are described in
[docs/OPERATIONS.md](docs/OPERATIONS.md).

Password reset ("Forgot password?" on the sign-in page), email verification and changing the
sign-in email or password (Settings → Account) need no extra variables: their links are built
from `BETTER_AUTH_URL` and sent through the SMTP relay above (without SMTP they are not sent;
outside production the link is logged instead). Verification does not block sign-in, but an
account that has not verified its email 7 days after sign-up stops receiving bulletins and
alerts. Accounts that existed before verification was added count as verified.

Operator notes for the hosted instance at app.briff.dev (its servers, deploy hooks and
credentials) are kept outside this repository; everything a self-hosted instance needs is here.

## Development

Node 22, npm, Docker for Postgres.

```bash
docker compose -f docker-compose.dev.yml up -d   # Postgres 16 on 127.0.0.1:55432
cp .env.example .env                  # set BETTER_AUTH_SECRET; DATABASE_URL is preset
npm ci                                # also runs prisma generate
npm run db:migrate                    # prisma migrate dev
npm run dev                           # web on :3000; the first sign-up (/signup or /login) owns the instance
npm run dev:worker                    # worker with watch
```

Without an Anthropic key, set `BRIFF_LLM_FAKE=true` in `.env` for a deterministic stand-in.
Checks before a pull request: `npm run typecheck && npm run lint && npm test`; DB-backed tests
run when `TEST_DATABASE_URL` points at a disposable, migrated database. Contribution rules are
in [CONTRIBUTING.md](CONTRIBUTING.md); architecture and code conventions in
[AGENTS.md](AGENTS.md) (written for people and coding agents alike). Release notes:
[CHANGELOG.md](CHANGELOG.md). Security reports: [SECURITY.md](SECURITY.md).

## License

Copyright (C) 2026 Fikret Yunus Yildiz.

- **Briff** (this repository: web app, worker, pipeline) is licensed under the
  [GNU Affero General Public License v3.0 only](LICENSE) (`AGPL-3.0-only`). You may run,
  study, change and share it; if you run a modified version as a network service, you must
  offer its users the source of that version.
- **The scanner** ([`packages/scan`](packages/scan), the `briff-scan` npm package) is
  [MIT](packages/scan/LICENSE), so it can run in anyone's CI or on any machine, inside any
  project, without license obligations beyond keeping the notice. It only reads lockfiles
  and runtime files and uploads package names, versions and runtimes.
