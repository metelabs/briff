# Alerts and re-check

Security does not wait for Monday. Briff checks the installed versions of every repo in a stream
against [OSV](https://osv.dev) every four hours and right after each upload, push or stream change, and the runtimes' own security feeds (Node.js,
PHP, Python and the others) every hour.

## Same-day email

- A **new critical or high** advisory for a version you run is emailed the same day, once per
  repo. An advisory without a severity counts as high.
- An advisory that is **known to be used in real attacks** (listed in
  [CISA's catalogue](https://www.cisa.gov/known-exploited-vulnerabilities-catalog)) is emailed whatever its
  severity, comes first and is marked "exploited in attacks".
- Other **moderate and low** advisories are not emailed one by one; they appear on Alerts and in the
  next bulletin.
- A critical, high or unrated **runtime security release** that affects a runtime version a repo
  runs gets its own email within the hour, with what each repo runs and what to move to. When the fix is published after an advance notice, or a
  newly scanned repo turns out to be affected, a short follow-up says so.

## Malicious releases

Some advisories are not about a flaw but about a release that attacks whoever installs it. They are
always critical. Updating is not enough: remove the package, then replace every secret that the
machines and CI runs that installed it could read.

## Where the emails go

To every member's account email, or to the delivery address set in Settings → Delivery. A new
delivery address gets a link first and is used once that link was confirmed. The weekly bulletin
can be turned off there or with the unsubscribe link at its end; security emails are not
affected by it.

## When a repo is not fully scanned

"No alerts" only means something while the scans are recent. When a repo in a stream has had no scan
for 8 days, its files could not all be read, or the GitHub App was suspended, every member gets one
email that names it, and the Repos page shows the reason until the next complete scan.

## The first scan

Advisories a repo already had when it was first scanned are not news, so they are not emailed
one by one. You get one summary email (how many, how many critical or high, which repos), and
the advisories are listed on Alerts under **First-scan backlog** and on the next bulletin's page.

When you have looked through them, **Mark backlog as reviewed** hides the backlog of every stream
from Alerts and the home counts; **Mark reviewed** does the same for one package. Reviewed
advisories stay listed under `/alerts?reviewed=1`. New advisories are never hidden.

## The Alerts page

Alerts lists open advisories one group per package: the highest severity, the affected repos,
the number of advisories and the fix for each installed release line, with a step per repo and a
Copy button. The page follows the stream chosen in the top bar.

- A package that a repo only has **transitively** is labelled as such and gets no install
  command: update the package that pulls it in (`npm ls <package>` shows which).
- When no fixed version exists on the installed release line, the group says so instead of
  suggesting a higher major version.

[briff-fix](fix-pull-requests.md) can open the pull request with the npm fixes for you.

**Copy prompt** on a package copies its fix as a task for a coding agent (Claude Code, Codex, Cursor): the
step per repository, the advisory ids and the rules to follow. It holds only what Briff worked out
itself, never text from an advisory. An agent can also [read the alerts itself](coding-agents.md). Run it in the repository, and review the change like any other.

## Fixed advisories

Briff does not wait for you to mark anything fixed. When a scan no longer finds an affected
version of the package, the alert is resolved and leaves the lists and counts. Alerts shows how
many were resolved this week, and the **Resolved** section lists each of them (package, repo,
advisory, when and which scan resolved it), with a "new since last visit" label on the ones you
have not seen yet. Older resolutions of the last 30 days are folded under **Earlier**.

Removing the package resolves its alerts too, once a scan has read every file it looks for. With
`briff-scan` that takes version 0.2.2 or later; `npx briff-scan@0` always runs the newest.
It works for repos whose packages come from npm, pnpm, Yarn or Composer lockfiles. With other lockfiles
`briff-scan` cannot be sure that a missing package is gone, so there these alerts stay open; the GitHub
App has no such limit.

If a later scan finds an affected version again, for example after a rollback, the alert is open again
and is emailed like a new one, marked "back after a fix". It stays quiet when you were already emailed
about it in the last 7 days.

**Re-check now** asks for that scan at once: for repos connected through the GitHub App, Briff
re-scans every installation of the organisation (at most once every 10 minutes) and reloads the
page when the scans are done. Repos scanned by the Action or the CLI cannot be reached from the
server; the page shows the scanner command to run in the repo instead.
