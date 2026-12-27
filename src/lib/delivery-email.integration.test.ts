import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import type { MailMessage } from "@/lib/email/mailer";
import { orgRecipients } from "@/lib/email/recipients";
import { resetEnvCache } from "@/lib/env";

// Runs only when TEST_DATABASE_URL points at a migrated, disposable database.
const url = process.env.TEST_DATABASE_URL;

const mail = vi.hoisted(() => ({ sent: [] as MailMessage[] }));
vi.mock("@/lib/email/mailer", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/email/mailer")>()),
  sendMail: async (message: MailMessage) => {
    mail.sent.push(message);
    return { status: "sent", messageId: "m" };
  },
}));
const testDb = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/db/client", () => ({ getDb: () => testDb.client }));

const { saveDeliveryEmail } = await import("./delivery-email");
const { confirmDeliveryEmail } = await import("./mail-links");
const { unsubscribeUrls } = await import("./email/unsubscribe");
const { POST } = await import("@/app/api/unsubscribe/route");

describe.skipIf(!url)("delivery address and unsubscribe against Postgres", () => {
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url ?? "" }) });
  testDb.client = db;
  const saved = { ...process.env };
  const secret = "x".repeat(32);
  const base = "https://app.example.com";
  const id = `delivery-${Date.now().toString(36)}`;
  const account = `${id}@example.com`;
  let orgId = "";

  const recipient = async () => (await orgRecipients(db, orgId))[0];
  const linkToken = () =>
    decodeURIComponent(
      /\/mail\/confirm\?t=([^\s"&]+)/.exec(mail.sent.at(-1)?.text ?? "")?.[1] ?? ""
    );

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url,
      BETTER_AUTH_SECRET: secret,
      BETTER_AUTH_URL: base,
      NODE_ENV: "test",
    });
    resetEnvCache();
    await db.user.create({ data: { id, name: "Ada", email: account, emailVerified: true } });
    orgId = (await db.org.create({ data: { name: id } })).id;
    await withOrg(db, orgId).orgMember.create({ data: { orgId, userId: id } });
  });

  beforeEach(() => {
    mail.sent.length = 0;
  });

  afterAll(async () => {
    await db.org.deleteMany({ where: { id: orgId } });
    await db.user.deleteMany({ where: { id } });
    await db.$disconnect();
    process.env = saved;
    resetEnvCache();
  });

  it("sends mail to a new address only after its link was confirmed", async () => {
    expect(await saveDeliveryEmail(db, id, "ops@example.com")).toMatchObject({ status: "sent" });
    expect(mail.sent.map((m) => m.to)).toEqual(["ops@example.com"]);
    expect((await recipient()).to).toBe(account);
    const token = linkToken();

    // Another address saved meanwhile: the old link no longer counts.
    await saveDeliveryEmail(db, id, "team@example.com");
    expect(await confirmDeliveryEmail(db, secret, token)).toBe(false);
    expect((await recipient()).to).toBe(account);

    // Back to the first address: only the newest link confirms it.
    await saveDeliveryEmail(db, id, "ops@example.com");
    expect(await confirmDeliveryEmail(db, secret, token)).toBe(false);
    await saveDeliveryEmail(db, id, "team@example.com");

    expect(await confirmDeliveryEmail(db, secret, linkToken())).toBe(true);
    expect((await recipient()).to).toBe("team@example.com");
    expect(await saveDeliveryEmail(db, id, "team@example.com")).toMatchObject({
      status: "unchanged",
    });
    expect(mail.sent).toHaveLength(4);
  });

  it("goes back to the account email without a confirmation", async () => {
    expect(await saveDeliveryEmail(db, id, account.toUpperCase())).toEqual({
      status: "account",
      saved: "",
    });
    expect((await recipient()).to).toBe(account);
    expect(mail.sent).toHaveLength(0);
  });

  it("stops sending confirmations after five in an hour", async () => {
    let stored = "";
    let limited = 0;
    for (let i = 0; i < 6; i++) {
      const res = await saveDeliveryEmail(db, id, `a${i}@example.com`);
      if (res.status === "limited") {
        // A refused save reports the address that is still stored, for the form's default.
        limited++;
        expect(res.saved).toBe(stored);
      } else stored = res.saved;
    }
    expect(limited).toBeGreaterThan(0);
    await saveDeliveryEmail(db, id, "");
  });

  it("turns the weekly bulletin off with one click and keeps the member's alerts", async () => {
    const { oneClick } = unsubscribeUrls(
      { BETTER_AUTH_URL: base, BETTER_AUTH_SECRET: secret },
      { userId: id, orgId }
    );
    expect((await recipient()).bulletinEmail).toBe(true);
    expect((await POST(new Request(`${oneClick}x`, { method: "POST" }))).status).toBe(400);
    expect((await recipient()).bulletinEmail).toBe(true);
    expect((await POST(new Request(oneClick, { method: "POST" }))).status).toBe(200);
    expect(await recipient()).toMatchObject({ to: account, bulletinEmail: false });
  });
});
