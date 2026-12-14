import { NextRequest } from "next/server";
import { z } from "zod";
import { dayInDhaka } from "../../../../lib/budget";
import { hashToken, registerUser } from "../../../../lib/auth";
import { publishHousehold } from "../../../../lib/events";
import {
  cookieOptions,
  GUEST_COOKIE,
  isAndroidClient,
  jsonError,
  jsonOk,
  optionsResponse,
  SESSION_COOKIE,
  verifyMutationRequest,
} from "../../../../lib/http";

export const runtime = "nodejs";

const registerSchema = z.object({
  name: z.string().trim().min(1).max(32),
  email: z.email().max(120),
  password: z.string().min(8).max(128),
  inviteCode: z.string().trim().max(32).optional(),
});

export function OPTIONS(req: NextRequest) {
  return optionsResponse(req);
}

export async function POST(req: NextRequest) {
  const blocked = verifyMutationRequest(req, 4096);
  if (blocked) return blocked;

  const parsed = registerSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("invalid", 400, req);

  const guestRaw = req.cookies.get(GUEST_COOKIE)?.value;
  const guestOwner =
    guestRaw && /^[a-f0-9]{64}$/.test(guestRaw) ? hashToken(guestRaw) : undefined;

  try {
    const { sessionToken, context } = await registerUser({
      email: parsed.data.email,
      password: parsed.data.password,
      name: parsed.data.name,
      date: dayInDhaka(),
      guestOwner,
      inviteCode: parsed.data.inviteCode || undefined,
    });

    if (parsed.data.inviteCode) {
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
      201,
      req,
    );
    res.cookies.set(
      SESSION_COOKIE,
      sessionToken,
      cookieOptions(req, 30 * 24 * 60 * 60),
    );
    return res;
  } catch (e) {
    const reason = e instanceof Error ? e.message : "database";
    if (reason === "email_taken") return jsonError("email_taken", 409, req);
    if (
      [
        "invite_invalid",
        "invite_revoked",
        "invite_expired",
        "invite_used",
      ].includes(reason)
    )
      return jsonError(reason, 400, req);
    console.error("Register failed", e instanceof Error ? e.name : "unknown");
    return jsonError("database", 503, req);
  }
}
