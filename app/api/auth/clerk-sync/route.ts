import { NextRequest } from "next/server";
import { auth, currentUser } from "@clerk/nextjs/server";
import { z } from "zod";
import { dayInDhaka } from "../../../../lib/budget";
import { hashToken, upsertGoogleUser } from "../../../../lib/auth";
import { publishHousehold } from "../../../../lib/events";
import {
  cookieOptions,
  GUEST_COOKIE,
  isAndroidClient,
  jsonError,
  jsonOk,
  SESSION_COOKIE,
  verifyMutationRequest,
} from "../../../../lib/http";

export const runtime = "nodejs";

const bodySchema = z.object({
  inviteCode: z.string().trim().max(32).optional(),
});

export async function POST(req: NextRequest) {
  const blocked = verifyMutationRequest(req, 2048);
  if (blocked) return blocked;

  const { userId } = await auth();
  if (!userId) return jsonError("unauthorized", 401, req);

  const user = await currentUser();
  if (!user) return jsonError("unauthorized", 401, req);

  const primaryEmail =
    user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)
      ?.emailAddress || user.emailAddresses[0]?.emailAddress;
  if (!primaryEmail) return jsonError("google_unverified", 400, req);

  const rawBody = await req.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(rawBody);
  const inviteCode = parsed.success ? parsed.data.inviteCode : undefined;

  const guestRaw = req.cookies.get(GUEST_COOKIE)?.value;
  const guestOwner =
    guestRaw && /^[a-f0-9]{64}$/.test(guestRaw) ? hashToken(guestRaw) : undefined;

  const displayName =
    [user.firstName, user.lastName].filter(Boolean).join(" ").trim() ||
    user.username ||
    primaryEmail.split("@")[0];

  try {
    const { sessionToken, context } = await upsertGoogleUser({
      googleId: `clerk:${userId}`,
      email: primaryEmail,
      name: displayName,
      avatarUrl: user.imageUrl || null,
      date: dayInDhaka(),
      guestOwner,
      inviteCode: inviteCode || undefined,
    });

    if (inviteCode) {
      publishHousehold({
        householdId: context.activeHouseholdId,
        version: Date.now(),
        actorName: context.user.name,
        actorUserId: context.user.id,
        kind: "workspace",
        at: Date.now(),
      });
    }

    const res = jsonOk(
      {
        authenticated: true,
        user: context.user,
        activeHouseholdId: context.activeHouseholdId,
        role: context.role,
        memberId: context.memberId,
        households: context.households,
        ...(isAndroidClient(req) ? { sessionToken } : {}),
      },
      200,
      req,
    );
    res.cookies.set(
      SESSION_COOKIE,
      sessionToken,
      cookieOptions(req, 30 * 24 * 60 * 60),
    );
    return res;
  } catch (e) {
    console.error("Clerk sync failed", e instanceof Error ? e.name : "unknown");
    return jsonError("database", 503, req);
  }
}
