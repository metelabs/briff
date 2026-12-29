# Fix pull requests (briff-fix)

Briff tells you which version closes an advisory. **briff-fix** makes the change: a GitHub Action in your
own repository that opens one pull request with the npm security updates Briff found there, and keeps it
up to date until you merge it.

The pull request comes from your workflow, with your workflow's permissions. Briff itself still has no
write access to any repo.

## Set it up

You need a repo that Briff scans and that is in a stream, with a `package-lock.json` (npm 7 or newer).

1. In Briff, Settings → **Coding agents** → **Connect an agent**. Name the token `briff-fix`, create it and copy
   the token (it starts with `brf_`). You can skip the commands below it.
2. On GitHub, the repo → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**. Name
   `BRIFF_FIX_TOKEN`, value the token. For many repos, make it an organisation secret once.
3. The repo → **Settings** → **Actions** → **General** → **Workflow permissions**: tick **Allow GitHub Actions to create
   and approve pull requests** → **Save**.
4. Add `.github/workflows/briff-fix.yml` to the default branch:

   ```yaml
   name: briff-fix
   on:
     schedule:
       - cron: "17 6 * * *"
     workflow_dispatch:
   permissions:
     contents: write
     pull-requests: write
   concurrency: briff-fix
   jobs:
     fix:
       runs-on: ubuntu-latest
       timeout-minutes: 20
       steps:
         - uses: actions/checkout@v7
           with:
             persist-credentials: false
         - uses: actions/setup-node@v7
           with:
             node-version: 24
         - uses: metelabs/briff/packages/fix@fix-v1
           with:
             briff-token: ${{ secrets.BRIFF_FIX_TOKEN }}
   ```

   Use the Node.js version your project uses, so that the same npm writes the lockfile. On a self-hosted Briff,
   also set `briff-url: https://briff.example.com`; GitHub's runner must be able to reach it.

5. The repo → **Actions** → **briff-fix** → **Run workflow**. The run's summary says what it did.

## What it does

- **One pull request per repo**, on the branch `briff/security-updates`. A new advisory is added to it; when nothing is
  left to update, briff-fix closes it.
- **Only security updates**, those known to be used in attacks first. It is not a tool for routine updates.
- **Never a new major version.** The versions follow the rules on the [Alerts page](alerts.md#the-alerts-page). What has no
  fix on the installed release line is listed under "Not in this pull request" with the reason.
- **Transitive packages too**, as far as the packages that need them allow it. When one of those pins the
  vulnerable version, it is updated as well, within the versions your project accepts. The pull request lists every
  package that moved.
- **Backlog marked as reviewed** is left out.

## What it does not do

- It does not merge, and it does not tell you that your app still works: your own checks do.
- It installs nothing and runs no package's scripts. npm only rewrites `package-lock.json`, and `package.json` when that pins
  the old version.
- It leaves the branch alone once someone else has committed to it.
- Close the pull request, and the same updates are not proposed again. Another update opens a new one.
- It does not support yarn, pnpm or other ecosystems yet; their fixes stay on Alerts.

## Checks do not start

GitHub does not start your workflows by itself for a pull request that a workflow opened with its default token. Approve
them on the pull request if GitHub offers it, or close and reopen the pull request.

To have them start every time, open it with another token: a fine-grained personal access token for this
repo with **Contents** and **Pull requests** set to **Read and write**, stored as a second secret:

```yaml
with:
  briff-token: ${{ secrets.BRIFF_FIX_TOKEN }}
  github-token: ${{ secrets.BRIFF_FIX_GITHUB_TOKEN }}
```

## When it fails

| The run says                                | Cause and fix                                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Briff refused the token                     | It was revoked, is a scan token, or its creator left the organisation. Create a new one (step 1) |
| Briff has no repo named …                   | Connect the repo, or set `repo:` to its name in Briff                                            |
| Briff does not check …                      | The repo is in no stream. Add it under Streams                                                   |
| GitHub Actions is not permitted to create … | Step 3 is missing. An organisation can also forbid it in its own Actions settings                |
| Resource not accessible by integration      | The workflow lacks the two `permissions` lines                                                   |
| npm could not do it                         | npm's own reason follows. A private registry needs its token as `env:` on the step               |

`dry-run: true` writes the summary and changes nothing.
