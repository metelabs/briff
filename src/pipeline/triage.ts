import { withOrg } from "@/lib/db/with-org";
import { getEnv } from "@/lib/env";
import type { UrgentItem } from "@/lib/email/alert-email";
import { smtpConfig } from "@/lib/email/mailer";
import { getLlm, jsonMany, TokenMeter, type JsonRequest, type LlmClient } from "@/llm/client";
import { loadPrompt } from "@/llm/prompts";
import type { JobContext, JobResult } from "@/worker/types";

import type { Bucket } from "./buckets";

import {
  interpretTriage,
  TRIAGE_JSON_SCHEMA,
  triageOutputSchema,
  type TriageDecision,
} from "./triage-schema";
import { RULE_MODEL, RULE_VERSION } from "./triage-rule";
import { storeUrgent, type UrgentTriage } from "./triage-urgent";
import { ruleMinorReason } from "./versions";

// triage-items (plan §7.5): only items that the deterministic matcher tied to an
// org reach the LLM, each item is classified once, and only recent items are
// considered (older ones can never enter a bulletin, so classifying them is waste).

export const TRIAGE_BATCH_SIZE = 20;
export const TRIAGE_MAX_PER_RUN = 400;
const SCAN_LIMIT = 3000;
export const TRIAGE_MAX_AGE_DAYS = 14;
const TEXT_CHARS = 1500;

export interface TriageCandidate {
  id: string;
  title: string;
  url: string;
  rawText: string;
  publishedAt: Date | null;
  sourceName: string;
  matchedVia: string;
}

export function triageInput(batch: TriageCandidate[], today: Date): string {
  return JSON.stringify({
    today: today.toISOString().slice(0, 10),
    items: batch.map((item, i) => ({
      ref: i + 1,
      title: item.title,
      source: item.sourceName,
      url: item.url,
      published: item.publishedAt?.toISOString().slice(0, 10) ?? null,
      matched_via: item.matchedVia,
      text: item.rawText.slice(0, TEXT_CHARS),
    })),
  });
}

/**
 * One request per source, at most TRIAGE_BATCH_SIZE items each: a feed's text can then only
 * influence how its own items are classified, never another publisher's.
 */
export function triageBatches<T extends { sourceId: string }>(candidates: readonly T[]): T[][] {
  const bySource = new Map<string, T[]>();
  for (const c of candidates) {
    const list = bySource.get(c.sourceId);
    if (list) list.push(c);
    else bySource.set(c.sourceId, [c]);
  }
  return [...bySource.values()].flatMap((items) =>
    Array.from({ length: Math.ceil(items.length / TRIAGE_BATCH_SIZE) }, (_, i) =>
      items.slice(i * TRIAGE_BATCH_SIZE, (i + 1) * TRIAGE_BATCH_SIZE)
    )
  );
}

type TriageOutput = ReturnType<typeof triageOutputSchema.parse>;

export function triageRequest(
  model: string,
  batch: TriageCandidate[],
  today: Date
): JsonRequest<TriageOutput> {
  return {
    task: "triage",
    model,
    system: loadPrompt("triage").text,
    user: triageInput(batch, today),
    schema: TRIAGE_JSON_SCHEMA,
    parse: (v) => triageOutputSchema.parse(v),
    maxTokens: 8000,
    effort: "low",
  };
}

export async function classifyBatch(
  llm: LlmClient,
  model: string,
  batch: TriageCandidate[],
  today: Date
): Promise<{
  decisions: TriageDecision[];
  usage: { inputTokens: number; outputTokens: number };
  model: string;
}> {
  const res = await llm.json(triageRequest(model, batch, today));
  const refs = batch.map((_, i) => i + 1);
  return { decisions: interpretTriage(refs, res.data), usage: res.usage, model: res.model };
}

export { RULE_MODEL, RULE_VERSION };

/**
 * Pre-release and commit-sha tag titles are minor by rule: they never become
 * bulletin items and cost no LLM call. Each ruled item carries its reason.
 */
