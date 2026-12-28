"use client";

import Link from "next/link";
import { useActionState } from "react";

import { GitHubMark } from "@/components/icons/github";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useResultToast } from "@/components/ui/toast";

import {
  type AuthFormState,
  githubSignInAction,
  signInAction,
  signUpAction,
  verifyCodeAction,
} from "./actions";
import { type AuthMode, signupFooter } from "./signup-state";

const INITIAL: AuthFormState = { error: null };

/** An invite link's sign-in / sign-up: the address is the invite's and cannot change. */
export interface AuthInvite {
  token: string;
  email: string;
  orgName: string;
  inviterName: string | null;
}

interface AuthFormProps {
  mode: AuthMode;
  allowSignup: boolean;
  /** Set by the route (/signup, an invite for a new address), never toggled in place. */
  signup: boolean;
  invite?: AuthInvite;
  /** GITHUB_SIGN_IN is on. Not offered for an invite (its address decides) or the first account. */
  github?: boolean;
  /** Why the last GitHub sign-in did not work. */
  notice?: string | null;
}

export function AuthForm({ mode, allowSignup, signup, invite, github, notice }: AuthFormProps) {
  const signingUp = mode === "bootstrap" || signup;
  const [signInState, signIn, signInPending] = useActionState(signInAction, INITIAL);
  const [signUpState, signUp, signUpPending] = useActionState(signUpAction, INITIAL);

  const state = signingUp ? signUpState : signInState;
  const footer = invite ? null : signupFooter(mode, allowSignup);
  const pending = signingUp ? signUpPending : signInPending;
  useResultToast(state, { ok: false, message: state.error });
  if (!signingUp && signInState.needsCode) return <CodeForm invite={invite} />;
  const title = invite
    ? `Join ${invite.orgName} on Briff`
    : mode === "bootstrap"
      ? "Set up Briff"
      : signingUp
        ? "Create your account"
        : "Sign in to Briff";
  const lead = invite
    ? `${invite.inviterName ? `${invite.inviterName} invited` : "You were invited as"} ${invite.email}. ${
        signingUp
          ? "Create an account with this address to accept."
          : "You already have an account: sign in to accept."
      }`
    : mode === "bootstrap"
      ? "Create the first account. It owns this instance."
      : "A weekly bulletin built from your own stack: what to fix, what to know, and nothing else.";

  return (
    <>
      <h1 className="type-page rise mb-2 [font-size:clamp(28px,6vw,36px)]">{title}</h1>
      <p className="text-fg-muted rise mb-6 text-[15px] [--i:1]">{lead}</p>
      {notice && (
        <p
          role="alert"
          className="bg-upgrade-soft text-upgrade rounded-inset mb-4 px-3 py-2 text-[13.5px]"
        >
          {notice}
        </p>
      )}
      {github && !invite && mode !== "bootstrap" && (
        <form action={githubSignInAction} className="rise [--i:2]">
          <Button type="submit" variant="secondary" size="lg" className="w-full">
            <GitHubMark className="size-4" />
            Continue with GitHub
          </Button>
          <p className="text-fg-muted my-4 flex items-center gap-3 text-[12.5px]">
            <span aria-hidden className="bg-line h-px flex-1" />
            or with your email
            <span aria-hidden className="bg-line h-px flex-1" />
          </p>
        </form>
      )}
      <form action={signingUp ? signUp : signIn} className="rise flex flex-col gap-4 [--i:2]">
        {invite && <input type="hidden" name="invite" value={invite.token} />}
        {signingUp && (
          <div className="grid gap-1.5">
            <Label htmlFor="name">Name</Label>
            <Input id="name" name="name" autoComplete="name" required />
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="you@studio.dev"
            required
            {...(invite
              ? {
                  defaultValue: invite.email,
                  readOnly: true,
                  className: "bg-surface-2 text-fg-muted focus:shadow-none",
                }
              : {})}
          />
        </div>
        <div className="grid gap-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <Label htmlFor="password">Password</Label>
            {!signingUp && (
              <Link
                href="/forgot-password"
                className="text-brand rounded-[4px] text-[12.5px] font-medium underline-offset-4 hover:underline"
              >
                Forgot password?
              </Link>
            )}
          </div>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete={signingUp ? "new-password" : "current-password"}
            minLength={signingUp ? 12 : undefined}
            required
          />
          {signingUp && <p className="text-fg-muted text-[12.5px]">At least 12 characters.</p>}
        </div>
        <Button type="submit" variant="primary" size="lg" disabled={pending} className="w-full">
          {invite
            ? signingUp
              ? "Create account and join"
              : "Sign in and join"
            : signingUp
              ? "Create account"
              : "Sign in"}
        </Button>
        {signingUp && mode !== "bootstrap" && (
          <p className="text-fg-muted text-center text-[12.5px]">
            By creating an account you agree to the{" "}
            <Link
              href="/terms"
              className="text-brand font-medium underline-offset-4 hover:underline"
            >
              Terms
            </Link>{" "}
            and{" "}
            <Link
              href="/privacy"
              className="text-brand font-medium underline-offset-4 hover:underline"
            >
              Privacy Policy
            </Link>
            .
          </p>
        )}
      </form>
      {footer === "toggle" && (
        <p className="text-fg-muted mt-[18px] text-center text-[12.5px]">
          {signingUp ? "Already have an account? " : "New here? "}
          <Link
            href={signingUp ? "/login" : "/signup"}
            className="text-brand rounded-[4px] font-medium underline-offset-4 hover:underline"
          >
            {signingUp ? "Sign in" : "Create an account"}
          </Link>
        </p>
      )}
      {footer === "closed" && (
        <p className="text-fg-muted mt-[18px] text-center text-[12.5px]">
          Sign-ups are closed on this instance. To get an account, ask the operator who runs it.
        </p>
      )}
    </>
  );
}

/** After the password, for an account with two-factor sign-in. */
function CodeForm({ invite }: { invite?: AuthInvite }) {
  const [state, action, pending] = useActionState(verifyCodeAction, INITIAL);
  useResultToast(state, { ok: false, message: state.error });
  const expired = state.error !== null && !state.needsCode;
  return (
    <>
      <h1 className="type-page rise mb-2 [font-size:clamp(28px,6vw,36px)]">Enter your code</h1>
      <p className="text-fg-muted rise mb-6 text-[15px] [--i:1]">
        Open your authenticator app and type the 6 digits it shows for Briff. A recovery code works
        too.
      </p>
      {expired ? (
        <Button
          variant="primary"
          size="lg"
          className="w-full"
          onClick={() => window.location.reload()}
        >
          Enter your password again
        </Button>
      ) : (
        <form action={action} className="flex flex-col gap-4">
          {invite && <input type="hidden" name="invite" value={invite.token} />}
          <div className="grid gap-1.5">
            <Label htmlFor="code">Code</Label>
            <Input
              id="code"
              name="code"
              autoComplete="one-time-code"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={40}
              required
              autoFocus
            />
          </div>
          <Button type="submit" variant="primary" size="lg" disabled={pending} className="w-full">
            Sign in
          </Button>
        </form>
      )}
    </>
  );
}
