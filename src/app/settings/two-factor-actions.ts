"use server";

import { APIError } from "better-auth/api";
import { redirect } from "next/navigation";
import { encode } from "uqr";

import { getAuth } from "@/lib/auth/auth";
import { authHeaders } from "@/lib/auth/request-headers";
import { requireOrgContext } from "@/lib/auth/session";
import { endingOldSessions } from "@/lib/auth/two-factor";
import { getDb } from "@/lib/db/client";
import { log } from "@/lib/log";

export interface TwoFactorSetup {
  /** Rows of the QR code, "1" for a dark module. */
  qr: string[];
  secret: string;
  codes: string[];
}

export interface TwoFactorState {
  error: string | null;
  setup?: TwoFactorSetup;
  codes?: string[];
}

function errorOf(err: unknown): string {
  if (err instanceof APIError) {
    if (err.status === "TOO_MANY_REQUESTS") return "Too many attempts. Try again in one hour.";
    if (err.body?.code === "INVALID_PASSWORD") return "The password is wrong.";
    if (err.body?.code === "INVALID_CODE") return "That code is not right. Try the next one.";
  }
  return "Something went wrong. Try again in a minute.";
}

const passwordOf = (form: FormData) => String(form.get("password") ?? "").slice(0, 128);

/** Starts the setup: nothing protects the account before `confirmTwoFactorAction` saw a code. */
export async function startTwoFactorAction(
  _prev: TwoFactorState,
  form: FormData
): Promise<TwoFactorState> {
  const ctx = await requireOrgContext();
  try {
    const res = await getAuth().api.enableTwoFactor({
      body: { password: passwordOf(form), method: "totp" },
      headers: await authHeaders(),
    });
    if (res.method !== "totp") throw new Error("two-factor: unexpected method");
    const qr = encode(res.totpURI, { ecc: "M", border: 4 }).data;
    return {
      error: null,
      setup: {
        qr: qr.map((row) => row.map((dark) => (dark ? "1" : "0")).join("")),
        secret: new URL(res.totpURI).searchParams.get("secret") ?? "",
        codes: res.backupCodes,
      },
    };
  } catch (err) {
    log.warn({ err, userId: ctx.userId }, "auth: two-factor setup failed");
    return { error: errorOf(err) };
  }
}

export async function confirmTwoFactorAction(
  _prev: TwoFactorState,
  form: FormData
): Promise<TwoFactorState> {
  const ctx = await requireOrgContext();
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { error: "Enter the 6 digits from your app." };
  try {
    const headers = await authHeaders();
    await endingOldSessions(getDb(), ctx.userId, () =>
      getAuth().api.verifyTOTP({ body: { code }, headers })
    );
  } catch (err) {
    log.warn({ err, userId: ctx.userId }, "auth: two-factor confirmation failed");
    return { error: errorOf(err) };
  }
  log.info({ userId: ctx.userId }, "auth: two-factor on");
  // The session was replaced: navigate, as after a password change (actions.ts).
  redirect("/settings?two-factor=on#account");
}

export async function disableTwoFactorAction(
  _prev: TwoFactorState,
  form: FormData
): Promise<TwoFactorState> {
  const ctx = await requireOrgContext();
  try {
    await getAuth().api.disableTwoFactor({
      body: { password: passwordOf(form) },
      headers: await authHeaders(),
    });
  } catch (err) {
    log.warn({ err, userId: ctx.userId }, "auth: two-factor off failed");
    return { error: errorOf(err) };
  }
  log.info({ userId: ctx.userId }, "auth: two-factor off");
  redirect("/settings?two-factor=off#account");
}

/** New recovery codes; the old ones stop working. */
export async function newRecoveryCodesAction(
  _prev: TwoFactorState,
  form: FormData
): Promise<TwoFactorState> {
  const ctx = await requireOrgContext();
  try {
    const { backupCodes } = await getAuth().api.generateBackupCodes({
      body: { password: passwordOf(form) },
      headers: await authHeaders(),
    });
    log.info({ userId: ctx.userId }, "auth: new recovery codes");
    return { error: null, codes: backupCodes };
  } catch (err) {
    log.warn({ err, userId: ctx.userId }, "auth: new recovery codes failed");
    return { error: errorOf(err) };
  }
}
