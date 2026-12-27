"use client";

import Link from "next/link";
import { useActionState } from "react";

import { Button, buttonVariants } from "@/components/ui/button";

import { confirmDeliveryAction, unsubscribeAction, type MailLinkState } from "./actions";

const COPY = {
  confirm: {
    action: confirmDeliveryAction,
    title: "Confirm your delivery address",
    body: "Briff will send your bulletins and security alerts to this address.",
    button: "Confirm this address",
    done: ["Address confirmed", "Your next bulletin and alerts arrive here."],
    invalid:
      "Links expire after three days, and an address saved later replaces them. Save it again in Settings to get a new one.",
  },
  unsubscribe: {
    action: unsubscribeAction,
    title: "Stop the weekly bulletin?",
    body: "You still get same-day emails for critical and high security advisories.",
    button: "Unsubscribe",
    done: [
      "You are unsubscribed",
      "The weekly bulletin no longer comes by email. Turn it back on in Settings.",
    ],
    invalid: "The link is incomplete or too old. You can turn the bulletin off in Settings.",
  },
} as const;

// A button, not an action on load: mail scanners open links on their own.
export function MailLink({ kind, token }: { kind: keyof typeof COPY; token: string }) {
  const copy = COPY[kind];
  const [state, action, pending] = useActionState<MailLinkState, FormData>(copy.action, "idle");
  const [title, body] =
    state === "done"
      ? copy.done
      : state === "invalid"
        ? ["This link does not work", copy.invalid]
        : [copy.title, copy.body];
  return (
    <>
      <h1 className="type-page rise mb-2 [font-size:clamp(28px,6vw,36px)]">{title}</h1>
      <p className="text-fg-muted rise mb-6 text-[15px] [--i:1]">{body}</p>
      {state === "idle" ? (
        <form action={action}>
          <input type="hidden" name="token" value={token} />
          <Button type="submit" variant="primary" size="lg" className="w-full" disabled={pending}>
            {copy.button}
          </Button>
        </form>
      ) : (
        <Link
          href="/settings"
          className={buttonVariants({ variant: "secondary", size: "lg", className: "w-full" })}
        >
          Open Settings
        </Link>
      )}
    </>
  );
}
