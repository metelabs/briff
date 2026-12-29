// The few GitHub calls the action makes, with the token its workflow gives it.

export interface PullRequest {
  number: number;
  html_url: string;
  title: string;
  body: string | null;
  merged_at: string | null;
}

export interface Commit {
  sha: string;
  message: string;
  tree: { sha: string };
  parents: { sha: string }[];
}

export interface FileChange {
  path: string;
  text: string;
}

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

const TRIES = 3;
const PER_PAGE = 100;

export class GitHub {
  constructor(
    private readonly api: string,
    private readonly graphql: string,
    private readonly repo: string,
    private readonly token: string,
    private readonly fetcher: typeof fetch = fetch,
    private readonly pause: (ms: number) => Promise<void> = (ms) =>
      new Promise((done) => setTimeout(done, ms))
  ) {}

  private headers(): Record<string, string> {
    return {
      accept: "application/vnd.github+json",
      authorization: `Bearer ${this.token}`,
      "user-agent": "briff-fix",
      "x-github-api-version": "2022-11-28",
    };
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      const res = await this.fetcher(`${this.api}/repos/${this.repo}${path}`, {
        method,
        headers: this.headers(),
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
      if (res.ok) return (res.status === 204 ? undefined : await res.json()) as T;
      // Only reads are repeated: a write may have gone through before the error.
      if (method === "GET" && res.status >= 500 && attempt < TRIES) {
        await this.pause(attempt * 2_000);
        continue;
      }
      const { message } = (await res.json().catch(() => ({}))) as { message?: string };
      throw new GitHubError(
        res.status,
        `GitHub answered ${res.status} to ${method} ${path.split("?")[0]}: ${message ?? "no reason given"}`
      );
    }
  }

  async branchHead(branch: string): Promise<string | null> {
    try {
      const ref = await this.call<{ object: { sha: string } }>("GET", `/git/ref/heads/${branch}`);
      return ref.object.sha;
    } catch (err) {
      if (err instanceof GitHubError && err.status === 404) return null;
      throw err;
    }
  }

  commit(sha: string): Promise<Commit> {
    return this.call("GET", `/git/commits/${sha}`);
  }

  /** The files a commit changed against its parent, with their new blob ids. */
  async changedFiles(commit: Commit): Promise<Map<string, string>> {
    const parent = await this.commit(commit.parents[0].sha);
    const [before, after] = await Promise.all([
      this.blobs(parent.tree.sha),
      this.blobs(commit.tree.sha),
    ]);
    return new Map([...after].filter(([path, sha]) => before.get(path) !== sha));
  }

  private async blobs(tree: string): Promise<Map<string, string>> {
    const all = await this.call<{ tree: { path: string; type: string; sha: string }[] }>(
      "GET",
      `/git/trees/${tree}?recursive=1`
    );
    return new Map(all.tree.flatMap((t) => (t.type === "blob" ? [[t.path, t.sha]] : [])));
  }

  /** All of them: an update declined long ago is still declined. */
  async pulls(state: "open" | "closed", branch: string, base: string): Promise<PullRequest[]> {
    const found: PullRequest[] = [];
    for (let page = 1; ; page++) {
      const query = new URLSearchParams({
        state,
        base,
        head: `${this.repo.split("/")[0]}:${branch}`,
        per_page: String(PER_PAGE),
        page: String(page),
      });
      const pulls = await this.call<PullRequest[]>("GET", `/pulls?${query}`);
      found.push(...pulls);
      if (pulls.length < PER_PAGE) return found;
    }
  }

  /** A commit on `parent` with the files changed. Without an author, GitHub signs it as the token's owner. */
  async createCommit(
    parent: string,
    files: readonly FileChange[],
    message: string
  ): Promise<string> {
    const base = await this.commit(parent);
    const tree = await this.call<{ sha: string }>("POST", "/git/trees", {
      base_tree: base.tree.sha,
      tree: files.map((f) => ({ path: f.path, mode: "100644", type: "blob", content: f.text })),
    });
    const commit = await this.call<{ sha: string }>("POST", "/git/commits", {
      message,
      tree: tree.sha,
      parents: [parent],
    });
    return commit.sha;
  }

  /**
   * Moves the branch from `from` to `to` (null: it does not exist), or fails when it is somewhere
   * else by now: a commit pushed in the meantime is never overwritten. REST has no such check.
   */
  async moveBranch(branch: string, from: string | null, to: string | null): Promise<void> {
    const { node_id: repositoryId } = await this.call<{ node_id: string }>("GET", "");
    const none = "0".repeat(40);
    const update = {
      name: `refs/heads/${branch}`,
      beforeOid: from ?? none,
      afterOid: to ?? none,
      force: true,
    };
    const res = await this.fetcher(this.graphql, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        query:
          "mutation($input: UpdateRefsInput!) { updateRefs(input: $input) { clientMutationId } }",
        variables: { input: { repositoryId, refUpdates: [update] } },
      }),
      signal: AbortSignal.timeout(30_000),
    });
    const answer = (await res.json().catch(() => ({}))) as {
      message?: string;
      errors?: { message: string }[];
    };
    const problem = answer.errors?.[0]?.message ?? (res.ok ? null : answer.message);
    if (!res.ok || problem)
      throw new GitHubError(
        res.status,
        `GitHub did not move the branch ${branch}: ${problem ?? "no reason given"}`
      );
  }

  openPull(title: string, body: string, head: string, base: string): Promise<PullRequest> {
    return this.call("POST", "/pulls", { title, body, head, base });
  }

  updatePull(
    number: number,
    change: { body?: string; state?: "closed"; title?: string }
  ): Promise<PullRequest> {
    return this.call("PATCH", `/pulls/${number}`, change);
  }

  async comment(number: number, body: string): Promise<void> {
    await this.call("POST", `/issues/${number}/comments`, { body });
  }
}
