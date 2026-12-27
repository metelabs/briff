import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";
import { parse } from "yaml";

// npm publishes whatever this workflow hands it, so what may start it and what runs next to the npm
// identity are pinned here.

interface Step {
  uses?: string;
  run?: string;
}
interface Job {
  if?: string;
  needs?: string;
  environment?: string;
  permissions?: Record<string, string>;
  steps: Step[];
}

const workflow = parse(
  readFileSync(join(__dirname, "../../.github/workflows/publish-scan.yml"), "utf8")
) as {
  on: Record<string, unknown>;
  permissions: Record<string, string>;
  jobs: Record<string, Job>;
};
const { pack, publish } = workflow.jobs;
const runs = (job: Job) => job.steps.flatMap((s) => (s.run ? [s.run] : []));

describe("briff-scan publish workflow", () => {
  it("starts by hand only, from main", () => {
    expect(Object.keys(workflow.on)).toEqual(["workflow_dispatch"]);
    expect(pack.if).toBe("github.ref == 'refs/heads/main'");
    expect(publish.needs).toBe("pack");
    expect(publish.environment).toBe("npm");
  });

  it("gives the npm identity only to a job that runs no dependency code", () => {
    expect(workflow.permissions).toEqual({ contents: "read" });
    expect(pack.permissions).toBeUndefined();
    expect(publish.permissions).toEqual({ "id-token": "write" });
    expect(publish.steps.some((s) => s.uses?.startsWith("actions/checkout"))).toBe(false);
    expect(runs(publish)).toEqual([
      "npm --version",
      "npm publish --ignore-scripts --access public ./briff-scan-*.tgz",
    ]);
  });

  it("tests, builds and packs into a directory it made", () => {
    const steps = runs(pack);
    const order = ["npm ci", "vitest run packages/scan", "npm run build", "npm pack"].map((c) =>
      steps.findIndex((s) => s.includes(c))
    );
    expect(order).toEqual([0, 1, 2, 3]);
    expect(steps[3]).toMatch(/^mkdir -p "\$RUNNER_TEMP\/out" && npm pack/);
  });

  it("pins every action to a commit", () => {
    for (const step of [...pack.steps, ...publish.steps]) {
      if (step.uses) expect(step.uses).toMatch(/@[0-9a-f]{40}$/);
    }
  });
});
