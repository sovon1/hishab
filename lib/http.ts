import { NextRequest, NextResponse } from "next/server";

export const NO_STORE_HEADERS = { "Cache-Control": "private, no-store" };
export const SESSION_COOKIE = "daybreak_session";
export const GUEST_COOKIE = "daybreak";
export const OAUTH_COOKIE = "daybreak_oauth";

export function jsonOk<T>(data: T, status = 200) {
  return NextResponse.json(data, { status, headers: NO_STORE_HEADERS });
}

export function jsonError(error: string, status = 400) {
  return NextResponse.json({ error }, { status, headers: NO_STORE_HEADERS });
}

export function verifyMutationRequest(
  req: NextRequest,
  maxBytes = 10000,
): NextResponse | null {
  if (
    !req.headers.get("content-type")?.startsWith("application/json") ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return jsonError("invalid", 403);
  const origin = req.headers.get("origin");
  if (
    origin &&
    (!URL.canParse(origin) || new URL(origin).host !== req.headers.get("host"))
  )
    return jsonError("invalid", 403);
  if (Number(req.headers.get("content-length")) > maxBytes)
    return jsonError("invalid", 413);
  return null;
}

export function verifyOriginOnly(req: NextRequest): NextResponse | null {
  if (req.headers.get("sec-fetch-site") === "cross-site")
    return jsonError("invalid", 403);
  const origin = req.headers.get("origin");
  if (
    origin &&
    (!URL.canParse(origin) || new URL(origin).host !== req.headers.get("host"))
  )
    return jsonError("invalid", 403);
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
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || req.nextUrl.host;
  return `${proto}://${host}`;
}
