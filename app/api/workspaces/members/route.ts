import { NextRequest } from "next/server";
import { z } from "zod";
import {
  getSessionContext,
  listWorkspaceDetails,
  removeWorkspaceMember,
  updateWorkspaceMember,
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

const updateSchema = z.object({
  userId: z.string().trim().min(1).max(64),
  role: z.enum(["owner", "parent", "member"]).optional(),
  memberId: z.string().trim().max(48).nullable().optional(),
});

const deleteSchema = z.object({
  userId: z.string().trim().min(1).max(64),
});

export function OPTIONS(req: NextRequest) {
  return optionsResponse(req);
}

export async function PATCH(req: NextRequest) {
  const blocked = verifyMutationRequest(req, 2048);
  if (blocked) return blocked;

  const sessionToken = extractSessionToken(req);
  const session = await getSessionContext(sessionToken);
  if (!session) return jsonError("unauthorized", 401, req);

  const parsed = updateSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("invalid", 400, req);

  try {
    await updateWorkspaceMember({
      actorUserId: session.user.id,
      householdId: session.activeHouseholdId,
      targetUserId: parsed.data.userId,
      role: parsed.data.role,
      memberId: parsed.data.memberId,
    });

    publishHousehold({
      householdId: session.activeHouseholdId,
      version: Date.now(),
      actorName: session.user.name,
      actorUserId: session.user.id,
      kind: "workspace",
      at: Date.now(),
    });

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
    if (reason === "forbidden") return jsonError("forbidden", 403, req);
    if (reason === "last_owner") return jsonError("last_owner", 409, req);
    if (reason === "invalid") return jsonError("invalid", 400, req);
    return jsonError("database", 503, req);
  }
}

export async function DELETE(req: NextRequest) {
  const blocked = verifyMutationRequest(req, 2048);
  if (blocked) return blocked;

  const sessionToken = extractSessionToken(req);
  const session = await getSessionContext(sessionToken);
  if (!session) return jsonError("unauthorized", 401, req);

  const parsed = deleteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("invalid", 400, req);

  try {
    const targetHousehold = session.activeHouseholdId;
    await removeWorkspaceMember({
      actorUserId: session.user.id,
      householdId: targetHousehold,
      targetUserId: parsed.data.userId,
    });

    publishHousehold({
      householdId: targetHousehold,
      version: Date.now(),
      actorName: session.user.name,
      actorUserId: session.user.id,
      kind: "workspace",
      at: Date.now(),
    });

    const updated = await getSessionContext(sessionToken);
    if (!updated) {
      return jsonOk({ leftAll: true }, 200, req);
    }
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
    if (reason === "forbidden") return jsonError("forbidden", 403, req);
    if (reason === "last_owner") return jsonError("last_owner", 409, req);
    if (reason === "invalid") return jsonError("invalid", 400, req);
    return jsonError("database", 503, req);
  }
}
