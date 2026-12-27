import { describe, expect, it } from "vitest";

import { githubSignIn, githubSignInError } from "./github-sign-in";

describe("githubSignIn", () => {
  const on = { GITHUB_SIGN_IN: true, GITHUB_APP_CLIENT_ID: "a", GITHUB_APP_CLIENT_SECRET: "b" };

  it("needs the switch and both halves of the client", () => {
    expect(githubSignIn(on)).toEqual({ clientId: "a", clientSecret: "b" });
    expect(githubSignIn({ ...on, GITHUB_SIGN_IN: false })).toBeNull();
    expect(githubSignIn({ ...on, GITHUB_APP_CLIENT_SECRET: undefined })).toBeNull();
  });

  it("words the callback's error, never repeating it", () => {
    expect(githubSignInError(undefined)).toBeNull();
    expect(githubSignInError("account_not_linked")).toMatch(/already exists/);
    for (const code of ["<b>x</b>", "__proto__", "constructor"])
      expect(githubSignInError(code)).toMatch(/did not work/);
  });
});
