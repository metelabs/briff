import "server-only";

import { ApiError } from "@paddle/paddle-node-sdk";

import type { PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { SUPPORT_EMAIL } from "@/lib/legal";
import { log } from "@/lib/log";
import { memberRole } from "@/lib/members";

import type { BillingApi, BillingTransaction } from "./api";
import { getBillingApi } from "./api";
import { priceFor, type BillingInterval, type PaddleEnv, type PaidPlanId } from "./catalog";
import { ADMIN_PLAN_NOTICE, billingOffer, planSourceOf } from "./offer";
import { checkoutCustomData } from "./org-link";
import { methodLabel, type PaymentMethodState } from "./payment-method";
import {
  isLive,
  isOpen,
  prorationMode,
  snapshotOf,
  stateTime,
  type PaddleSubscriptionLike,
  type PlanTerms,
} from "./state";
import { applySubscription, queueNotices } from "./sync";

// Plan management behind Settings -> Billing (Server Actions in src/app/settings/billing).
// Every function re-reads the actor's role from the database, and acts only on the org's own
// subscription, found through withOrg: no subscription or customer id ever comes from the
// browser. A transaction id (invoice download) is checked against the org's subscriptions.

export const VERIFY_FIRST =
  "Verify your email address first: receipts and payment notices go there. Resend the link under Settings.";
const NOT_OWNER = "Only an owner can manage billing.";
const NO_SUBSCRIPTION = "This organisation has no active subscription.";
const NOT_CONFIGURED = "Billing is not configured on this instance.";
export const HISTORY_LIMIT = 12;

export type ManageResult<T extends object = object> =
  ({ ok: true } & T) | { ok: false; message: string };

export interface Actor {
  orgId: string;
  userId: string;
  email: string;
}

export interface PlanChangePreview {
  from: PlanTerms;
  to: PlanTerms;
  /** "now": the prorated difference is charged today; "next-bill": settled on the next bill. */
  billing: "now" | "next-bill";
  dueNow: string | null;
  credit: string | null;
  recurring: string | null;
  nextBilledAt: string | null;
  /** "Visa •••• 4242": what Paddle charges; null when unknown. */
  method: string | null;
}

/**
 * The subscription the billing page manages: the newest one that has not ended. A paused one
 * counts (it can resume on its own), so the page never offers a second checkout next to it.
 */
export async function liveSubscription(db: PrismaClient, orgId: string) {
  const rows = await withOrg(db, orgId).subscription.findMany({ orderBy: { stateAt: "desc" } });
  return rows.find((r) => isLive(r.status)) ?? rows.find((r) => isOpen(r.status)) ?? null;
}

type Live = NonNullable<Awaited<ReturnType<typeof liveSubscription>>>;

async function ownersSubscription(
  db: PrismaClient,
  actor: Actor
): Promise<{ ok: true; sub: Live } | { ok: false; message: string }> {
  if ((await memberRole(db, actor.orgId, actor.userId)) !== "owner") {
    return { ok: false, message: NOT_OWNER };
  }
  const sub = await liveSubscription(db, actor.orgId);
  return sub ? { ok: true, sub } : { ok: false, message: NO_SUBSCRIPTION };
}

// Paddle's error codes that need words a customer can act on; others keep Paddle's detail.
const PADDLE_ERRORS: Record<string, string> = {
  subscription_new_items_not_valid:
    "Paddle cannot switch your subscription to that plan this way. Nothing changed and nothing was charged.",
  subscription_locked_pending_changes:
    "Paddle is still applying the last change to this subscription. Try again in a minute.",
  subscription_locked_processing:
    "Paddle is still processing a payment for this subscription. Try again in a minute.",
  forbidden: "The Paddle API key of this instance is missing a permission for this.",
};

function paddleMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    const known = PADDLE_ERRORS[err.code];
    if (known) return known;
    if (err.detail) return `Paddle: ${err.detail}`;
  }
  return fallback;
}

