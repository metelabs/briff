import "server-only";

import { promises as dns } from "node:dns";
import net from "node:net";

// Two-tier SSRF defense. Sync check runs on every read request (cheap, no
// network). Async check runs once on feed-add (full DNS resolution). Together
// they reject the obvious literal-IP attacks AND the trickier
// hostname-pointing-at-a-private-IP attacks.

const PRIVATE_HOSTNAMES = new Set(["localhost", "ip6-localhost", "ip6-loopback", "0.0.0.0"]);

export type SsrfRejection =
  "invalid_url" | "bad_scheme" | "private_host" | "private_ip" | "dns_failed";

export type SsrfResult = { ok: true; url: URL } | { ok: false; reason: SsrfRejection };

export function checkUrlSync(rawUrl: string): SsrfResult {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "invalid_url" };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, reason: "bad_scheme" };
  }

  const host = bareHost(url.hostname);
  if (PRIVATE_HOSTNAMES.has(host)) return { ok: false, reason: "private_host" };

  if (net.isIPv4(host) && isPrivateIPv4(host)) {
    return { ok: false, reason: "private_ip" };
  }
  if (net.isIPv6(host) && isPrivateIPv6(host)) {
    return { ok: false, reason: "private_ip" };
  }

  return { ok: true, url };
}

/** `URL.hostname` keeps the brackets of an IPv6 literal, which `net.isIPv6` does not accept. */
function bareHost(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[(.*)\]$/, "$1");
}

export async function checkUrlFull(rawUrl: string): Promise<SsrfResult> {
  const sync = checkUrlSync(rawUrl);
  if (!sync.ok) return sync;

  // Hostname may be a literal IP (already checked) or a DNS name we need to
  // resolve. Lookup all records — any one pointing at a private range is
  // grounds for rejection.
  const resolved = await resolvePublicAddresses(bareHost(sync.url.hostname));
  if (!resolved.ok) return resolved;

  return { ok: true, url: sync.url };
}

export function isPrivateAddress(address: string, family: number): boolean {
  if (family === 4) return isPrivateIPv4(address);
  if (family === 6) return isPrivateIPv6(address);
  return true; // unknown family — treat as unsafe
}

export type ResolvedAddress = { address: string; family: number };

/**
 * Resolve a hostname and reject if ANY resolved record lands in a private /
 * reserved range. Returns the resolved records so a caller can pin its
 * connection to an address that was actually validated (DNS-rebinding defense).
 */
export async function resolvePublicAddresses(
  hostname: string
): Promise<{ ok: true; records: ResolvedAddress[] } | { ok: false; reason: SsrfRejection }> {
  let records: ResolvedAddress[];
  try {
    records = await dns.lookup(hostname, { all: true });
  } catch {
    return { ok: false, reason: "dns_failed" };
  }
  if (records.length === 0) return { ok: false, reason: "dns_failed" };
  for (const { address, family } of records) {
    if (isPrivateAddress(address, family)) {
      return { ok: false, reason: "private_ip" };
    }
  }
  return { ok: true, records };
}

const blocked = new net.BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, cloud metadata
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15], // benchmarking
  ["224.0.0.0", 3], // multicast and reserved
] as const) {
  blocked.addSubnet(address, prefix, "ipv4");
}
for (const [address, prefix] of [
  ["::", 96], // unspecified, loopback, IPv4-compatible
  ["64:ff9b:1::", 48], // local-use NAT64
  ["2001::", 32], // Teredo
  ["fc00::", 7], // ULA
  ["fe80::", 10], // link-local
  ["fec0::", 10], // site-local
  ["ff00::", 8], // multicast
] as const) {
  blocked.addSubnet(address, prefix, "ipv6");
}

function isPrivateIPv4(ip: string): boolean {
  return !net.isIPv4(ip) || blocked.check(ip, "ipv4");
}

function isPrivateIPv6(ip: string): boolean {
  const groups = ipv6Groups(ip);
  if (!groups) return true; // malformed or zoned, treat as unsafe
  if (blocked.check(ip, "ipv6")) return true;
  const embedded = embeddedIPv4(groups);
  return embedded !== null && isPrivateIPv4(embedded);
}

/** The eight 16-bit groups, through the URL parser's canonical form. */
function ipv6Groups(ip: string): number[] | null {
  if (!net.isIPv6(ip) || ip.includes("%")) return null;
  const [head, tail] = bareHost(new URL(`http://[${ip}]`).hostname).split("::");
  const parse = (part: string | undefined) =>
    part ? part.split(":").map((group) => parseInt(group, 16)) : [];
  const [left, right] = [parse(head), parse(tail)];
  return [...left, ...Array<number>(8 - left.length - right.length).fill(0), ...right];
}

/** The IPv4 address a mapped, NAT64 or 6to4 address leads to. */
function embeddedIPv4(g: number[]): string | null {
  const dotted = (high: number, low: number) =>
    [high >> 8, high & 255, low >> 8, low & 255].join(".");
  if (g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff) return dotted(g[6], g[7]);
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((n) => n === 0)) {
    return dotted(g[6], g[7]);
  }
  if (g[0] === 0x2002) return dotted(g[1], g[2]);
  return null;
}

export function describeRejection(reason: SsrfRejection): string {
  switch (reason) {
    case "invalid_url":
      return "That doesn't look like a valid URL.";
    case "bad_scheme":
      return "Only http:// and https:// URLs are supported.";
    case "private_host":
    case "private_ip":
      return "That URL points to a private or internal address.";
    case "dns_failed":
      return "Couldn't resolve that hostname.";
  }
}
