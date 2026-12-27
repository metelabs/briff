import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { getDb } from "@/lib/db/client";
import type { MailMessage, MailResult } from "@/lib/email/mailer";
import { resetEnvCache } from "@/lib/env";
import { log } from "@/lib/log";

const mailer = vi.hoisted(() => ({ sent: [] as MailMessage[], next: null as unknown }));
vi.mock("@/lib/email/mailer", () => ({
  smtpConfig: () => ({ host: "smtp.example.com" }),
  sendMail: async (message: MailMessage) => {
    mailer.sent.push(message);
    return (mailer.next as MailResult | null) ?? { status: "sent", messageId: "m" };
  },
}));

const { getAuth } = await import("./auth");
const { reminderDue, verifyReminder } = await import("./verify-reminder");

const DAY = 86_400_000;
// Far from the accounts other test files create.
const signedUp = new Date("2026-03-02T15:00:00Z");
const day = (n: number) => new Date(signedUp.getTime() + n * DAY);

describe("reminderDue", () => {
  const due = (age: number, reminded: number | null) =>
    reminderDue(
      { createdAt: signedUp, verifyRemindedAt: reminded === null ? null : day(reminded) },
      day(age)
    );

  it("reminds once from day 3 on and once on day 6, then never", () => {
    expect([due(2.9, null), due(3, null), due(4, 3), due(5.9, 3)]).toEqual([
      false,
      true,
      false,
      false,
    ]);
    expect([due(6, 3), due(6.5, 6), due(6, null), due(7, null)]).toEqual([
      true,
      false,
      true,
      false,
    ]);
  });
});

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("verify-reminder", () => {
  const id = `verify-${crypto.randomUUID()}`;
  const email = `${id}@example.com`;
  const run = async (n: number) =>
    (await verifyReminder({ db: getDb(), log, heartbeat: async () => {} }, day(n))).counts;
  const user = () => getDb().user.findUniqueOrThrow({ where: { id } });

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url ?? "");
    vi.stubEnv("BETTER_AUTH_SECRET", "synthetic-test-secret-of-at-least-32-characters");
    vi.stubEnv("BETTER_AUTH_URL", "https://example.com");
    vi.stubEnv("NODE_ENV", "test");
    resetEnvCache();
    await getDb().user.create({ data: { id, name: "V", email, createdAt: signedUp } });
  });

  afterAll(async () => {
    await getDb().user.deleteMany({ where: { id } });
    await getDb().$disconnect();
    vi.unstubAllEnvs();
    resetEnvCache();
  });

  it("tries again the next day after a failed send", async () => {
    mailer.next = { status: "failed", error: "connection refused" };
    expect(await run(3.5)).toEqual({ due: 1, sent: 0, failed: 1 });
    mailer.next = null;
    expect((await user()).verifyRemindedAt).toBeNull();
  });

  it("sends one mail however many runs overlap, with a link that verifies the account", async () => {
    mailer.sent.length = 0;
    await Promise.all([run(4), run(4), run(4)]);
    expect(mailer.sent.map((m) => m.to)).toEqual([email]);
    expect(await run(5)).toEqual({ due: 0, sent: 0, failed: 0 });
    expect(await run(6)).toMatchObject({ sent: 1 });
    expect(await run(6.9)).toMatchObject({ sent: 0 });

    const [mail] = mailer.sent;
    expect(mail.text).toContain("stops sending bulletins and security alerts to it on Mon 9 Mar");
    const link = mail.text.match(/https:\/\/\S+verify-email\S+/)?.[0] ?? "";
    const response = await getAuth().handler(new Request(link));
    expect(response.headers.get("location")).toBe("/settings?verified=1");
    expect((await user()).emailVerified).toBe(true);
  });

  it("never writes again to an address its server refused", async () => {
    await getDb().user.update({
      where: { id },
      data: { emailVerified: false, verifyRemindedAt: null },
    });
    mailer.next = { status: "failed", error: "550 no such user", permanent: true };
    expect(await run(3.5)).toEqual({ due: 1, sent: 0, failed: 1 });
    mailer.next = null;
    expect([await run(4.5), await run(6.5)]).toEqual([
      { due: 0, sent: 0, failed: 0 },
      { due: 0, sent: 0, failed: 0 },
    ]);
    await getDb().user.update({ where: { id }, data: { emailVerified: true } });
  });

  it("leaves a verified account alone", async () => {
    await getDb().user.update({ where: { id }, data: { verifyRemindedAt: null } });
    expect(await run(6)).toMatchObject({ due: 0 });
  });
});
