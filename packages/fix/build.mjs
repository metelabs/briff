// Bundles the action into dist/index.mjs, which GitHub runs as it is; commit it with the source
// (src/bundle.test.ts compares the two).
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { build } from "esbuild";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

export async function bundle(write) {
  const licence = await readFile(here("../../node_modules/semver/LICENSE"), "utf8");
  const result = await build({
    entryPoints: [here("./src/main.ts")],
    outfile: here("./dist/index.mjs"),
    tsconfig: here("../../tsconfig.json"),
    absWorkingDir: here("../.."),
    bundle: true,
    write,
    platform: "node",
    target: "node24",
    format: "esm",
    // Readable on purpose: this is what people audit before giving it a token.
    minify: false,
    legalComments: "eof",
    // Module names in the output must not depend on where node_modules really is.
    preserveSymlinks: true,
    banner: {
      js: "import { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);",
    },
    footer: { js: `/*! Bundled dependency semver (ISC licence):\n${licence.trim()}\n*/` },
  });
  return write ? "" : result.outputFiles[0].text;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await bundle(true);
