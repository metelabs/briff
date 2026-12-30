# briff-fix

A GitHub Action that opens one pull request with the npm security updates [Briff](https://briff.dev) found for the
repository it runs in. Setup, limits and troubleshooting:
[docs/getting-started/fix-pull-requests.md](../../docs/getting-started/fix-pull-requests.md).

## What it reads and sends

- It asks Briff (`GET /api/fixes?repo=owner/name`) with a read token. Nothing about your code is sent.
- It lets npm rewrite `package-lock.json` (`npm update --package-lock-only --ignore-scripts`), and raises a pinned version in
  `package.json` when that is the only way. npm asks your registry; no package is installed and no script runs. npm
  gets neither token.
- It checks the result: the vulnerable version is gone, no package it updates or your `package.json` names left its release line, and no package now misses the peer version it needs. An update that
  fails this is undone and listed with the reason.
- With `updates: routine` it asks your registry which releases exist (`npm view`) and lets npm take none younger than 7 days.
- It commits through GitHub's API to `briff/security-updates` or `briff/routine-updates`, never to another branch, and refuses to run for any ref but the
  default branch.

## Inputs

| Input          | Default                                                                    | Meaning                                                                                                                        |
| -------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `briff-token`  | required                                                                   | A Briff read token (Settings → Coding agents)                                                                                  |
| `github-token` | the workflow's token                                                       | Opens the pull request; see [Checks do not start](#checks-do-not-start)                                                        |
| `briff-url`    | `https://app.briff.dev`                                                    | Your own Briff, when you host it                                                                                               |
| `repo`         | the repository                                                             | Its name in Briff, when that differs                                                                                           |
| `updates`      | `security`                                                                 | `routine` for [newer releases](../../docs/getting-started/fix-pull-requests.md#routine-updates) in a pull request of their own |
| `title`        | `fix(deps): update vulnerable packages`, or `chore(deps): update packages` | Title of the pull request and the commit                                                                                       |
| `dry-run`      | `false`                                                                    | `true` only writes the job summary                                                                                             |

Output: `pull-request-url`.

## Checks do not start

GitHub does not start workflows by itself for a pull request opened with the default token.
[What to do](../../docs/getting-started/fix-pull-requests.md#checks-do-not-start).

## Developing

`dist/index.mjs` is what GitHub runs. After a change in `src/`, run `node packages/fix/build.mjs` from the repository root and
commit it too; `src/bundle.test.ts` fails otherwise. MIT licence.
