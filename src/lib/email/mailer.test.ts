import { describe, expect, it } from "vitest";

import { addressRefused } from "./mailer";

const smtpError = (command: string, responseCode?: number) =>
  Object.assign(new Error("refused"), { command, responseCode });

describe("addressRefused", () => {
  it("is true only for a permanent refusal of the recipient", () => {
    expect(addressRefused(smtpError("RCPT TO", 550))).toBe(true);
    expect(addressRefused(smtpError("RCPT TO", 451))).toBe(false);
    expect(addressRefused(smtpError("MAIL FROM", 550))).toBe(false);
    expect(addressRefused(smtpError("AUTH PLAIN", 535))).toBe(false);
    expect(addressRefused(smtpError("CONN"))).toBe(false);
    expect(addressRefused("550")).toBe(false);
  });
});
