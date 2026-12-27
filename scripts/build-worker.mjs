// Bundles the worker (and its parse thread) into ESM files so the runtime image needs no
// extra node_modules beyond what ships with the Next standalone output.
import { build } from "esbuild";

const shared = {
  bundle: true,
  platform: "node",
  target: "node22",
  format: "esm",
  sourcemap: true,
  logLevel: "info",
  alias: { "server-only": "./src/test/empty.ts" },
  // Optional native addon of `pg`; never installed.
  external: ["pg-native"],
  // CJS dependencies bundled into ESM still call require/__dirname.
  banner: {
    js: [
      "import { createRequire as __briffCreateRequire } from 'node:module';",
      "import { fileURLToPath as __briffFileURLToPath } from 'node:url';",
      "import { dirname as __briffDirname } from 'node:path';",
      "const require = __briffCreateRequire(import.meta.url);",
      "const __filename = __briffFileURLToPath(import.meta.url);",
      "const __dirname = __briffDirname(__filename);",
    ].join("\n"),
  },
};

await build({ ...shared, entryPoints: ["src/worker/index.ts"], outfile: "dist/worker.mjs" });
// Loaded next to worker.mjs by src/lib/github/parse-isolated.ts, one thread per parsed repo.
await build({
  ...shared,
  entryPoints: ["src/lib/github/parse-thread.ts"],
  outfile: "dist/parse-thread.mjs",
});
