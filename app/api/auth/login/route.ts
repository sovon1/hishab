import { NextRequest } from "next/server";
import { z } from "zod";
import { dayInDhaka } from "../../../../lib/budget";
import { loginUser } from "../../../../lib/auth";
import { publishHousehold } from "../../../../lib/events";
import {
  cookieOptions,
  isAndroidClient,
  jsonError,
  jsonOk,
  optionsResponse,
  SESSION_COOKIE,
  verifyMutationRequest,
} from "../../../../lib/http";

export const runtime = "nodejs";

const loginSchema = z.object({
  email: z.email().max(120),
  password: z.string().min(1).max(128),
  inviteCode: z.string().trim().max(32).optional(),
});

export function OPTIONS(req: NextRequest) {
  return optionsResponse(req);
}

export async function POST(req: NextRequest) {
  const blocked = verifyMutationRequest(req, 4096);
  if (blocked) return blocked;

  const parsed = loginSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("invalid", 400, req);

  try {
    const { sessionToken, context } = await loginUser({
      email: parsed.data.email,
      password: parsed.data.password,
      date: dayInDhaka(),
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
    const reason = e instanceof Error ? e.message : "database";
    if (reason === "bad_credentials")
      return jsonError("bad_credentials", 401, req);
    if (
      [
        "invite_invalid",
        "invite_revoked",
        "invite_expired",
        "invite_used",
      ].includes(reason)
    )
      return jsonError(reason, 400, req);
    console.error("Login failed", e instanceof Error ? e.name : "unknown");
    return jsonError("database", 503, req);
  }
}
