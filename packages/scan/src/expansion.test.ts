import { describe, expect, it } from "vitest";

import { collectFromFiles } from "./collect";

const collect = (files: Record<string, string>) =>
  collectFromFiles("acme/shop", files, { warn: () => undefined });

describe("files built to be expensive", () => {
  it("does not expand a Maven property that repeats itself", async () => {
    const value = "${a}".repeat(100);
    const result = await collect({
      "pom.xml": `<project><groupId>a</groupId><artifactId>b</artifactId><version>1</version><properties><a>${value}</a></properties><dependencies><dependency><groupId>x</groupId><artifactId>y</artifactId><version>\${a}</version></dependency></dependencies></project>`,
    });
    expect(result?.dependencies ?? []).toEqual([]);
  });

  it("does not expand a NuGet property that repeats itself", async () => {
    const value = "$(A)".repeat(100);
    await expect(
      collect({
        "a.csproj": `<Project><PropertyGroup><A>${value}</A></PropertyGroup><ItemGroup><PackageReference Include="x" Version="$(A)"/></ItemGroup></Project>`,
      })
    ).resolves.toBeDefined();
  });

  it("reads a pnpm lockfile with 30,000 packages", async () => {
    const packages = Array.from({ length: 30_000 }, (_, i) => `  a${i}@1.0.0: {}`).join("\n");
    const result = await collect({
      "pnpm-lock.yaml": `lockfileVersion: '9.0'\npackages:\n${packages}\n`,
    });
    expect(result?.dependencies).toHaveLength(30_000);
  });

  it("reports a lockfile with a duplicate section instead of reading part of it", async () => {
    const warnings: string[] = [];
    await collectFromFiles(
      "acme/shop",
      {
        "pnpm-lock.yaml":
          "lockfileVersion: '9.0'\npackages:\n  a@1.0.0: {}\npackages:\n  b@1.0.0: {}\n",
        "app/pubspec.lock": "packages:\n  a: {}\n  a: {}\n",
      },
      { warn: (message) => warnings.push(message) }
    );
    expect(warnings).toHaveLength(2);
    expect(warnings.join()).toContain("unique");
  });
});
