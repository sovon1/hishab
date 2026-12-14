import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { dayInDhaka, operation } from "../../../lib/budget";
import { access } from "../../../lib/database";
import {
  getSessionContext,
  hashToken,
  syncHouseholdName,
} from "../../../lib/auth";
import { publishHousehold } from "../../../lib/events";
import { canPerformBudgetAction } from "../../../lib/permissions";
import {
  cookieOptions,
  corsHeadersFor,
  extractSessionToken,
  GUEST_COOKIE,
  jsonError,
  NO_STORE_HEADERS,
  optionsResponse,
  verifyMutationRequest,
} from "../../../lib/http";

export const runtime = "nodejs";

const requestSchema = z.object({
  version: z.number().int().min(0),
  date: z.iso.date(),
  action: operation,
});

export function OPTIONS(req: NextRequest) {
  return optionsResponse(req);
}

export async function POST(req: NextRequest) {
  const blocked = verifyMutationRequest(req, 10000);
  if (blocked) return blocked;

  const payload = await req.json().catch(() => null);
  const init = payload?.type === "open";
  const command = requestSchema.safeParse(payload);
  if (!init && !command.success) return jsonError("invalid", 400, req);

  const session = await getSessionContext(extractSessionToken(req));

  let owner: string;
  let guestToken: string | undefined;

  if (session) {
    owner = session.activeHouseholdId;
    if (!init && !canPerformBudgetAction(session.role, command.data!.action)) {
      return jsonError("forbidden", 403, req);
    }
  } else {
    let token = req.cookies.get(GUEST_COOKIE)?.value;
    if (!token || !/^[a-f0-9]{64}$/.test(token)) {
      if (!init) return jsonError("expired", 401, req);
      token = randomBytes(32).toString("hex");
    }
    guestToken = token;
    owner = hashToken(token);
  }

  try {
    const data = await access(
      owner,
      dayInDhaka(),
      init ? undefined : command.data,
    );

    if (
      session &&
      !init &&
      (command.data!.action.type === "plan" ||
        command.data!.action.type === "reset")
    ) {
      await syncHouseholdName(owner, data.en, data.bn).catch(() => {});
    }

    if (!init) {
      publishHousehold({
        householdId: owner,
        version: data.version,
        actorName: session?.user.name,
        actorUserId: session?.user.id,
        kind: "budget",
        at: Date.now(),
      });
    }

    const response = NextResponse.json(data, {
      headers: { ...NO_STORE_HEADERS, ...corsHeadersFor(req) },
    });
    if (init && guestToken) {
      response.cookies.set(GUEST_COOKIE, guestToken, cookieOptions(req, 31536000));
    }
    return response;
  } catch (e) {
    const reason = e instanceof Error ? e.message : "unknown";
    if (
      [
        "stale",
        "duplicate",
        "funds",
        "invalid",
        "last",
        "name",
        "in_use",
      ].includes(reason)
    )
      return jsonError(reason, 409, req);
    console.error(
      "Household database request failed",
      e instanceof Error ? e.name : "unknown",
    );
    return jsonError("database", 503, req);
  }
}
