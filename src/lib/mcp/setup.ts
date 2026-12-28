/** What to paste into a coding agent; `token` is the fresh secret or a placeholder. */
export function agentSetup(apiUrl: string, token: string) {
  const url = `${apiUrl.replace(/\/$/, "")}/api/mcp`;
  const headers = { Authorization: `Bearer ${token}` };
  return {
    claudeCode: `claude mcp add --transport http --scope user briff ${url} --header "Authorization: Bearer ${token}"`,
    json: JSON.stringify({ mcpServers: { briff: { url, headers } } }, null, 2),
  };
}
