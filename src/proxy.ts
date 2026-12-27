import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

import { isDevelopment } from "@/lib/env";

// Every page passes here for its Content-Security-Policy; uploads, webhooks and files do not.
//
// `/` is also two pages: the dashboard for a member, the public landing page for everyone else.
// Only the presence of Better Auth's session cookie is checked here (no database); the
// dashboard still validates the session itself and sends a stale cookie to /login, as before.
// The landing page lives at /landing so its route never imports the dashboard's loaders.

const LANDING_PATH = "/landing";
const POLICY_HEADER = "content-security-policy";

/**
 * Only scripts this response vouches for run, and what they load (Paddle.js on the billing pages).
 * Styles, images, frames and requests are not listed: Paddle publishes no list of its hosts, and
 * a wrong guess would break the checkout.
 */
export function contentSecurityPolicy(nonce: string, dev: boolean): string {
  return [
    // React needs eval for its error overlay in development only.
    `script-src 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function proxy(request: NextRequest): NextResponse {
  const policy = contentSecurityPolicy(
    Buffer.from(crypto.randomUUID()).toString("base64"),
    isDevelopment()
  );
  // Next.js reads the nonce from the request header and puts it on its own scripts.
  const headers = new Headers(request.headers);
  headers.set(POLICY_HEADER, policy);
  const init = { request: { headers } };
  let response: NextResponse;
  if (request.nextUrl.pathname === "/" && !getSessionCookie(request)) {
    const url = request.nextUrl.clone();
    url.pathname = LANDING_PATH;
    response = NextResponse.rewrite(url, init);
  } else {
    response = NextResponse.next(init);
  }
  response.headers.set(POLICY_HEADER, policy);
  return response;
}

// Pages only: no route handlers, no build files, nothing with a file extension.
export const config = { matcher: "/((?!api/|_next/|.*\\.[a-z0-9]+$).*)" };
