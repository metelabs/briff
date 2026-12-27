"use client";

import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/command-box";
import { DialogClose, FormDialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FieldHelp, FormStatus, Label } from "@/components/ui/label";
import { Tag } from "@/components/ui/tag";

import {
  confirmTwoFactorAction,
  disableTwoFactorAction,
  newRecoveryCodesAction,
  startTwoFactorAction,
  type TwoFactorSetup,
  type TwoFactorState,
} from "./two-factor-actions";

const INITIAL: TwoFactorState = { error: null };

export function TwoFactorSettings({ on, github }: { on: boolean; github: boolean }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="min-w-0 flex-1 basis-[260px]">
        <Tag kind={on ? "ok" : "upgrade"}>{on ? "On" : "Off"}</Tag>
        <p className="text-fg-muted mt-1.5 text-[13.5px]">
          {on
            ? "Signing in with your password also asks for a code from your authenticator app."
            : "Protect the account with a code from an authenticator app, asked for after your password."}
          {github && " Signing in with GitHub relies on GitHub's own two-factor sign-in instead."}
        </p>
      </div>
      {on ? (
        <div className="flex flex-wrap gap-2">
          <PasswordDialog
            label="New recovery codes"
            title="New recovery codes"
            description="The old codes stop working."
          >
            {(close) => <NewCodes onDone={close} />}
          </PasswordDialog>
          <PasswordDialog
            label="Turn off"
            title="Turn off two-factor sign-in"
            description="Your password alone will open the account again."
          >
            {() => <TurnOff />}
          </PasswordDialog>
        </div>
      ) : (
        <PasswordDialog
          label="Turn on"
          title="Two-factor sign-in"
          description="You need an authenticator app, such as the one in your password manager."
        >
          {() => <TurnOn />}
        </PasswordDialog>
      )}
    </div>
  );
}

function PasswordDialog({
  label,
  title,
  description,
  children,
}: {
  label: string;
  title: string;
  description: string;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <FormDialog
      open={open}
      onOpenChange={setOpen}
      trigger={<Button variant="secondary">{label}</Button>}
      title={title}
      description={description}
    >
      {children(() => setOpen(false))}
    </FormDialog>
  );
}

function PasswordForm({
  action,
  error,
  pending,
  submit,
}: {
  action: (form: FormData) => void;
  error: string | null;
  pending: boolean;
  submit: string;
}) {
  return (
    <form action={action} className="grid gap-1.5">
      <Label htmlFor="two-factor-password">Your password</Label>
      <Input
        id="two-factor-password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        autoFocus
      />
      <FormStatus ok={false} message={error} />
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <DialogClose render={<Button variant="secondary">Cancel</Button>} />
        <Button type="submit" variant="primary" disabled={pending}>
          {submit}
        </Button>
      </div>
    </form>
  );
}

function TurnOn() {
  const [state, action, pending] = useActionState(startTwoFactorAction, INITIAL);
  if (state.setup) return <Confirm setup={state.setup} />;
  return <PasswordForm action={action} error={state.error} pending={pending} submit="Continue" />;
}

function Confirm({ setup }: { setup: TwoFactorSetup }) {
  const [state, action, pending] = useActionState(confirmTwoFactorAction, INITIAL);
  return (
    <form action={action} className="grid gap-4">
      <div className="grid gap-2">
        <p className="text-[13.5px]">1. Scan this with the app, or type the key into it.</p>
        <QrCode rows={setup.qr} />
        <div className="bg-code border-line flex min-w-0 items-center gap-2 rounded-[9px] border py-1.5 pr-1.5 pl-3">
          <code className="min-w-0 flex-1 font-mono text-[12.5px] break-all">{setup.secret}</code>
          <CopyButton text={setup.secret} name="Copy the key" />
        </div>
      </div>
      <div className="grid gap-2">
        <p className="text-[13.5px]">2. Keep these recovery codes somewhere safe.</p>
        <RecoveryCodes codes={setup.codes} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="two-factor-code">3. Code from the app</Label>
        <Input
          id="two-factor-code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          required
        />
        <FieldHelp>Other devices are signed out once it is on.</FieldHelp>
        <FormStatus ok={false} message={state.error} />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <DialogClose render={<Button variant="secondary">Cancel</Button>} />
        <Button type="submit" variant="primary" disabled={pending}>
          Turn on
        </Button>
      </div>
    </form>
  );
}

function TurnOff() {
  const [state, action, pending] = useActionState(disableTwoFactorAction, INITIAL);
  return <PasswordForm action={action} error={state.error} pending={pending} submit="Turn off" />;
}

function NewCodes({ onDone }: { onDone: () => void }) {
  const [state, action, pending] = useActionState(newRecoveryCodesAction, INITIAL);
  if (!state.codes)
    return (
      <PasswordForm action={action} error={state.error} pending={pending} submit="Create codes" />
    );
  return (
    <div className="grid gap-3">
      <RecoveryCodes codes={state.codes} />
      <div className="flex justify-end">
        <Button variant="primary" onClick={onDone}>
          Done
        </Button>
      </div>
    </div>
  );
}

function RecoveryCodes({ codes }: { codes: string[] }) {
  return (
    <div className="grid gap-2">
      <div className="bg-code border-line flex min-w-0 items-center gap-2 rounded-[9px] border py-1.5 pr-1.5 pl-3">
        <ul className="grid min-w-0 flex-1 grid-cols-2 gap-x-3 font-mono text-[13px]">
          {codes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
        <CopyButton text={codes.join("\n")} name="Copy the recovery codes" />
      </div>
      <p role="note" className="bg-upgrade-soft text-upgrade rounded-[10px] px-3 py-2 text-[13px]">
        Each one signs you in once without the app. They are not shown again; without them and the
        app you cannot sign in.
      </p>
    </div>
  );
}

/** Dark on white in both themes: many apps do not read an inverted code. */
function QrCode({ rows }: { rows: string[] }) {
  const path = rows
    .flatMap((row, y) => [...row].map((m, x) => (m === "1" ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");
  return (
    <svg
      viewBox={`0 0 ${rows.length} ${rows.length}`}
      role="img"
      aria-label="QR code for the authenticator app"
      shapeRendering="crispEdges"
      className="mx-auto size-44 rounded-[9px]"
    >
      <rect width="100%" height="100%" fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
