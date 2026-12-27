import "server-only";

import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { withOrg } from "@/lib/db/with-org";
import { renderUrgentEmail, type UrgentItem } from "@/lib/email/alert-email";
import { queueMemberMail, type MemberMailRetry } from "@/lib/email/member-mail";
import { orgRecipients } from "@/lib/email/recipients";
import { getEnv } from "@/lib/env";
import { SECURITY_ALERT_REPOS } from "@/lib/streams";

interface UrgentCandidate {
  itemId: string;
  title: string;
  url: string;
  sourceName: string;
  bucket: UrgentItem["bucket"];
  reason: string;
}

/** Urgent items this org should hear about now: matched, and not only via excluded repos. */
export function urgentForOrg(
  urgent: UrgentCandidate[],
  matches: { itemId: string; repoIds: string[] }[],
  includedRepos: ReadonlyMap<string, string>
): UrgentItem[] {
  const byItem = new Map(matches.map((m) => [m.itemId, m.repoIds]));
  return urgent.flatMap((u) => {
    const repoIds = byItem.get(u.itemId);
    if (!repoIds) return [];
    const visible = repoIds.filter((id) => includedRepos.has(id));
    if (repoIds.length > 0 && visible.length === 0) return [];
    return [
      {
        title: u.title,
        url: u.url,
        bucket: u.bucket,
        reason: u.reason,
        sourceName: u.sourceName,
        affectedRepos: [...new Set(visible.map((id) => includedRepos.get(id) as string))].sort(),
      },
    ];
  });
}

export interface UrgentTriage {
  row: Prisma.ItemTriageCreateManyInput;
  item: UrgentCandidate;
}

/**
 * Stores the urgent items' triage rows and one member-mail job per member they concern, in one
 * transaction. A triaged item is never looked at again, so its mail has to be queued with the row
 * or not at all: a crash before this leaves the items for the next run.
 */
export async function storeUrgent(
  db: PrismaClient,
  orgs: readonly { id: string }[],
  urgent: readonly UrgentTriage[],
  now = new Date()
): Promise<{ triaged: number; mails: number }> {
  const itemIds = urgent.map((u) => u.item.itemId);
  const known = new Set(
    (
      await db.itemTriage.findMany({ where: { itemId: { in: itemIds } }, select: { itemId: true } })
    ).map((t) => t.itemId)
  );
  const fresh = urgent.filter((u) => !known.has(u.item.itemId));
  if (fresh.length === 0) return { triaged: 0, mails: 0 };

  const mails: MemberMailRetry[] = [];
  for (const org of orgs) {
    const scoped = withOrg(db, org.id);
    const [matches, repos] = await Promise.all([
      scoped.itemMatch.findMany({
        where: { itemId: { in: fresh.map((u) => u.item.itemId) } },
        select: { itemId: true, repoIds: true },
      }),
      scoped.repo.findMany({ where: SECURITY_ALERT_REPOS, select: { id: true, name: true } }),
    ]);
    // Every stream set to the weekly bulletin only: stack-wide items stay quiet too.
    if (repos.length === 0 && (await scoped.repo.count({ where: { included: true } })) > 0)
      continue;
    const items = urgentForOrg(
      fresh.map((u) => u.item),
      matches.map((m) => ({
        itemId: m.itemId,
        repoIds: Array.isArray(m.repoIds) ? m.repoIds.map(String) : [],
      })),
      new Map(repos.map((r) => [r.id, r.name]))
    );
    if (items.length === 0) continue;
    for (const recipient of await orgRecipients(db, org.id))
      mails.push({
        orgId: org.id,
        userId: recipient.userId,
        kind: "security",
        mail: renderUrgentEmail(recipient.language, items, getEnv().BETTER_AUTH_URL),
      });
  }
  // createMany without skipDuplicates: a row another run stored meanwhile rolls all of it back.
  await db.$transaction(async (tx) => {
    await tx.itemTriage.createMany({ data: fresh.map((u) => u.row) });
    await queueMemberMail(tx, mails, now);
  });
  return { triaged: fresh.length, mails: mails.length };
}
