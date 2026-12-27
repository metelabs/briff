import { describe, expect, it } from "vitest";

import { TRIAGE_BATCH_SIZE, triageBatches } from "./triage";

describe("triageBatches", () => {
  const items = (sourceId: string, n: number) =>
    Array.from({ length: n }, (_, i) => ({ sourceId, id: `${sourceId}${i}` }));

  it("never puts two sources in one request, and splits a long feed", () => {
    const [a, b] = [items("a", TRIAGE_BATCH_SIZE + 1), items("b", 2)];
    const batches = triageBatches([a[0], b[0], ...a.slice(1), b[1]]);
    expect(batches.map((x) => x.length)).toEqual([TRIAGE_BATCH_SIZE, 1, 2]);
    for (const batch of batches) expect(new Set(batch.map((i) => i.sourceId)).size).toBe(1);
    expect(batches.flat()).toHaveLength(a.length + b.length);
  });

  it("has no request without items", () => {
    expect(triageBatches([])).toEqual([]);
  });
});
