import { describe, expect, it } from "vitest";

import { type Http, userControlsInstallation } from "./api";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function http(routes: Record<string, () => Response>): Http {
  return async (url) => {
    const path = new URL(url).pathname;
    const route = routes[path];
    if (!route) throw new Error(`unexpected request ${path}`);
    return route();
  };
}

const args = (type: "User" | "Organization") => ({
  userToken: "user",
  appJwt: "jwt",
  installation: { id: 7, account: { id: 42, login: "acme", type } },
});
const token = () => json({ token: "t", expires_at: "2026-12-27T00:00:00Z" });
const repos = (total: number) => () =>
  json({ total_count: total, repositories: total ? [{ id: 1 }] : [] });
const org = (seen: () => Response, all: number) =>
  http({
    "/user/installations/7/repositories": seen,
    "/app/installations/7/access_tokens": token,
    "/installation/repositories": repos(all),
  });

describe("userControlsInstallation", () => {
  it("accepts a personal account only for itself, not for a collaborator", async () => {
    const as = (id: number) => http({ "/user": () => json({ id }) });
    expect(await userControlsInstallation(as(42), args("User"))).toBe(true);
    expect(await userControlsInstallation(as(43), args("User"))).toBe(false);
  });

  it("accepts an organisation member who sees every repo, not one who sees some", async () => {
    expect(await userControlsInstallation(org(repos(12), 12), args("Organization"))).toBe(true);
    expect(await userControlsInstallation(org(repos(1), 12), args("Organization"))).toBe(false);
  });

  it("refuses a user without access, an empty installation and a deleted account", async () => {
    const none = org(() => json({}, 404), 12);
    expect(await userControlsInstallation(none, args("Organization"))).toBe(false);
    expect(await userControlsInstallation(org(repos(0), 0), args("Organization"))).toBe(false);
    expect(
      await userControlsInstallation(http({}), {
        ...args("User"),
        installation: { id: 7, account: null },
      })
    ).toBe(false);
  });

  it("passes on GitHub errors that say nothing about access", async () => {
    await expect(
      userControlsInstallation(
        org(() => json({}, 500), 1),
        args("Organization")
      )
    ).rejects.toThrow("HTTP 500");
  });
});
