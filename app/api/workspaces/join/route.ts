import { NextRequest } from "next/server";
import { z } from "zod";
import { dayInDhaka } from "../../../../lib/budget";
import {
  getSessionContext,
  joinHouseholdByInvite,
  listWorkspaceDetails,
} from "../../../../lib/auth";
import { publishHousehold } from "../../../../lib/events";
import {
  extractSessionToken,
  jsonError,
  jsonOk,
  optionsResponse,
  verifyMutationRequest,
} from "../../../../lib/http";

export const runtime = "nodejs";

const joinSchema = z.object({
  code: z.string().trim().min(4).max(32),
});

export function OPTIONS(req: NextRequest) {
  return optionsResponse(req);
}

export async function POST(req: NextRequest) {
  const blocked = verifyMutationRequest(req, 2048);
  if (blocked) return blocked;

  const sessionToken = extractSessionToken(req);
  const session = await getSessionContext(sessionToken);
  if (!session) return jsonError("unauthorized", 401, req);

  const parsed = joinSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("invalid", 400, req);

  try {
    const joined = await joinHouseholdByInvite({
      userId: session.user.id,
      userName: session.user.name,
      tokenHash: session.tokenHash,
      code: parsed.data.code,
      date: dayInDhaka(),
    });

    if (joined.joined) {
      publishHousehold({
        householdId: joined.householdId,
        version: joined.version,
        actorName: session.user.name,
        actorUserId: session.user.id,
        kind: "workspace",
        at: Date.now(),
      });
    }

    const updated = await getSessionContext(sessionToken);
    if (!updated) return jsonError("unauthorized", 401, req);
    const details = await listWorkspaceDetails(
      updated.user.id,
      updated.activeHouseholdId,
    );
    return jsonOk(
      {
        activeHouseholdId: updated.activeHouseholdId,
        role: details.role,
        memberId: updated.memberId,
        households: updated.households,
        members: details.members,
        invites: details.invites,
      },
      200,
      req,
    );
  } catch (e) {
    const reason = e instanceof Error ? e.message : "database";
    if (
      [
        "invite_invalid",
        "invite_revoked",
        "invite_expired",
        "invite_used",
      ].includes(reason)
    )
      return jsonError(reason, 400, req);
    return jsonError("database", 503, req);
  }
}
