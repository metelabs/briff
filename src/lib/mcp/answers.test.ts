import { describe, expect, it } from "vitest";

import {
  coverageNotes,
  matchRepos,
  openAlertsAnswer,
  reposAnswer,
  type WatchedRepo,
} from "./answers";
import { agentSetup } from "./setup";

const repo = (name: string, over: Partial<WatchedRepo> = {}): WatchedRepo => ({
  name,
  included: true,
  gap: null,
  lastScan: "27 Dec 2026",
  openAlerts: 0,
  reviewed: 0,
  ...over,
});

describe("matchRepos", () => {
  const repos = [repo("acme/shop"), repo("other/shop"), repo("site")];
  const names = (asked: string) => matchRepos(repos, asked).map((r) => r.name);

  it("finds a repo by its full name, folder or git remote", () => {
    expect(names("Acme/Shop")).toEqual(["acme/shop"]);
    expect(names("acme/shop.git")).toEqual(["acme/shop"]);
    expect(names("acme/site")).toEqual(["site"]);
    // The folder name alone fits both.
    expect(names("shop")).toEqual(["acme/shop", "other/shop"]);
  });

  it("never takes another owner's repo for the one asked for", () => {
    expect(names("third/shop")).toEqual([]);
    expect(names("sho")).toEqual([]);
  });
});

describe("answers", () => {
  it("say when no alerts does not mean safe", () => {
    expect(
      coverageNotes([
        repo("a"),
        repo("b", { gap: "1 file could not be read" }),
        repo("c", { included: false }),
      ])
    ).toEqual([
      "Note: b is not fully scanned (1 file could not be read).",
      "Note: c is in no stream, so Briff does not check it.",
    ]);
    expect(reposAnswer([repo("a", { openAlerts: 1 }), repo("c", { included: false })])).toBe(
      "- a: 1 open advisory; last scan 27 Dec 2026\n- c: in no stream, not checked"
    );
  });

  it("name every gap when asked about all repos at once", () => {
    const repos = [
      repo("a", { openAlerts: 2, reviewed: 2 }),
      repo("b", { gap: "never scanned" }),
      repo("c", { included: false }),
    ];
    expect(openAlertsAnswer([], repos, null).split("\n")).toEqual([
      "No open security alerts.",
      "Note: 2 older advisories are still open but marked as reviewed in Briff, so not listed here.",
      "Note: b is not fully scanned (never scanned).",
      "Note: c is in no stream, so Briff does not check it.",
    ]);
    expect(openAlertsAnswer([], repos, [repos[1]])).not.toContain("reviewed");
    expect(openAlertsAnswer([], [], null)).toBe("No repos are connected to Briff yet.");
    expect(reposAnswer(repos)).toContain("- a: 2 open advisories (2 marked as reviewed)");
    const many = Array.from({ length: 30 }, (_, i) => repo(`r${i}`, { included: false }));
    expect(coverageNotes(many)).toHaveLength(21);
  });

  it("set an agent up with the instance's own address", () => {
    const setup = agentSetup("https://briff.example.com/", "brf_x");
    expect(setup.claudeCode).toContain("briff https://briff.example.com/api/mcp --header");
    expect(JSON.parse(setup.json)).toEqual({
      mcpServers: {
        briff: {
          url: "https://briff.example.com/api/mcp",
          headers: { Authorization: "Bearer brf_x" },
        },
      },
    });
  });
});
