import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { build } from "esbuild";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ParseLimitError, parseRepoFiles } from "./parse-isolated";

const pom = (value: string) =>
  `<project><groupId>a</groupId><artifactId>b</artifactId><version>1</version><properties><v>${value}</v></properties><dependencies><dependency><groupId>x</groupId><artifactId>y</artifactId><version>\${v}</version></dependency></dependencies></project>`;

describe("parseRepoFiles in its thread", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "briff-parse-"));
  const threadFile = path.join(dir, "parse-thread.mjs");
  const hostile = async (code: string) => {
    const file = path.join(dir, `${crypto.randomUUID()}.mjs`);
    await build({ stdin: { contents: code }, outfile: file, format: "esm", platform: "node" });
    return file;
  };

  beforeAll(async () => {
    await build({
      entryPoints: [path.join(__dirname, "parse-thread.ts")],
      outfile: threadFile,
      bundle: true,
      platform: "node",
      format: "esm",
      banner: {
        js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);",
      },
    });
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("returns the payload and the warnings of unreadable files", async () => {
    const result = await parseRepoFiles(
      { name: "acme/shop", files: { "pom.xml": pom("1.2.3"), "package-lock.json": "{" } },
      { threadFile }
    );
    expect(result.payload?.dependencies).toContainEqual(
      expect.objectContaining({ name: "x:y", version: "1.2.3" })
    );
    expect(result.warnings).toHaveLength(1);
  });

  it("ends a parse that never returns", async () => {
    const loop = await hostile("for (;;);");
    await expect(
      parseRepoFiles({ name: "a/b", files: {} }, { threadFile: loop, timeoutMs: 300 })
    ).rejects.toBeInstanceOf(ParseLimitError);
  });

  it("survives a parse that runs out of memory", async () => {
    const hog = await hostile(
      "const a = []; for (;;) a.push(new Array(10000).fill(Math.random()));"
    );
    await expect(
      parseRepoFiles({ name: "a/b", files: {} }, { threadFile: hog, heapMb: 32 })
    ).rejects.toBeInstanceOf(ParseLimitError);
  });
});