/** Mirrors the state Paddle returned from a write right away; the webhook confirms it later. */
async function mirror(
  db: PrismaClient,
  orgId: string,
  env: PaddleEnv,
  remote: PaddleSubscriptionLike | null
): Promise<void> {
  if (!remote) return;
  const readAt = new Date();
  const snap = snapshotOf(remote, env);
  await withOrg(db, orgId).$transaction(async (tx) => {
    const result = await applySubscription(tx, orgId, snap, stateTime(snap, readAt), readAt);
    await queueNotices(
      tx,
      orgId,
      `action:${snap.paddleSubscriptionId}:${readAt.toISOString()}`,
      result.notices
    );
  });
}

function target(env: PaddleEnv, sub: Live, to: PlanTerms) {
  if (sub.status === "paused") {
    return {
      ok: false as const,
      message: "The subscription is paused. Resume it in the payment portal, or cancel it.",
    };
  }
  const price = priceFor(env, to.plan, to.interval);
  if (!price) return { ok: false as const, message: NOT_CONFIGURED };
  if (price.priceId === sub.paddlePriceId) {
    return { ok: false as const, message: "That is the current plan." };
  }
  const from: PlanTerms = {
    plan: sub.plan === "team" ? "team" : "pro",
    interval: sub.interval === "year" ? "year" : "month",
  };
  return { ok: true as const, priceId: price.priceId, from, mode: prorationMode(from, to) };
}

export async function previewPlanChange(
  db: PrismaClient,
  api: BillingApi,
  env: PaddleEnv,
  actor: Actor,
  to: PlanTerms
): Promise<ManageResult<{ preview: PlanChangePreview }>> {
  const owned = await ownersSubscription(db, actor);
  if (!owned.ok) return owned;
  const t = target(env, owned.sub, to);
  if (!t.ok) return t;
  try {
    const [p, method] = await Promise.all([
      api.previewPriceChange(owned.sub.paddleSubscriptionId, t.priceId, t.mode),
      paymentMethodState(db, api, actor.orgId),
    ]);
    return {
      ok: true,
      preview: {
        from: t.from,
        to,
        billing: t.mode === "prorated_immediately" ? "now" : "next-bill",
        dueNow: p.dueNow,
        credit: p.credit,
        recurring: p.recurring,
        nextBilledAt: p.nextBilledAt?.toISOString() ?? null,
        method: method.kind === "known" ? methodLabel(method.method) : null,
      },
    };
  } catch (err) {
    log.warn({ err, orgId: actor.orgId }, "billing: preview failed");
    return {
      ok: false,
      message: paddleMessage(err, "Paddle could not preview this change. Try again."),
    };
  }
}

export async function changePlan(
  db: PrismaClient,
  api: BillingApi,
  env: PaddleEnv,
  actor: Actor,
  to: PlanTerms
): Promise<ManageResult> {
  const owned = await ownersSubscription(db, actor);
  if (!owned.ok) return owned;
  const t = target(env, owned.sub, to);
  if (!t.ok) return t;
  try {
    const remote = await api.changePrice(owned.sub.paddleSubscriptionId, t.priceId, t.mode);
    await mirror(db, actor.orgId, env, remote);
    log.info({ orgId: actor.orgId, userId: actor.userId, to }, "billing: plan changed");
    return { ok: true };
  } catch (err) {
    log.warn({ err, orgId: actor.orgId }, "billing: plan change failed");
    return {
      ok: false,
      message: paddleMessage(err, "Paddle did not accept the change; your plan stays as it was."),
    };
  }
}

export async function cancelSubscription(
  db: PrismaClient,
  api: BillingApi,
  env: PaddleEnv,
  actor: Actor
): Promise<ManageResult> {
  const owned = await ownersSubscription(db, actor);
  if (!owned.ok) return owned;
  try {
    // A paused subscription has no running period to wait for.
    const id = owned.sub.paddleSubscriptionId;
    const remote =
      owned.sub.status === "paused" ? await api.cancelNow(id) : await api.cancelAtPeriodEnd(id);
    await mirror(db, actor.orgId, env, remote);
    log.info({ orgId: actor.orgId, userId: actor.userId }, "billing: cancel scheduled");
    return { ok: true };
  } catch (err) {
    log.warn({ err, orgId: actor.orgId }, "billing: cancel failed");
    return {
      ok: false,
      message: paddleMessage(err, "Paddle did not accept the cancellation. Try again."),
    };
  }
}

