import { describe, expect, it } from "vitest";

import type { LockfileKind } from "./discover";
import { isUnderstood, lacksLockfile } from "./understood";

const npm = (packages: object, lockfileVersion = 3) =>
  JSON.stringify({ lockfileVersion, packages: { "": {}, ...packages } });
const a = { "node_modules/a": { version: "1.0.0" } };
const yarn = (...entries: string[]) => ["# yarn lockfile v1", "", ...entries].join("\n");
const entry = (header: string, version: string) => `${header}:\n  version ${version}\n`;

describe("isUnderstood", () => {
  it("accepts lockfiles whose every entry is a release", () => {
    const link = { "node_modules/app": { link: true }, app: {} };
    expect(isUnderstood("npm", npm({ ...a, ...link }))).toBe(true);
    expect(
      isUnderstood("pnpm", "lockfileVersion: '9.0'\npackages:\n  a@1.0.0: {}\n  '@b/c@2.0.0': {}\n")
    ).toBe(true);
    expect(
      isUnderstood(
        "yarn",
        yarn(entry('"@b/c@^1.0.0", "@b/c@^1.2.0"', '"1.2.3"'), entry("a@^1", '"1.0.0"'))
      )
    ).toBe(true);
    const berry = [
      "__metadata:\n  version: 8\n",
      '"a@npm:^1.0.0":\n  version: 1.0.0\n  resolution: "a@npm:1.0.0"\n',
      '"app@workspace:.":\n  version: 0.0.0-use.local\n',
    ];
    expect(isUnderstood("yarn", berry.join("\n"))).toBe(true);
    expect(
      isUnderstood(
        "composer",
        JSON.stringify({ packages: [{ name: "a/b", version: "v1.0.0" }], "packages-dev": [] })
      )
    ).toBe(true);
  });

  it("refuses a lockfile with an entry the parser skips", () => {
    expect(isUnderstood("npm", npm({ ...a, "node_modules/b": {} }))).toBe(false);
    expect(isUnderstood("npm", npm({ ...a, "node_modules/b": { version: "file:../b" } }))).toBe(
      false
    );
    expect(
      isUnderstood(
        "pnpm",
        "lockfileVersion: '9.0'\npackages:\n  a@1.0.0: {}\n  b@https://x.example/b.tgz: {}\n"
      )
    ).toBe(false);
    expect(isUnderstood("yarn", yarn(entry("a@^1", '"1.0.0"'), entry("b@^1", "= 2")))).toBe(false);
    expect(isUnderstood("yarn", yarn(entry("a@^1", '"1.0.0"'), 'b@^1\n  version "2.0.0"\n'))).toBe(
      false
    );
    expect(
      isUnderstood(
        "composer",
        JSON.stringify({ packages: [{ name: "a/b", version: "dev-main" }], "packages-dev": [] })
      )
    ).toBe(false);
  });

  it("refuses unknown formats, broken files and lists that are not complete", () => {
    expect(isUnderstood("npm", "{}")).toBe(false);
    expect(isUnderstood("npm", npm(a, 4))).toBe(false);
    expect(isUnderstood("npm", "{ broken")).toBe(false);
    expect(isUnderstood("pnpm", "packages:\n  a@1.0.0: {}\n")).toBe(false);
    expect(isUnderstood("yarn", "something else")).toBe(false);
    expect(isUnderstood("composer", "{}")).toBe(false);
    // Before Go 1.17 go.mod leaves out modules that are in the build.
    expect(isUnderstood("gomod", "module x\ngo 1.16\nrequire example.com/y v1.0.0\n")).toBe(false);
    expect(isUnderstood("requirements", "django==5.0.0\n")).toBe(false);
  });
});

describe("lacksLockfile", () => {
  const manifest = '{ "dependencies": { "a": "^1.0.0" } }';
  const lacks = (file: string, kind: LockfileKind, lock: string, lockPath: string) => {
    const files: Record<string, string> = {
      [file]: file.endsWith("composer.json") ? '{ "require": { "a/b": "^1.0" } }' : manifest,
      [lockPath]: lock,
    };
    return lacksLockfile(file, [{ kind, path: lockPath }], async (f) => files[f]);
  };

  it("asks a lockfile above a package.json whether it lists that project", async () => {
    const app = "/r/apps/web/package.json";
    const cases: [LockfileKind, string, boolean][] = [
      ["npm", npm({ ...a, "apps/web": {} }), false],
      ["npm", npm(a), true],
      ["pnpm", "lockfileVersion: '9.0'\nimporters:\n  apps/web: {}\n", false],
      ["pnpm", "lockfileVersion: '9.0'\nimporters:\n  .: {}\n", true],
      ["yarn", yarn(entry("a@^1.0.0, a@^1.2.0", '"1.2.3"')), false],
      ["yarn", yarn(entry("a@^2.0.0", '"2.0.0"')), true],
      ["yarn", '__metadata:\n  version: 8\n\n"web@workspace:apps/web":\n  version: 0.0.0\n', false],
      ["yarn", '__metadata:\n  version: 8\n\n"a@npm:^1.0.0":\n  version: 1.0.0\n', true],
    ];
    for (const [kind, lock, expected] of cases)
      expect(await lacks(app, kind, lock, `/r/${kind}.lock`), `${kind} ${lock}`).toBe(expected);
  });

  it("needs a composer.lock next to the composer.json", async () => {
    expect(await lacks("/r/composer.json", "composer", "{}", "/r/composer.lock")).toBe(false);
    expect(await lacks("/r/api/composer.json", "composer", "{}", "/r/composer.lock")).toBe(true);
  });
});
