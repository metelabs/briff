import { isScalar, parseDocument, visit } from "yaml";

/**
 * Parses a YAML lockfile. The library's own duplicate-key check compares every key of a map
 * with all others, minutes for the thousands of packages a workspace lists; this one is linear
 * and just as strict, so a broken file is reported instead of read in part.
 */
export function parseYamlLock(content: string): unknown {
  const doc = parseDocument(content, { uniqueKeys: false });
  if (doc.errors.length > 0) throw doc.errors[0];
  visit(doc, {
    Map(_, map) {
      const seen = new Set<unknown>();
      for (const { key } of map.items) {
        const value = isScalar(key) ? key.value : key;
        if (seen.has(value)) throw new Error(`Map keys must be unique: ${String(value)}`);
        seen.add(value);
      }
    },
  });
  return doc.toJS();
}
