// The few GitHub REST calls the action makes, with the token its workflow gives it.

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

export class GitHub {
  constructor(
    private readonly api: string,
    private readonly repo: string,
    private readonly token: string,
    private readonly fetcher: typeof fetch = fetch,
    private readonly pause: (ms: number) => Promise<void> = (ms) =>
      new Promise((done) => setTimeout(done, ms))
  ) {}

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    for (let attempt = 1; ; attempt++) {
      const res = await this.fetcher(`${this.api}/repos/${this.repo}${path}`, {
        method,
        headers: {
          accept: "application/vnd.github+json",
          authorization: `Bearer ${this.token}`,
          "user-agent": "briff-fix",
          "x-github-api-version": "2022-11-28",
        },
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

  /** The blob ids of some files in a commit's tree. */
  async blobs(tree: string, paths: readonly string[]): Promise<Map<string, string>> {
    const all = await this.call<{ tree: { path: string; sha: string }[] }>(
      "GET",
      `/git/trees/${tree}?recursive=1`
    );
    return new Map(all.tree.flatMap((t) => (paths.includes(t.path) ? [[t.path, t.sha]] : [])));
  }

  pulls(state: "open" | "closed", branch: string, base: string): Promise<PullRequest[]> {
    const query = new URLSearchParams({
      state,
      base,
      head: `${this.repo.split("/")[0]}:${branch}`,
      sort: "updated",
      direction: "desc",
      per_page: "30",
    });
    return this.call("GET", `/pulls?${query}`);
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

  async setBranch(branch: string, sha: string, exists: boolean): Promise<void> {
    if (exists) await this.call("PATCH", `/git/refs/heads/${branch}`, { sha, force: true });
    else await this.call("POST", "/git/refs", { ref: `refs/heads/${branch}`, sha });
  }

  async deleteBranch(branch: string): Promise<void> {
    await this.call("DELETE", `/git/refs/heads/${branch}`);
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
