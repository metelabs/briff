import { parentPort, workerData } from "node:worker_threads";

import { collectFromFiles } from "@scan/collect";

import type { ParseInput, ParseOutput } from "./parse-isolated";

// Thread entry (bundled to dist/parse-thread.mjs by scripts/build-worker.mjs): parses one
// repo's files and posts the payload. No env, no database, no server imports.
const { name, files } = workerData as ParseInput;
const warnings: string[] = [];
const payload = await collectFromFiles(name, files, { warn: (message) => warnings.push(message) });
parentPort?.postMessage({ payload, warnings } satisfies ParseOutput);
