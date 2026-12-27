import type { Metadata } from "next";
import { headers } from "next/headers";

import { MinimalHeader } from "@/components/shell/page-container";

import { MailLink } from "../_client";

export const metadata: Metadata = {
  title: "Confirm your delivery address · Briff",
  robots: { index: false },
  referrer: "same-origin",
};

export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  await headers();
  const { t } = await searchParams;
  return (
    <div className="min-h-svh">
      <MinimalHeader />
      <main className="gutter mx-auto w-full max-w-[432px] pt-6 pb-20 md:pt-10">
        <MailLink kind="confirm" token={typeof t === "string" ? t : ""} />
      </main>
    </div>
  );
}
