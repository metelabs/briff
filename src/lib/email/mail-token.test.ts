import { describe, expect, it } from "vitest";

import { signMailToken, verifyMailToken } from "./mail-token";

const SECRET = "s".repeat(32);
const now = new Date("2026-12-27T12:00:00Z");
const later = (days: number) => new Date(now.getTime() + days * 86_400_000);

describe("mail tokens", () => {
  const confirm = { userId: "u1", email: "ops@example.com" };

  it("round-trips the claims until the link expires", () => {
    const token = signMailToken(SECRET, "confirm-delivery", confirm, now);
    expect(verifyMailToken(SECRET, "confirm-delivery", token, later(2))).toMatchObject(confirm);
    expect(verifyMailToken(SECRET, "confirm-delivery", token, later(4))).toBeNull();
  });

  it("refuses another purpose, another secret and a changed payload", () => {
    const token = signMailToken(SECRET, "confirm-delivery", confirm, now);
    expect(verifyMailToken(SECRET, "unsubscribe", token, now)).toBeNull();
    expect(verifyMailToken("t".repeat(32), "confirm-delivery", token, now)).toBeNull();
    const forged = Buffer.from(
      JSON.stringify({ ...confirm, email: "victim@example.com", exp: 9_999_999_999 })
    ).toString("base64url");
    expect(
      verifyMailToken(SECRET, "confirm-delivery", `${forged}.${token.split(".")[1]}`, now)
    ).toBeNull();
    for (const bad of ["", "a", "a.b", "a.b.c"])
      expect(verifyMailToken(SECRET, "confirm-delivery", bad, now)).toBeNull();
  });
});
