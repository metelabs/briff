import { toNextJsHandler } from "better-auth/next-js";

import { getAuth } from "@/lib/auth/auth";
import { requestWithClientIp } from "@/lib/client-ip";

export async function GET(request: Request): Promise<Response> {
  return toNextJsHandler(getAuth()).GET(requestWithClientIp(request));
}

export async function POST(request: Request): Promise<Response> {
  return toNextJsHandler(getAuth()).POST(requestWithClientIp(request));
}
