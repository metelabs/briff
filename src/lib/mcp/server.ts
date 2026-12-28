import "server-only";

import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import type { PrismaClient } from "@/generated/prisma/client";

import {
  fixStepsAnswer,
  matchRepos,
  openAlertsAnswer,
  reposAnswer,
  unknownRepo,
  type WatchedRepo,
} from "./answers";
import { loadWatch } from "./load";

const repoArg = z
  .string()
  .max(300)
  .optional()
  .describe("The repo you work in: owner/repo from the git remote, or its folder name.");

const pageArg = z
  .number()
  .int()
  .min(1)
  .optional()
  .describe("Which page of a long list; an answer names the next one.");

const text = (value: string) => ({ content: [{ type: "text" as const, text: value }] });

/** The tools a coding agent gets for one org. They read; nothing here may write or send. */
export function briffMcpServer(db: PrismaClient, orgId: string): McpServer {
  const server = new McpServer(
    { name: "briff", version: "1.0.0" },
    {
      instructions:
        "Briff watches the dependencies of the user's repos for known vulnerabilities. Start with open_alerts for the repo you work in, then fix_steps for one package at a time.",
    }
  );
  const annotations = { readOnlyHint: true, openWorldHint: false };

  /** The repos asked for (null = all), or the answer when there is no such repo. */
  const pick = (repos: WatchedRepo[], asked: string | undefined) => {
    if (!asked?.trim()) return { asked: null };
    const found = matchRepos(repos, asked);
    return found.length > 0 ? { asked: found } : { missing: unknownRepo(asked, repos) };
  };

  server.registerTool(
    "open_alerts",
    {
      title: "Open security alerts",
      description:
        "Lists the packages with known vulnerabilities in the user's repos. Those used in real attacks come first, then the most severe.",
      inputSchema: z.object({ repo: repoArg, page: pageArg }),
      annotations,
    },
    async ({ repo, page }) => {
      const watch = await loadWatch(db, orgId, new Date());
      const { asked, missing } = pick(watch.repos, repo);
      if (missing) return text(missing);
      const names = asked && new Set(asked.map((r) => r.name));
      const groups = watch.groups((row) => !row.reviewed && (!names || names.has(row.repoName)));
      return text(openAlertsAnswer(groups, watch.repos, asked ?? null, page));
    }
  );

  server.registerTool(
    "fix_steps",
    {
      title: "Steps to fix one package",
      description:
        "Says how to fix a package with open alerts: installed and target version per repo, the command, and the rules to follow.",
      inputSchema: z.object({
        package: z.string().min(1).max(300).describe("The package name from open_alerts."),
        repo: repoArg,
      }),
      annotations,
    },
    async ({ package: pkg, repo }) => {
      const watch = await loadWatch(db, orgId, new Date());
      const { asked, missing } = pick(watch.repos, repo);
      if (missing) return text(missing);
      const names = asked && new Set(asked.map((r) => r.name));
      const wanted = pkg.trim().toLowerCase();
      const groups = watch.groups(
        (row) => row.packageName.toLowerCase() === wanted && (!names || names.has(row.repoName))
      );
      return text(fixStepsAnswer(groups, pkg));
    }
  );

  server.registerTool(
    "repos",
    {
      title: "Watched repos",
      description:
        "Lists the user's repos with their number of open advisories and when Briff last scanned them.",
      inputSchema: z.object({ page: pageArg }),
      annotations,
    },
    async ({ page }) => text(reposAnswer((await loadWatch(db, orgId, new Date())).repos, page))
  );
  return server;
}