export function splitRuleMinor<T extends { title: string }>(
  candidates: T[]
): { ruled: { item: T; reason: string }[]; rest: T[] } {
  const ruled: { item: T; reason: string }[] = [];
  const rest: T[] = [];
  for (const c of candidates) {
    const reason = ruleMinorReason(c.title);
    if (reason) ruled.push({ item: c, reason });
    else rest.push(c);
  }
  return { ruled, rest };
}

/**
 * Only security interrupts the week. Model launches and pricing (mostly AI
 * Gateway posts in practice) wait for the weekly bulletin.
 */
export function isUrgentBucket(bucket: Bucket): bucket is UrgentItem["bucket"] {
  return bucket === "security";
}

/**
 * When the collect-sources run still going began, if any. It matches its new items org by org, and an
 * item triaged halfway would never reach the orgs matched after that; its own triage follows it.
 * Read after the items: a run that added one of them is then either listed here or done matching.
 */
async function collectingSince(db: JobContext["db"]): Promise<Date | null> {
  const run = await db.run.findFirst({
    where: { jobType: "collect-sources", status: "running", job: { is: { status: "running" } } },
    orderBy: { startedAt: "asc" },
    select: { startedAt: true },
  });
  return run?.startedAt ?? null;
}

export function triageItems(ctx: JobContext): Promise<JobResult> {
  return triage(ctx);
}

/** Only the items matched to one org, without the Message Batch's wait (its first edition). */
export function triageItemsOf(ctx: JobContext, orgId: string): Promise<JobResult> {
  return triage(ctx, orgId);
}

