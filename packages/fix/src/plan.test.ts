import { describe, expect, it } from "vitest";

import { npmEnv, npmError } from "./npm";
import { parsePlan } from "./plan";

const answer = (fix: Record<string, unknown>) => ({
  version: 1,
  repo: "acme/shop",
  watched: true,
  fixes: [{ package: "left", installed: "1.0.0", target: "1.0.1", advisories: [], ...fix }],
  manual: [],
  otherPackages: 0,
});

describe("parsePlan", () => {
  it("reads a plan", () => {
    expect(parsePlan(answer({ package: "@acme/left" })).fixes[0].package).toBe("@acme/left");
  });

  it.each([
    [{ package: "--registry=https://evil.example" }],
    [{ package: "left@https://evil.example/x.tgz" }],
    [{ package: "../left" }],
    [{ target: "latest" }],
    [{ target: "1.0.1 --foreground-scripts" }],
    [{ advisories: [{ id: "GHSA-1](https://evil.example)", severity: "HIGH" }] }],
  ])("refuses %o, which would reach npm or the pull request", (bad) => {
    expect(() => parsePlan(answer(bad))).toThrow();
  });

  it("asks for an update when the format is newer", () => {
    expect(() => parsePlan({ ...answer({}), version: 2 })).toThrow("Update briff-fix");
  });
});

describe("npm", () => {
  it("does not get the action's tokens", () => {
    expect(
      npmEnv({
        PATH: "/bin",
        NODE_AUTH_TOKEN: "registry",
        "INPUT_BRIFF-TOKEN": "x",
        "INPUT_GITHUB-TOKEN": "x",
        GITHUB_TOKEN: "x",
        ACTIONS_RUNTIME_TOKEN: "x",
      })
    ).toEqual({ PATH: "/bin", NODE_AUTH_TOKEN: "registry" });
  });

  it("reports npm's reason without the runner's log path", () => {
    expect(
      npmError(
        "npm warn old\nnpm error code ERESOLVE\nnpm error could not resolve\nnpm error A complete log of this run can be found in: /home/x.log\n"
      )
    ).toBe("code ERESOLVE could not resolve");
    expect(npmError("")).toBe("npm failed");
  });
});
