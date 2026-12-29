import { describe, expect, it } from "vitest";

import { qrImage } from "./qr-image";

describe("qrImage", () => {
  it("draws the dark modules on white, at eight pixels each", () => {
    const url = qrImage(["10", "01"]);
    expect(url.startsWith("data:image/svg+xml,")).toBe(true);
    const svg = decodeURIComponent(url.slice(url.indexOf(",") + 1));
    expect(svg).toContain('width="16" height="16" viewBox="0 0 2 2"');
    expect(svg).toContain('<rect width="100%" height="100%" fill="#fff"/>');
    expect(svg).toContain('d="M0 0h1v1h-1zM1 1h1v1h-1z"');
  });
});