async function triage({ db, log, heartbeat }: JobContext, orgId?: string): Promise<JobResult> {
  const env = getEnv();
  const counts = {
    candidates: 0,
    waitingExcluded: 0,
    batches: 0,
    batchErrors: 0,
    triaged: 0,
    deadlines: 0,
    urgent: 0,
    urgentEmails: 0,
    llmUnavailable: 0,
    ruleMinor: 0,
  };
  const meter = new TokenMeter();
  const now = new Date();
  const since = new Date(now.getTime() - TRIAGE_MAX_AGE_DAYS * 86_400_000);

  const found = await db.item.findMany({
    where: {
      triage: null,
      matches: { some: orgId ? { orgId } : {} },
      OR: [{ publishedAt: { gte: since } }, { publishedAt: null, createdAt: { gte: since } }],
    },
    select: {
      id: true,
      title: true,
      url: true,
      rawText: true,
      publishedAt: true,
      createdAt: true,
      sourceId: true,
      source: { select: { name: true } },
      // System read across orgs: which repos pulled the item in, to skip excluded-only items.
      matches: { select: { reason: true, score: true, repoIds: true }, orderBy: { score: "desc" } },
    },
    orderBy: [{ publishedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: SCAN_LIMIT,
  });
  const collecting = await collectingSince(db);
  const rows = collecting ? found.filter((r) => r.createdAt < collecting) : found;
  const orgs = await db.org.findMany({ select: { id: true } });
  const included = new Set<string>();
  for (const org of orgs) {
    const repos = await withOrg(db, org.id).repo.findMany({
      where: { included: true },
      select: { id: true },
    });
    for (const r of repos) included.add(r.id);
  }
  // Items reached only through excluded repos wait; including a repo later makes them eligible.
  const eligible = rows
    .filter((r) =>
      r.matches.some((m) => {
        const ids = Array.isArray(m.repoIds) ? m.repoIds.map(String) : [];
        return ids.length === 0 || ids.some((id) => included.has(id));
      })
    )
    .slice(0, TRIAGE_MAX_PER_RUN);
  counts.candidates = eligible.length;
  counts.waitingExcluded = rows.length - eligible.length;
  if (eligible.length === 0) return { counts };

  const { ruled, rest: toClassify } = splitRuleMinor(eligible);
  if (ruled.length > 0) {
    const created = await db.itemTriage.createMany({
      data: ruled.map(({ item, reason }) => ({
        itemId: item.id,
        bucket: "minor" as const,
        reason,
        model: RULE_MODEL,
        promptVersion: RULE_VERSION,
      })),
      skipDuplicates: true,
    });
    counts.ruleMinor = created.count;
    counts.triaged += created.count;
  }
  if (toClassify.length === 0) {
    log.info(counts, "triage: done");
    return { counts };
  }

  const llm = getLlm();
  if (!llm.ok) {
    counts.llmUnavailable = 1;
    log.warn(
      { reason: llm.reason, pending: toClassify.length },
      "triage: LLM unavailable, skipping"
    );
    return { counts };
  }

  const candidates = toClassify.map((r) => ({
    id: r.id,
    sourceId: r.sourceId,
    title: r.title,
    url: r.url,
    rawText: r.rawText,
    publishedAt: r.publishedAt,
    sourceName: r.source.name,
    matchedVia: r.matches[0]?.reason ?? "",
  }));
  const prompt = loadPrompt("triage");
  // Stored together with their mail below: a triaged item never comes back to this job.
  const urgent: UrgentTriage[] = [];

  // One Message Batch, or one call each without batching.
  const batches = triageBatches(candidates);
  const useBatch = llm.batch && !orgId;
  counts.batches = batches.length;
  const { entries, batch: billedAsBatch } = await jsonMany(
    llm.client,
    batches.map((b) => triageRequest(env.BRIFF_MODEL_TRIAGE, b, now)),
    { batch: useBatch, onPoll: heartbeat }
  );

  for (const [index, entry] of entries.entries()) {
    const batch = batches[index];
    if (!entry.ok) {
      counts.batchErrors++;
      log.warn({ err: entry.error, size: batch.length }, "triage: batch failed");
      continue;
    }
    const result = {
      decisions: interpretTriage(
        batch.map((_, i) => i + 1),
        entry.response.data
      ),
      model: entry.response.model,
    };
    meter.add("triage", result.model, entry.response.usage, {
      batch: useBatch ? billedAsBatch : undefined,
    });

    for (const decision of result.decisions) {
      const item = batch[decision.ref - 1];
      const row = {
        itemId: item.id,
        bucket: decision.bucket,
        reason: decision.reason,
        packages: decision.packages,
        dueAt: decision.dueAt,
        dueWhat: decision.dueWhat,
        model: result.model,
        promptVersion: prompt.version,
      };
      if (isUrgentBucket(decision.bucket)) {
        urgent.push({
          row,
          item: {
            itemId: item.id,
            title: item.title,
            url: item.url,
            sourceName: item.sourceName,
            bucket: decision.bucket,
            reason: decision.reason,
          },
        });
        continue;
      }
      const created = await db.itemTriage.createMany({ data: [row], skipDuplicates: true });
      if (created.count === 0) continue;
      counts.triaged++;

      if (decision.bucket === "deadline" && decision.dueAt && decision.dueWhat) {
        await db.item.update({ where: { id: item.id }, data: { effectiveDate: decision.dueAt } });
        for (const org of orgs) {
          const scoped = withOrg(db, org.id);
          const match = await scoped.itemMatch.findFirst({
            where: { itemId: item.id },
            select: { repoIds: true },
          });
          if (!match) continue;
          const exists = await scoped.deadline.count({ where: { itemId: item.id } });
          if (exists > 0) continue;
          await scoped.deadline.create({
            data: {
              orgId: org.id,
              itemId: item.id,
              what: decision.dueWhat,
              dueAt: decision.dueAt,
              affectedRepos: match.repoIds ?? [],
              confirmed: false,
            },
          });
          counts.deadlines++;
        }
      }
    }
  }

  if (counts.batches > 0 && counts.batchErrors === counts.batches) {
    throw new Error(`all ${counts.batches} triage batches failed`);
  }

  counts.urgent = urgent.length;
  if (urgent.length > 0) {
    const mailOn = env.BRIFF_URGENT_EMAIL && smtpConfig() !== null;
    if (!mailOn) log.info({ urgent: urgent.length }, "triage: urgent email off");
    const stored = await storeUrgent(db, mailOn ? orgs : [], urgent);
    counts.triaged += stored.triaged;
    counts.urgentEmails = stored.mails;
  }

  log.info(counts, "triage: done");
  return { counts, tokens: meter.toJSON() };
}
