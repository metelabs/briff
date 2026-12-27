import { describe, expect, it } from "vitest";

import { clientIp, requestWithClientIp, withClientIp } from "./client-ip";

const h = (values: Record<string, string>) => new Headers(values);

describe("clientIp", () => {
  it("reads the visitor behind Cloudflare, over IPv4 and IPv6 edges", () => {
    for (const edge of ["172.70.12.9", "162.158.1.1", "2606:4700::6810:1"]) {
      expect(clientIp(h({ "x-real-ip": edge, "cf-connecting-ip": "198.51.100.7" }))).toBe(
        "198.51.100.7"
      );
    }
  });

  it("ignores the Cloudflare header from any other peer", () => {
    expect(clientIp(h({ "x-real-ip": "203.0.113.5", "cf-connecting-ip": "198.51.100.7" }))).toBe(
      "203.0.113.5"
    );
    expect(clientIp(h({ "cf-connecting-ip": "198.51.100.7" }))).toBeNull();
  });

  it("falls back to the peer when the Cloudflare header is missing or not an address", () => {
    expect(clientIp(h({ "x-real-ip": "172.70.12.9" }))).toBe("172.70.12.9");
    expect(clientIp(h({ "x-real-ip": "172.70.12.9", "cf-connecting-ip": "x" }))).toBe(
      "172.70.12.9"
    );
    expect(clientIp(h({ "x-real-ip": "not-an-ip" }))).toBeNull();
  });

  it("hands Better Auth one resolved address and keeps the other headers", () => {
    const result = withClientIp(
      h({ "x-real-ip": "172.70.12.9", "cf-connecting-ip": "198.51.100.7", cookie: "a=b" })
    );
    expect(result.get("x-real-ip")).toBe("198.51.100.7");
    expect(result.get("cf-connecting-ip")).toBeNull();
    expect(result.get("cookie")).toBe("a=b");
  });
});

describe("requestWithClientIp", () => {
  // What Next.js passes to a route handler: a Proxy with methods bound to the real request.
  const asNext = (request: Request) =>
    new Proxy(request, {
      get(target, key) {
        const value: unknown = Reflect.get(target, key, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });

  it("copies method, URL and body of the request Next.js passes in", async () => {
    const request = asNext(
      new Request("https://app.example.com/api/auth/sign-in/email?a=1", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: "a=b", "x-real-ip": "192.0.2.1" },
        body: JSON.stringify({ email: "ada@example.com" }),
      })
    );
    const copy = requestWithClientIp(request);
    expect(copy.method).toBe("POST");
    expect(copy.url).toBe("https://app.example.com/api/auth/sign-in/email?a=1");
    expect(copy.headers.get("cookie")).toBe("a=b");
    expect(copy.headers.get("x-real-ip")).toBe("192.0.2.1");
    expect(await copy.json()).toEqual({ email: "ada@example.com" });
  });

  it("copies a GET without a body", () => {
    const copy = requestWithClientIp(asNext(new Request("https://app.example.com/api/auth/ok")));
    expect(copy.method).toBe("GET");
    expect(copy.body).toBeNull();
  });
});
