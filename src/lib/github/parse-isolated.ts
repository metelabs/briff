import "server-only";

import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Worker } from "node:worker_threads";

import { collectFromFiles, type ScanRepoPayload } from "@scan/collect";

// The files of a connected repo are written by strangers, and one worker process serves every
// org: a file that makes a parser loop or run out of memory must cost only its own repo. Each
// repo is parsed in a thread with a heap limit and a deadline.

export interface ParseInput {
  name: string;
  files: Record<string, string>;
}

export interface ParseOutput {
  payload: ScanRepoPayload | null;
  warnings: string[];
}

/** The repo's files need more time or memory than one repo gets; trying again will not help. */
export class ParseLimitError extends Error {}

export const PARSE_TIMEOUT_MS = 30_000;
export const PARSE_HEAP_MB = 768;

const THREAD_FILE = fileURLToPath(new URL("./parse-thread.mjs", import.meta.url));

export async function parseRepoFiles(
  input: ParseInput,
  options: { threadFile?: string; timeoutMs?: number; heapMb?: number } = {}
): Promise<ParseOutput> {
  const threadFile = options.threadFile ?? THREAD_FILE;
  if (!existsSync(threadFile)) {
    // `npm run dev:worker` and the tests run the sources without the bundle.
    if (process.env.NODE_ENV === "production") throw new Error(`missing ${threadFile}`);
    const warnings: string[] = [];
    const payload = await collectFromFiles(input.name, input.files, {
      warn: (message) => warnings.push(message),
    });
    return { payload, warnings };
  }
  const timeoutMs = options.timeoutMs ?? PARSE_TIMEOUT_MS;
  const thread = new Worker(threadFile, {
    workerData: input,
    env: {},
    resourceLimits: { maxOldGenerationSizeMb: options.heapMb ?? PARSE_HEAP_MB },
  });
  let deadline: NodeJS.Timeout | undefined;
  try {
    return await new Promise<ParseOutput>((resolve, reject) => {
      deadline = setTimeout(
        () => reject(new ParseLimitError(`parsing took longer than ${timeoutMs} ms`)),
        timeoutMs
      );
      thread.once("message", resolve);
      thread.once("error", (err: NodeJS.ErrnoException) =>
        reject(
          err.code === "ERR_WORKER_OUT_OF_MEMORY"
            ? new ParseLimitError("parsing ran out of memory")
            : err
        )
      );
      thread.once("exit", (code) => reject(new Error(`parse thread exited with ${code}`)));
    });
  } finally {
    clearTimeout(deadline);
    await thread.terminate();
  }
}
