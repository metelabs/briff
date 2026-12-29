import semver from "semver";

import type { Section } from "./lock";

/** The same kind of requirement on the new version (`^1.2.0` -> `^1.4.1`); null when it has no such form. */
export function raisedSpec(spec: string, version: string): string | null {
  const parts = /^(npm:(?:@[^/]+\/)?[^@]+@)?([\^~=]?)(.+)$/.exec(spec.trim());
  if (!parts || !semver.valid(parts[3])) return null;
  return `${parts[1] ?? ""}${parts[2]}${version}`;
}

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Changes one requirement in a package.json and nothing else of the file; null when it cannot. */
export function replaceSpec(
  text: string,
  section: Section,
  name: string,
  from: string,
  to: string
): string | null {
  const next = text.replace(
    new RegExp(`("${section}"\\s*:\\s*\\{)([^{}]*)(\\})`),
    (_, open: string, body: string, close: string) =>
      open +
      body.replace(
        new RegExp(`("${escaped(name)}"\\s*:\\s*)"${escaped(from)}"`),
        (_match, key: string) => key + JSON.stringify(to)
      ) +
      close
  );
  try {
    const manifest = JSON.parse(next) as Record<string, Record<string, string> | undefined>;
    return manifest[section]?.[name] === to ? next : null;
  } catch {
    return null;
  }
}