export async function resumeSubscription(
  db: PrismaClient,
  api: BillingApi,
  env: PaddleEnv,
  actor: Actor
): Promise<ManageResult> {
  const owned = await ownersSubscription(db, actor);
  if (!owned.ok) return owned;
  try {
    await mirror(
      db,
      actor.orgId,
      env,
      await api.removeScheduledChange(owned.sub.paddleSubscriptionId)
    );
    log.info({ orgId: actor.orgId, userId: actor.userId }, "billing: cancel removed");
    return { ok: true };
  } catch (err) {
    log.warn({ err, orgId: actor.orgId }, "billing: resume failed");
    return {
      ok: false,
      message: paddleMessage(err, "Paddle did not resume the subscription. Try again."),
    };
  }
}

/** Paddle keeps the address of the checkout, also after the payer changed theirs in Briff. */
function payerOnly(payer: string): string {
  return `Payment details belong to ${payer}, who pays for this plan. Ask them to change the payment method here. If that is an old address of yours, write to ${SUPPORT_EMAIL} and we move the subscription to your new one.`;
}

/**
 * A portal session for the org's Paddle customer, only for the person who pays: a Paddle
 * customer is one email and may pay for other orgs too, whose invoices and cards a co-owner of
 * this org must not see.
 */
export async function portalUrl(
  db: PrismaClient,
  api: BillingApi,
  actor: Actor
): Promise<ManageResult<{ url: string }>> {
  if ((await memberRole(db, actor.orgId, actor.userId)) !== "owner") {
    return { ok: false, message: NOT_OWNER };
  }
  const subs = await withOrg(db, actor.orgId).subscription.findMany({
    orderBy: { stateAt: "desc" },
    select: { paddleSubscriptionId: true, paddleCustomerId: true, status: true },
  });
  const current = subs.find((s) => isOpen(s.status)) ?? subs[0];
  if (!current)
    return { ok: false, message: "There is nothing to manage yet: choose a plan first." };
  try {
    const payer = await api.customerEmail(current.paddleCustomerId);
    if (payer && payer.toLowerCase() !== actor.email.toLowerCase()) {
      return {
        ok: false,
        message: payerOnly(payer),
      };
    }
    const ids = subs
      .filter((s) => s.paddleCustomerId === current.paddleCustomerId)
      .map((s) => s.paddleSubscriptionId);
    return { ok: true, url: await api.portalUrl(current.paddleCustomerId, ids) };
  } catch (err) {
    log.warn({ err, orgId: actor.orgId }, "billing: portal session failed");
    return {
      ok: false,
      message: paddleMessage(err, "Paddle could not open the portal. Try again."),
    };
  }
}

/** The org's subscriptions grouped by Paddle customer, for history and invoice checks. */
async function orgSubscriptions(db: PrismaClient, orgId: string) {
  return withOrg(db, orgId).subscription.findMany({
    orderBy: { stateAt: "desc" },
    select: { paddleSubscriptionId: true, paddleCustomerId: true },
  });
}

/** The last transactions of the org's own subscriptions (never other orgs of the same payer). */
export async function billingHistory(
  db: PrismaClient,
  api: BillingApi,
  orgId: string
): Promise<BillingTransaction[]> {
  const subs = await orgSubscriptions(db, orgId);
  const byCustomer = new Map<string, string[]>();
  for (const s of subs) {
    byCustomer.set(s.paddleCustomerId, [
      ...(byCustomer.get(s.paddleCustomerId) ?? []),
      s.paddleSubscriptionId,
    ]);
  }
  const lists = await Promise.all(
    [...byCustomer].map(([customer, ids]) => api.listTransactions(customer, ids, HISTORY_LIMIT))
  );
  return lists
    .flat()
    .sort((a, b) => b.date.getTime() - a.date.getTime())
    .slice(0, HISTORY_LIMIT);
}

