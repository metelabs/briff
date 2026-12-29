/** A QR code as an SVG data URL, from rows where "1" is a dark module (quiet zone included). */
export function qrImage(rows: readonly string[]): string {
  const path = rows
    .flatMap((row, y) => [...row].map((m, x) => (m === "1" ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");
  // Its own size in pixels: a reader that draws the image needs one, and whole pixels per module.
  const px = rows.length * 8;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${rows.length} ${rows.length}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
