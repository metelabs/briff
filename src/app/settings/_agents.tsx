"use client";

import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import { CodeBlock, CommandBox } from "@/components/ui/command-box";
import { DialogClose, FormDialog } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { FieldHelp, FormStatus, Label } from "@/components/ui/label";
import { SecretBox } from "@/components/ui/secret-box";
import { agentSetup } from "@/lib/mcp/setup";
import { SCAN_TOKEN_NAME_MAX } from "@/lib/scan/tokens";

import { createAgentTokenAction, type ScanTokenFormState } from "./actions";

const INITIAL: ScanTokenFormState = { ok: true, message: null };

/** Settings → Coding agents: creates a read token and shows how to connect an agent with it. */
export function ConnectAgentButton({ apiUrl }: { apiUrl: string }) {
  const [open, setOpen] = useState(false);
  // A new key per opening, so the dialog never shows the previous secret again.
  const [round, setRound] = useState(0);
  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (next) setRound((r) => r + 1);
        setOpen(next);
      }}
      trigger={<Button variant="secondary">Connect an agent</Button>}
      title="Connect a coding agent"
      description="The agent reads this organisation's open alerts and their fixes with its own token. It cannot change anything in Briff."
    >
      <AgentTokenForm key={round} apiUrl={apiUrl} onDone={() => setOpen(false)} />
    </FormDialog>
  );
}

function AgentTokenForm({ apiUrl, onDone }: { apiUrl: string; onDone: () => void }) {
  const [state, action, pending] = useActionState(createAgentTokenAction, INITIAL);
  if (state.secret) {
    const setup = agentSetup(apiUrl, state.secret);
    return (
      <div className="grid min-w-0 gap-3 text-[13.5px]">
        <SecretBox secret={state.secret} />
        <div className="grid min-w-0 gap-1.5">
          <p>
            <b className="font-medium">Claude Code:</b> run this once.
          </p>
          <CommandBox command={setup.claudeCode} />
        </div>
        <div className="grid min-w-0 gap-1.5">
          <p>
            <b className="font-medium">Cursor and others:</b> add this to the MCP settings, for
            Cursor <code className="font-mono text-[12.5px]">~/.cursor/mcp.json</code>.
          </p>
          <CodeBlock code={setup.json} label="mcp.json" />
        </div>
        <p className="text-fg-muted">
          Then ask in a repo: “Which security alerts does Briff have here? Fix the first one.”
        </p>
        <div className="flex justify-end">
          <Button variant="primary" onClick={onDone}>
            Done
          </Button>
        </div>
      </div>
    );
  }
  return (
    <form action={action} className="grid gap-1.5">
      <Label htmlFor="agent-token-name">Name</Label>
      <Input
        id="agent-token-name"
        name="name"
        placeholder="e.g. Claude Code on my laptop"
        maxLength={SCAN_TOKEN_NAME_MAX}
        defaultValue={state.saved ?? ""}
        required
        autoFocus
      />
      <FieldHelp>It tells tokens apart in this list.</FieldHelp>
      <FormStatus ok={state.ok} message={state.message} />
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <DialogClose render={<Button variant="secondary">Cancel</Button>} />
        <Button type="submit" variant="primary" disabled={pending}>
          Create token
        </Button>
      </div>
    </form>
  );
}
