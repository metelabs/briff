import "server-only";

import net from "node:net";

// https://www.cloudflare.com/ips/ (they change rarely; an address missing here only falls back
// to the proxy's own address, it never lets a client choose its IP).
const CLOUDFLARE_V4 = [
  "173.245.48.0/20",
  "103.21.244.0/22",
  "103.22.200.0/22",
  "103.31.4.0/22",
  "141.101.64.0/18",
  "108.162.192.0/18",
  "190.93.240.0/20",
  "188.114.96.0/20",
  "197.234.240.0/22",
  "198.41.128.0/17",
  "162.158.0.0/15",
  "104.16.0.0/13",
  "104.24.0.0/14",
  "172.64.0.0/13",
  "131.0.72.0/22",
];
const CLOUDFLARE_V6 = [
  "2400:cb00::/32",
  "2606:4700::/32",
  "2803:f800::/32",
  "2405:b500::/32",
  "2405:8100::/32",
  "2a06:98c0::/29",
  "2c0f:f248::/32",
];

const cloudflare = new net.BlockList();
for (const [ranges, family] of [
  [CLOUDFLARE_V4, "ipv4"],
  [CLOUDFLARE_V6, "ipv6"],
] as const) {
  for (const range of ranges) {
    const [address, prefix] = range.split("/");
    cloudflare.addSubnet(address, Number(prefix), family);
  }
}

function isCloudflare(ip: string): boolean {
  return cloudflare.check(ip, net.isIPv6(ip) ? "ipv6" : "ipv4");
}

/**
 * The visitor's address. The reverse proxy sets `X-Real-IP` to its peer; behind Cloudflare that
 * is an edge server shared by many visitors, so `CF-Connecting-IP` is used instead, but only
 * when the peer really is Cloudflare: anyone else can send that header with any value.
 */
export function clientIp(headers: Headers): string | null {
  const peer = headers.get("x-real-ip")?.trim() ?? "";
  if (net.isIP(peer) === 0) return null;
  const forwarded = headers.get("cf-connecting-ip")?.trim() ?? "";
  return net.isIP(forwarded) !== 0 && isCloudflare(peer) ? forwarded : peer;
}

/** The request headers for Better Auth, which reads the client address from `X-Real-IP`. */
export function withClientIp(headers: Headers): Headers {
  const result = new Headers(headers);
  const ip = clientIp(result);
  if (ip) result.set("x-real-ip", ip);
  else result.delete("x-real-ip");
  // Resolved once: a second pass over the result must not read it again.
  result.delete("cf-connecting-ip");
  return result;
}

/**
 * The request with `withClientIp` headers. Built from its parts: Next.js hands route handlers a
 * Proxy, and `new Request(proxy)` throws on the private fields it cannot reach.
 */
export function requestWithClientIp(request: Request): Request {
  const init: RequestInit & { duplex?: "half" } = {
    method: request.method,
    headers: withClientIp(request.headers),
    signal: request.signal,
  };
  if (request.body) {
    init.body = request.body;
    init.duplex = "half";
  }
  return new Request(request.url, init);
}
