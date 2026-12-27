import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { config, contentSecurityPolicy, proxy } from "./proxy";

// `/` serves the landing page to anonymous requests and the dashboard to a session.

const REWRITE = "x-middleware-rewrite";

function get(path: string, cookie?: string): NextRequest {
  return new NextRequest(new URL(path, "https://app.briff.dev"), {
    headers: cookie ? { cookie } : {},
  });
}

describe("proxy: /", () => {
  it("rewrites an anonymous request to the landing page, keeping the URL", () => {
    const res = proxy(get("/"));
    expect(res.headers.get(REWRITE)).toBe("https://app.briff.dev/landing");
    expect(res.headers.get("location")).toBeNull();
  });

  it("ignores cookies that are not the session (theme, stream)", () => {
    const res = proxy(get("/", "briff-theme=dark; briff-stream=abc"));
    expect(res.headers.get(REWRITE)).toBe("https://app.briff.dev/landing");
  });

  it("lets a session through to the dashboard", () => {
    for (const cookie of [
      "better-auth.session_token=abc.def",
      "__Secure-better-auth.session_token=abc.def",
    ]) {
      const res = proxy(get("/", cookie));
      expect(res.headers.get(REWRITE), cookie).toBeNull();
      expect(res.headers.get("x-middleware-next"), cookie).toBe("1");
    }
  });

  it("keeps the query string on the rewrite", () => {
    const res = proxy(get("/?utm_source=x"));
    expect(res.headers.get(REWRITE)).toBe("https://app.briff.dev/landing?utm_source=x");
  });

  it("leaves other paths alone", () => {
    const res = proxy(get("/bulletins"));
    expect(res.headers.get(REWRITE)).toBeNull();
  });
});

describe("proxy: script policy", () => {
  const policyOf = (path: string) => proxy(get(path)).headers.get("content-security-policy") ?? "";

  it("sends a new nonce with every page, to the browser and to the renderer", () => {
    const res = proxy(get("/bulletins"));
    const policy = res.headers.get("content-security-policy") ?? "";
    expect(policy).toMatch(/^script-src 'nonce-[A-Za-z0-9+/=]{20,}' 'strict-dynamic';/);
    expect(res.headers.get("x-middleware-request-content-security-policy")).toBe(policy);
    expect(policyOf("/bulletins")).not.toBe(policyOf("/bulletins"));
    expect(policyOf("/")).toContain("'strict-dynamic'");
  });

  it("allows no inline script and no eval outside development", () => {
    const policy = contentSecurityPolicy("n", false);
    expect(policy).not.toContain("unsafe");
    expect(policy).toContain("object-src 'none'; base-uri 'none'");
  });

  it("covers pages and leaves uploads, webhooks and files alone", () => {
    const matches = (path: string) => new RegExp(`^${config.matcher}$`).test(path);
    for (const page of ["/", "/alerts", "/b/abc", "/docs/trust/privacy", "/invite/a_b-c"])
      expect(matches(page), page).toBe(true);
    for (const other of ["/api/scan", "/_next/static/x.js", "/brand/logo.svg", "/robots.txt"])
      expect(matches(other), other).toBe(false);
  });
});