export async function invoiceUrl(
  db: PrismaClient,
  api: BillingApi,
  actor: Actor,
  transactionId: string
): Promise<ManageResult<{ url: string }>> {
  if ((await memberRole(db, actor.orgId, actor.userId)) !== "owner") {
    return { ok: false, message: NOT_OWNER };
  }
  try {
    const owner = await api.transactionOwner(transactionId);
    const subs = await orgSubscriptions(db, actor.orgId);
    const own = subs.some(
      (s) =>
        s.paddleSubscriptionId === owner.subscriptionId && s.paddleCustomerId === owner.customerId
    );
    if (!own) return { ok: false, message: "That invoice does not belong to this organisation." };
    return { ok: true, url: await api.invoiceUrl(transactionId) };
  } catch (err) {
    log.warn({ err, orgId: actor.orgId }, "billing: invoice failed");
    return { ok: false, message: paddleMessage(err, "Paddle could not find that invoice.") };
  }
}

export interface CheckoutSession {
  priceId: string;
  customer: { id: string } | { email: string };
  customData: { orgId: string; orgSig: string };
}

/**
 * Whoever buys pays: the org's last Paddle customer only when it has this owner's address. It may
 * be a former payer, or an address the owner no longer has, and the portal opens for that one only.
 */
async function buyer(
  api: Pick<BillingApi, "customerEmail"> | null,
  customerId: string | null,
  email: string
): Promise<CheckoutSession["customer"]> {
  if (!api || !customerId) return { email };
  try {
    const known = await api.customerEmail(customerId);
    return known.toLowerCase() === email.toLowerCase() ? { id: customerId } : { email };
  } catch (err) {
    log.warn({ err, customerId }, "billing: customer lookup before checkout failed");
    return { email };
  }
}

/**
 * What Paddle.js opens a checkout with, for owners only and only for a plan the org may buy
 * (`billingOffer`): never the plan it already has, never next to a live subscription, and
 * never over a plan the instance admin set. The org's signed id goes into `custom_data`.
 */
export async function checkoutSession(
  db: PrismaClient,
  env: PaddleEnv,
  actor: Actor,
  to: PlanTerms,
  secret: string,
  api: Pick<BillingApi, "customerEmail"> | null
): Promise<ManageResult<{ session: CheckoutSession }>> {
  if ((await memberRole(db, actor.orgId, actor.userId)) !== "owner") {
    return { ok: false, message: NOT_OWNER };
  }
  const [org, live, user] = await Promise.all([
    db.org.findUniqueOrThrow({
      where: { id: actor.orgId },
      select: { plan: true, planSource: true, paddleCustomerId: true },
    }),
    liveSubscription(db, actor.orgId),
    db.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { emailVerified: true } }),
  ]);
  // Receipts, failed payments and the portal all go to this address: a typo would lock them out.
  if (!user.emailVerified) return { ok: false, message: VERIFY_FIRST };
  const offer = billingOffer({
    plan: org.plan,
    planSource: planSourceOf(org.planSource),
    subscribed: live !== null,
  });
  if (offer.kind === "subscribed") {
    return {
      ok: false,
      message: "This organisation already has a subscription. Change its plan under Billing.",
    };
  }
  if (offer.kind === "admin") return { ok: false, message: ADMIN_PLAN_NOTICE };
  if (!offer.plans.includes(to.plan)) {
    return { ok: false, message: "This organisation already has that plan." };
  }
  const price = priceFor(env, to.plan, to.interval);
  if (!price) return { ok: false, message: NOT_CONFIGURED };
  return {
    ok: true,
    session: {
      priceId: price.priceId,
      customer: await buyer(api, org.paddleCustomerId, actor.email),
      customData: checkoutCustomData(secret, actor.orgId),
    },
  };
}

