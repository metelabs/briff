import { readFile } from "node:fs/promises";

import { expect, it } from "vitest";

import { bundle } from "../build.mjs";

it("dist/index.mjs, which GitHub runs, is built from this source (node packages/fix/build.mjs)", async () => {
  const committed = await readFile(new URL("../dist/index.mjs", import.meta.url), "utf8");
  expect((await bundle(false)) === committed).toBe(true);
});
