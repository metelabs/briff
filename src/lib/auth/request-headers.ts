import "server-only";

import { headers } from "next/headers";

import { withClientIp } from "@/lib/client-ip";

/** The current request's headers for `auth.api.*`, with the visitor's address resolved. */
export async function authHeaders(): Promise<Headers> {
  return withClientIp(await headers());
}
