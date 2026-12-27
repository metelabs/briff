"use server";

import { getDb } from "@/lib/db/client";
import { getEnv } from "@/lib/env";
import { confirmDeliveryEmail, unsubscribeBulletin } from "@/lib/mail-links";

export type MailLinkState = "idle" | "done" | "invalid";

export async function confirmDeliveryAction(
  _prev: MailLinkState,
  form: FormData
): Promise<MailLinkState> {
  const token = String(form.get("token") ?? "");
  const ok = await confirmDeliveryEmail(getDb(), getEnv().BETTER_AUTH_SECRET, token);
  return ok ? "done" : "invalid";
}

export async function unsubscribeAction(
  _prev: MailLinkState,
  form: FormData
): Promise<MailLinkState> {
  const token = String(form.get("token") ?? "");
  const ok = await unsubscribeBulletin(getDb(), getEnv().BETTER_AUTH_SECRET, token);
  return ok ? "done" : "invalid";
}
