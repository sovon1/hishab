import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { isGoogleOAuthConfigured, normalizeInviteCode } from "../../../../lib/auth";
import { cookieOptions, getAppOrigin, OAUTH_COOKIE } from "../../../../lib/http";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const origin = getAppOrigin(req);
  if (!isGoogleOAuthConfigured()) {
    return NextResponse.redirect(new URL("/?auth_error=google_unconfigured", origin));
  }

  const state = randomBytes(24).toString("base64url");
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const invite = normalizeInviteCode(req.nextUrl.searchParams.get("invite") || "");

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!.trim());
  authUrl.searchParams.set("redirect_uri", `${origin}/api/auth/google/callback`);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("prompt", "select_account");

  const res = NextResponse.redirect(authUrl);
  res.cookies.set(
    OAUTH_COOKIE,
    JSON.stringify({ state, verifier, invite: invite || undefined }),
    cookieOptions(req, 600),
  );
  return res;
}
