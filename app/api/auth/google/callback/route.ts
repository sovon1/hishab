import { NextRequest, NextResponse } from "next/server";
import { dayInDhaka } from "../../../../../lib/budget";
import {
  hashToken,
  isGoogleOAuthConfigured,
  upsertGoogleUser,
} from "../../../../../lib/auth";
import { publishHousehold } from "../../../../../lib/events";
import {
  cookieOptions,
  getAppOrigin,
  GUEST_COOKIE,
  OAUTH_COOKIE,
  SESSION_COOKIE,
} from "../../../../../lib/http";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const origin = getAppOrigin(req);
  const failRedirect = (reason: string) => {
    const res = NextResponse.redirect(
      new URL(`/?auth_error=${encodeURIComponent(reason)}`, origin),
    );
    res.cookies.set(OAUTH_COOKIE, "", cookieOptions(req, 0));
    return res;
  };

  if (!isGoogleOAuthConfigured()) return failRedirect("google_unconfigured");

  const errorParam = req.nextUrl.searchParams.get("error");
  if (errorParam) return failRedirect("google_cancelled");

  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const rawCookie = req.cookies.get(OAUTH_COOKIE)?.value;
  if (!code || !state || !rawCookie) return failRedirect("google_failed");

  let stored: { state?: string; verifier?: string; invite?: string };
  try {
    stored = JSON.parse(rawCookie);
  } catch {
    return failRedirect("google_failed");
  }
  if (!stored.state || stored.state !== state || !stored.verifier) {
    return failRedirect("google_failed");
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: `${origin}/api/auth/google/callback`,
        grant_type: "authorization_code",
        code_verifier: stored.verifier,
      }),
    });
    if (!tokenRes.ok) return failRedirect("google_failed");
    const tokens = (await tokenRes.json()) as { access_token?: string };
    if (!tokens.access_token) return failRedirect("google_failed");

    const profileRes = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      },
    );
    if (!profileRes.ok) return failRedirect("google_failed");
    const profile = (await profileRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };
    if (!profile.sub || !profile.email || profile.email_verified === false) {
      return failRedirect("google_unverified");
    }

    const guestRaw = req.cookies.get(GUEST_COOKIE)?.value;
    const guestOwner =
      guestRaw && /^[a-f0-9]{64}$/.test(guestRaw)
        ? hashToken(guestRaw)
        : undefined;

    const { sessionToken, context } = await upsertGoogleUser({
      googleId: profile.sub,
      email: profile.email,
      name: profile.name || profile.email.split("@")[0],
      avatarUrl: profile.picture || null,
      date: dayInDhaka(),
      guestOwner,
      inviteCode: stored.invite,
    });

    if (stored.invite) {
      publishHousehold({
        householdId: context.activeHouseholdId,
        version: Date.now(),
        actorName: context.user.name,
        actorUserId: context.user.id,
        kind: "workspace",
        at: Date.now(),
      });
    }

    const res = NextResponse.redirect(new URL("/", origin));
    res.cookies.set(OAUTH_COOKIE, "", cookieOptions(req, 0));
    res.cookies.set(
      SESSION_COOKIE,
      sessionToken,
      cookieOptions(req, 30 * 24 * 60 * 60),
    );
    return res;
  } catch (e) {
    console.error("Google OAuth failed", e instanceof Error ? e.name : "unknown");
    return failRedirect("google_failed");
  }
}
