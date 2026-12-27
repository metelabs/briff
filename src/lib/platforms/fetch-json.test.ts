import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { fetchJson } from "./fetch-with-retry";

const schema = z.object({ name: z.string() });
const respond = (start: (c: ReadableStreamDefaultController<Uint8Array>) => void) =>
  vi.stubGlobal("fetch", async () => new Response(new ReadableStream({ start })));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("fetchJson", () => {
  it("reads a body whose chunks split a character", async () => {
    const bytes = new TextEncoder().encode('{"name":"Yıldız"}');
    respond((c) => {
      c.enqueue(bytes.slice(0, 11));
      c.enqueue(bytes.slice(11));
      c.close();
    });
    expect(await fetchJson("x", "https://example.com", schema)).toEqual({ name: "Yıldız" });
  });

  it("gives up on a body that stalls after the headers", async () => {
    vi.useFakeTimers();
    respond((c) => c.enqueue(new TextEncoder().encode('{"name":')));
    const result = expect(fetchJson("CISA", "https://example.com", schema)).rejects.toThrow(
      "CISA: body timed out"
    );
    await vi.advanceTimersByTimeAsync(31_000);
    await result;
  });
});