/** The checkout terms an owner may pick, or null when the URL asks for something else. */
export function checkoutTerms(
  plan: unknown,
  interval: unknown,
  offered: readonly PaidPlanId[]
): { plan: PaidPlanId; interval: BillingInterval } | null {
  const p = offered.find((o) => o === plan);
  const i = interval === "month" || interval === "year" ? interval : null;
  return p && i ? { plan: p, interval: i } : null;
}

/**
 * The method that pays for the org's subscriptions (never another org's of the same payer).
 * Without `payment_method.read` on the API key, or when Paddle does not answer, it is
 * "unavailable" and the page points at the portal instead of failing.
 */
export async function paymentMethodState(
  db: PrismaClient,
  api: BillingApi,
  orgId: string
): Promise<PaymentMethodState> {
  const subs = await orgSubscriptions(db, orgId);
  const current = subs[0];
  if (!current) return { kind: "none" };
  const ids = subs
    .filter((s) => s.paddleCustomerId === current.paddleCustomerId)
    .map((s) => s.paddleSubscriptionId);
  try {
    const method = await api.paymentMethod(current.paddleCustomerId, ids);
    return method ? { kind: "known", method } : { kind: "none" };
  } catch (err) {
    const forbidden = err instanceof ApiError && err.code === "forbidden";
    if (!forbidden) log.warn({ err, orgId }, "billing: payment method lookup failed");
    return { kind: "unavailable" };
  }
}

/**
 * Where "Update" sends the payer: the subscription's update_payment_method link, else the
 * portal. Same payer rule as the portal: the link opens the Paddle customer's own portal.
 */
export async function paymentMethodUrl(
  db: PrismaClient,
  api: BillingApi,
  actor: Actor
): Promise<ManageResult<{ url: string }>> {
  if ((await memberRole(db, actor.orgId, actor.userId)) !== "owner") {
    return { ok: false, message: NOT_OWNER };
  }
  const subs = await withOrg(db, actor.orgId).subscription.findMany({
    orderBy: { stateAt: "desc" },
    select: { paddleSubscriptionId: true, paddleCustomerId: true, status: true },
  });
  const current = subs.find((s) => isOpen(s.status));
  if (!current) return { ok: false, message: NO_SUBSCRIPTION };
  try {
    const payer = await api.customerEmail(current.paddleCustomerId);
    if (payer && payer.toLowerCase() !== actor.email.toLowerCase()) {
      return {
        ok: false,
        message: payerOnly(payer),
      };
    }
    const direct = await api.paymentMethodUpdateUrl(current.paddleSubscriptionId);
    if (direct) return { ok: true, url: direct };
    const ids = subs
      .filter((s) => s.paddleCustomerId === current.paddleCustomerId)
      .map((s) => s.paddleSubscriptionId);
    return { ok: true, url: await api.portalUrl(current.paddleCustomerId, ids) };
  } catch (err) {
    log.warn({ err, orgId: actor.orgId }, "billing: payment method link failed");
    return {
      ok: false,
      message: paddleMessage(err, "Paddle could not open the payment method page. Try again."),
    };
  }
}

/**
 * Before an org is deleted: every subscription that is not canceled (paused ones too, which can
 * resume on their own) is canceled at once, so nobody is billed
 * for an org that no longer exists. Returns a refusal message when that is not possible.
 */
export async function endSubscriptions(db: PrismaClient, orgId: string): Promise<string | null> {
  const live = await withOrg(db, orgId).subscription.findMany({
    where: { status: { not: "canceled" } },
    select: { paddleSubscriptionId: true },
  });
  if (live.length === 0) return null;
  const api = getBillingApi();
  if (!api) {
    return "This organisation has a paid subscription and billing is not configured here to cancel it. Cancel it first, then delete the organisation.";
  }
  try {
    for (const s of live) await api.cancelNow(s.paddleSubscriptionId);
    return null;
  } catch (err) {
    log.error({ err, orgId }, "billing: cancel before delete failed");
    return "Paddle did not cancel the subscription, so the organisation was not deleted. Try again, or cancel it under Billing first.";
  }
}
