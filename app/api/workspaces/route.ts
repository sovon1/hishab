import { NextRequest } from "next/server";
import { z } from "zod";
import { dayInDhaka } from "../../../lib/budget";
import {
  createHousehold,
  getSessionContext,
  listWorkspaceDetails,
  switchActiveHousehold,
} from "../../../lib/auth";
import {
  extractSessionToken,
  jsonError,
  jsonOk,
  optionsResponse,
  verifyMutationRequest,
} from "../../../lib/http";

export const runtime = "nodejs";

const actionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    nameEn: z.string().trim().min(1).max(32),
    nameBn: z.string().trim().max(32).optional(),
    demo: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("switch"),
    householdId: z.string().trim().min(1).max(80),
  }),
]);

export function OPTIONS(req: NextRequest) {
  return optionsResponse(req);
}

export async function GET(req: NextRequest) {
  const session = await getSessionContext(extractSessionToken(req));
  if (!session) return jsonError("unauthorized", 401, req);
  try {
    const details = await listWorkspaceDetails(
      session.user.id,
      session.activeHouseholdId,
    );
    return jsonOk(
      {
        activeHouseholdId: session.activeHouseholdId,
        role: details.role,
        memberId: session.memberId,
        households: session.households,
        members: details.members,
        invites: details.invites,
      },
      200,
      req,
    );
  } catch (e) {
    const reason = e instanceof Error ? e.message : "database";
    if (reason === "forbidden") return jsonError("forbidden", 403, req);
    return jsonError("database", 503, req);
  }
}

export async function POST(req: NextRequest) {
  const blocked = verifyMutationRequest(req, 4096);
  if (blocked) return blocked;

  const sessionToken = extractSessionToken(req);
  const session = await getSessionContext(sessionToken);
  if (!session) return jsonError("unauthorized", 401, req);

  const parsed = actionSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("invalid", 400, req);

  try {
    if (parsed.data.action === "create") {
      await createHousehold({
        userId: session.user.id,
        userName: session.user.name,
        tokenHash: session.tokenHash,
        nameEn: parsed.data.nameEn,
        nameBn: parsed.data.nameBn || parsed.data.nameEn,
        date: dayInDhaka(),
        demo: parsed.data.demo ?? false,
      });
    } else {
      await switchActiveHousehold(
        session.user.id,
        session.tokenHash,
        parsed.data.householdId,
      );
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
    if (reason === "forbidden") return jsonError("forbidden", 403, req);
    return jsonError("database", 503, req);
  }
}
