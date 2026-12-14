import { NextRequest } from "next/server";
import { z } from "zod";
import {
  createInvite,
  getSessionContext,
  previewInvite,
  revokeInvite,
} from "../../../../lib/auth";
import {
  extractSessionToken,
  jsonError,
  jsonOk,
  optionsResponse,
  verifyMutationRequest,
} from "../../../../lib/http";

export const runtime = "nodejs";

const createInviteSchema = z.object({
  role: z.enum(["parent", "member"]),
  ttlDays: z.number().int().min(1).max(30).optional(),
  maxUses: z.number().int().min(1).max(50).optional(),
});

const revokeInviteSchema = z.object({
  code: z.string().trim().min(4).max(32),
});

export function OPTIONS(req: NextRequest) {
  return optionsResponse(req);
}

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code") || "";
  try {
    const info = await previewInvite(code);
    return jsonOk(info, 200, req);
  } catch (e) {
    const reason = e instanceof Error ? e.message : "invite_invalid";
    if (
      [
        "invite_invalid",
        "invite_revoked",
        "invite_expired",
        "invite_used",
      ].includes(reason)
    )
      return jsonError(reason, 404, req);
    return jsonError("database", 503, req);
  }
}

export async function POST(req: NextRequest) {
  const blocked = verifyMutationRequest(req, 2048);
  if (blocked) return blocked;

  const session = await getSessionContext(extractSessionToken(req));
  if (!session) return jsonError("unauthorized", 401, req);

  const parsed = createInviteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("invalid", 400, req);

  try {
    const invite = await createInvite({
      userId: session.user.id,
      householdId: session.activeHouseholdId,
      role: parsed.data.role,
      ttlDays: parsed.data.ttlDays,
      maxUses: parsed.data.maxUses,
    });
    return jsonOk({ invite }, 201, req);
  } catch (e) {
    const reason = e instanceof Error ? e.message : "database";
    if (reason === "forbidden") return jsonError("forbidden", 403, req);
    return jsonError("database", 503, req);
  }
}

export async function DELETE(req: NextRequest) {
  const blocked = verifyMutationRequest(req, 2048);
  if (blocked) return blocked;

  const session = await getSessionContext(extractSessionToken(req));
  if (!session) return jsonError("unauthorized", 401, req);

  const parsed = revokeInviteSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("invalid", 400, req);

  try {
    await revokeInvite(
      session.user.id,
      session.activeHouseholdId,
      parsed.data.code,
    );
    return jsonOk({ ok: true }, 200, req);
  } catch (e) {
    const reason = e instanceof Error ? e.message : "database";
    if (reason === "forbidden") return jsonError("forbidden", 403, req);
    return jsonError("database", 503, req);
  }
}
