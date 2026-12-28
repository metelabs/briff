# Coding agents (MCP)

Claude Code, Cursor and other agents that speak the Model Context Protocol can read your open alerts
while they work in a repo, so "fix what Briff found here" needs no copying.

## Connect one

1. Settings → **Coding agents** → **Connect an agent**. Name the token after where it runs.
2. Copy the command for Claude Code and run it once in a terminal:

   ```bash
   claude mcp add --transport http --scope user briff https://app.briff.dev/api/mcp --header "Authorization: Bearer <token>"
   ```

   On a self-hosted Briff the address is your own; the dialog shows it. For Cursor and others, add the shown JSON to the MCP settings (Cursor: `~/.cursor/mcp.json`).

3. In a repo, ask: "Which security alerts does Briff have here? Fix the first one."

`claude mcp list` should show `briff` as connected. `HTTP 401` means the token was revoked, was created
as a scan token, or belongs to someone who is no longer a member.

## What the agent can ask

| Tool          | Answer                                                                                               |
| ------------- | ---------------------------------------------------------------------------------------------------- |
| `open_alerts` | One line per package with open advisories, for one repo or all                                       |
| `fix_steps`   | Installed and target version per repo, the command and the rules to follow (same as **Copy prompt**) |
| `repos`       | Your repos, their open advisories and the last scan                                                  |

An answer says when a repo is not fully scanned or is in no stream, and when open advisories were marked
as reviewed, because "no alerts" means little then. After a fix, the alert closes with the next scan of the repo (see
[Alerts](alerts.md#fixed-advisories)).

## What it cannot do

- **It only reads.** No tool changes a repo, a stream, an alert or a setting, and the token cannot upload
  a scan. A scan token, in turn, cannot read alerts.
- **It returns no text written by others.** Advisory summaries and release notes stay out, since an agent
  could take a sentence in them for an instruction. The answers hold package names, versions, repo names,
  advisory ids and Briff's own steps.
- **It stops with its creator.** The token works while the member who made it belongs to the organisation.
  Anyone in the organisation can revoke it in Settings.

The agent sends what it reads to its own model provider, like the code it works on. Review its changes as
you would any other.
