import { NextRequest, NextResponse } from "next/server";

export const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };
export const SESSION_COOKIE = "daybreak_session";
export const GUEST_COOKIE = "daybreak";
export const OAUTH_COOKIE = "daybreak_oauth";
export const ANDROID_APP_ORIGIN = "https://appassets.androidplatform.net";

export function isAndroidOrigin(origin: string | null): boolean {
  return origin === ANDROID_APP_ORIGIN;
}

export function isAndroidClient(req: NextRequest): boolean {
  return (
    isAndroidOrigin(req.headers.get("origin")) ||
    req.headers.get("x-daybreak-client") === "android"
  );
}

export function corsHeadersFor(req: NextRequest): Record<string, string> {
  const origin = req.headers.get("origin");
  if (!isAndroidOrigin(origin)) return {};
  return {
    "Access-Control-Allow-Origin": ANDROID_APP_ORIGIN,
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Daybreak-Client",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

export function optionsResponse(req: NextRequest): NextResponse {
  const cors = corsHeadersFor(req);
  if (!Object.keys(cors).length) {
    return new NextResponse(null, { status: 403, headers: NO_STORE_HEADERS });
  }
  return new NextResponse(null, {
    status: 204,
    headers: { ...NO_STORE_HEADERS, ...cors },
  });
}

export function withCors(req: NextRequest, res: NextResponse): NextResponse {
  for (const [k, v] of Object.entries(corsHeadersFor(req))) {
    res.headers.set(k, v);
  }
  return res;
}

export function jsonOk<T>(data: T, status = 200, req?: NextRequest) {
  const res = NextResponse.json(data, {
    status,
    headers: { ...NO_STORE_HEADERS, ...(req ? corsHeadersFor(req) : {}) },
  });
  return res;
}

export function jsonError(error: string, status = 400, req?: NextRequest) {
  return NextResponse.json(
    { error },
    {
      status,
      headers: { ...NO_STORE_HEADERS, ...(req ? corsHeadersFor(req) : {}) },
    },
  );
}

export function extractSessionToken(req: NextRequest): string | undefined {
  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (/^[a-f0-9]{64}$/.test(token)) return token;
  }
  return req.cookies.get(SESSION_COOKIE)?.value;
}

export function verifyMutationRequest(
  req: NextRequest,
  maxBytes = 10000,
): NextResponse | null {
  const origin = req.headers.get("origin");
  const androidOrigin = isAndroidOrigin(origin);

  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    return jsonError("invalid", 403, req);
  }
  if (req.headers.get("sec-fetch-site") === "cross-site" && !androidOrigin) {
    return jsonError("invalid", 403, req);
  }
  if (
    origin &&
    !androidOrigin &&
    (!URL.canParse(origin) || new URL(origin).host !== req.headers.get("host"))
  ) {
    return jsonError("invalid", 403, req);
  }
  if (Number(req.headers.get("content-length")) > maxBytes) {
    return jsonError("invalid", 413, req);
  }
  return null;
}

export function verifyOriginOnly(req: NextRequest): NextResponse | null {
  const origin = req.headers.get("origin");
  const androidOrigin = isAndroidOrigin(origin);

  if (req.headers.get("sec-fetch-site") === "cross-site" && !androidOrigin) {
    return jsonError("invalid", 403, req);
  }
  if (
    origin &&
    !androidOrigin &&
    (!URL.canParse(origin) || new URL(origin).host !== req.headers.get("host"))
  ) {
    return jsonError("invalid", 403, req);
  }
  return null;
}

export function cookieOptions(req: NextRequest, maxAge: number) {
  return {
    sameSite: "lax" as const,
    httpOnly: true,
    path: "/",
    secure: req.nextUrl.protocol === "https:",
    maxAge,
  };
}

export function getAppOrigin(req: NextRequest): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured && URL.canParse(configured)) return configured.replace(/\/$/, "");
  const proto =
    req.headers.get("x-forwarded-proto") ||
    req.nextUrl.protocol.replace(":", "") ||
    "http";
  const host =
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    req.nextUrl.host;
  return `${proto}://${host}`;
}
