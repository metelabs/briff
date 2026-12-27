import { toNextJsHandler } from "better-auth/next-js";

import { getAuth } from "@/lib/auth/auth";
import { withClientIp } from "@/lib/client-ip";

function resolved(request: Request): Request {
  return new Request(request, { headers: withClientIp(request.headers) });
}

export async function GET(request: Request): Promise<Response> {
  return toNextJsHandler(getAuth()).GET(resolved(request));
}

export async function POST(request: Request): Promise<Response> {
  return toNextJsHandler(getAuth()).POST(resolved(request));
}
