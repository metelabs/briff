import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

// Encryption at rest for a delivery target's address and signing key (a Slack webhook address is
// itself a password). AES-256-GCM, keyed from BETTER_AUTH_SECRET and bound to the org and the
// column, so a database copy alone posts nowhere and a value moved to another row does not open.
// Format: "enc1:" base64url(iv | tag | ciphertext). Rows from before hold plain text until
// sealStoredTargets rewrites them.

const PREFIX = "enc1:";
const IV_BYTES = 12;
const TAG_BYTES = 16;

export interface SealScope {
  orgId: string;
  field: "url" | "secret";
}

const keyOf = (master: string): Buffer =>
  Buffer.from(hkdfSync("sha256", master, "", "briff:delivery-target:v1", 32));

const boundTo = (scope: SealScope): Buffer => Buffer.from(`${scope.orgId}:${scope.field}`);

export const isSealed = (stored: string): boolean => stored.startsWith(PREFIX);

export function seal(master: string, scope: SealScope, value: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", keyOf(master), iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(boundTo(scope));
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

/** The stored value in the clear; null when it was sealed with another key, or altered. */
export function open(master: string, scope: SealScope, stored: string): string | null {
  if (!isSealed(stored)) return stored;
  const raw = Buffer.from(stored.slice(PREFIX.length), "base64url");
  if (raw.length < IV_BYTES + TAG_BYTES) return null;
  const decipher = createDecipheriv("aes-256-gcm", keyOf(master), raw.subarray(0, IV_BYTES), {
    authTagLength: TAG_BYTES,
  });
  decipher.setAAD(boundTo(scope));
  decipher.setAuthTag(raw.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
  try {
    const body = decipher.update(raw.subarray(IV_BYTES + TAG_BYTES));
    return Buffer.concat([body, decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}
