import "server-only";

const HOUR_MS = 60 * 60 * 1000;

/**
 * Attempts per IP per hour on the auth endpoints that send email or check a password.
 * Better Auth's own `rateLimit` only sees HTTP requests; Server Actions call `auth.api.*`
 * directly, so the before-hook enforces the same windows through `authAttemptAllowed`.
 */
export const AUTH_LIMITS = {
  "/sign-in/email": 60,
  "/sign-up/email": 5,
  "/request-password-reset": 3,
  "/send-verification-email": 3,
  "/change-email": 3,
  "/change-password": 10,
  "/reset-password": 10,
  "/two-factor/verify-totp": 30,
  "/two-factor/verify-backup-code": 10,
  "/two-factor/enable": 10,
  "/two-factor/disable": 10,
  "/two-factor/generate-backup-codes": 10,
  "/two-factor/get-totp-uri": 10,
} as const satisfies Record<string, number>;

/** Sign-ins per IP *and* account per hour. Not per account alone: that would let anyone lock it. */
const SIGN_INS_PER_ACCOUNT = 10;

/** Far above typing a whole stack by hand; GitHub allows 5000 an hour for the whole instance. */
export const LOOKUPS_PER_HOUR = 300;

export type LimitedAuthPath = keyof typeof AUTH_LIMITS;

export function isLimitedAuthPath(path: string): path is LimitedAuthPath {
  return Object.hasOwn(AUTH_LIMITS, path);
}

/** Better Auth `rateLimit.customRules` for the same paths. */
export function authRateLimitRules(): Record<LimitedAuthPath, { window: number; max: number }> {
  const entries = Object.entries(AUTH_LIMITS).map(([path, max]) => [
    path,
    { window: HOUR_MS / 1000, max },
  ]);
  return Object.fromEntries(entries) as Record<LimitedAuthPath, { window: number; max: number }>;
}

const windows = new Map<string, { attempts: number; expiresAt: number }>();

// Auth hooks run for both HTTP handlers and direct Server Action API calls.
export function authAttemptAllowed(
  path: LimitedAuthPath,
  ip: string | null | undefined,
  now = Date.now()
): boolean {
  return take(`${path} ${ip?.trim() || "unknown"}`, AUTH_LIMITS[path], now);
}

/** Confirmation emails a user may have sent to delivery addresses per hour. */
export function deliveryConfirmationAllowed(userId: string, now = Date.now()): boolean {
  return take(`delivery ${userId}`, 5, now);
}

/** Names the stack picker may ask a registry or GitHub about, per user and hour. */
export function lookupAllowed(userId: string, now = Date.now()): boolean {
  return take(`lookup ${userId}`, LOOKUPS_PER_HOUR, now);
}

/** Requests one coding agent's token may make per hour; a session takes a handful. */
export const MCP_REQUESTS_PER_HOUR = 1200;

export function mcpRequestAllowed(tokenId: string, now = Date.now()): boolean {
  return take(`mcp ${tokenId}`, MCP_REQUESTS_PER_HOUR, now);
}

/** The narrower window of one IP guessing one account's password. */
export function accountSignInAllowed(
  email: string,
  ip: string | null | undefined,
  now = Date.now()
): boolean {
  const account = email.trim().toLowerCase().slice(0, 254);
  return take(`account ${account} ${ip?.trim() || "unknown"}`, SIGN_INS_PER_ACCOUNT, now);
}

function take(key: string, max: number, now: number): boolean {
  for (const [key, window] of windows) {
    if (window.expiresAt <= now) windows.delete(key);
  }
  const window = windows.get(key) ?? { attempts: 0, expiresAt: now + HOUR_MS };
  windows.set(key, window);
  if (window.attempts >= max) return false;
  window.attempts++;
  return true;
}

export function signupAllowed(ip: string | null | undefined, now = Date.now()): boolean {
  return authAttemptAllowed("/sign-up/email", ip, now);
}
