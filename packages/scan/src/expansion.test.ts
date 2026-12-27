import { describe, expect, it } from "vitest";

import { collectFromFiles } from "./collect";

async function collect(files: Record<string, string>) {
  const warnings: string[] = [];
  const result = await collectFromFiles("acme/shop", files, {
    warn: (message) => warnings.push(message),
  });
  return { dependencies: result?.dependencies ?? [], warnings };
}

const pom = (properties: string, version: string) =>
  `<project><groupId>a</groupId><artifactId>b</artifactId><version>1</version><properties>${properties}</properties><dependencies><dependency><groupId>x</groupId><artifactId>y</artifactId><version>${version}</version></dependency></dependencies></project>`;

describe("files built to be expensive", () => {
  // A warning marks the read as incomplete, so a stored snapshot is never replaced by it.
  it("reports a Maven property that repeats itself instead of expanding it", async () => {
    const { dependencies, warnings } = await collect({
      "pom.xml": pom(`<a>${"${a}".repeat(100)}</a>`, "${a}"),
    });
    expect(dependencies).toEqual([]);
    expect(warnings).toEqual(["skip pom.xml: Maven property expands too far"]);
  });

  it("reports a Maven parent version that repeats itself", async () => {
    const { warnings } = await collect({
      "pom.xml": pom("", "1.0.0"),
      "app/pom.xml": `<project><parent><groupId>a</groupId><artifactId>b</artifactId><version>\${v}</version></parent><properties><v>${"${v}".repeat(100)}</v></properties></project>`,
    });
    expect(warnings).toEqual(["skip app/pom.xml: Maven property expands too far"]);
  });

  it("still resolves chained Maven properties", async () => {
    const { dependencies, warnings } = await collect({
      "pom.xml": pom("<a>${b}</a><b>2.1.0</b>", "${a}"),
    });
    expect(dependencies).toMatchObject([{ name: "x:y", version: "2.1.0" }]);
    expect(warnings).toEqual([]);
  });

  it("reports a NuGet property that repeats itself", async () => {
    const { warnings } = await collect({
      "a.csproj": `<Project><PropertyGroup><A>${"$(A)".repeat(100)}</A><B>$(A)$(A)</B></PropertyGroup><ItemGroup><PackageReference Include="x" Version="$(B)"/></ItemGroup></Project>`,
    });
    expect(warnings.join()).toContain("NuGet property");
  });

  it("reads a pnpm lockfile with 30,000 packages", async () => {
    const packages = Array.from({ length: 30_000 }, (_, i) => `  a${i}@1.0.0: {}`).join("\n");
    const result = await collect({
      "pnpm-lock.yaml": `lockfileVersion: '9.0'\npackages:\n${packages}\n`,
    });
    expect(result.dependencies).toHaveLength(30_000);
  });

  it("reports a lockfile with a duplicate section instead of reading part of it", async () => {
    const { warnings } = await collect({
      "pnpm-lock.yaml":
        "lockfileVersion: '9.0'\npackages:\n  a@1.0.0: {}\npackages:\n  b@1.0.0: {}\n",
      "app/pubspec.lock": "packages:\n  a: {}\n  a: {}\n",
    });
    expect(warnings).toHaveLength(2);
    expect(warnings.join()).toContain("unique");
  });
});
