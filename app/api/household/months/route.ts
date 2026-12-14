import { NextRequest } from "next/server";
import { getMonthBudget, listMonths } from "../../../../lib/database";
import { getSessionContext, hashToken } from "../../../../lib/auth";
import {
  extractSessionToken,
  GUEST_COOKIE,
  jsonError,
  jsonOk,
  optionsResponse,
} from "../../../../lib/http";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return optionsResponse(req);
}

export async function GET(req: NextRequest) {
  const session = await getSessionContext(extractSessionToken(req));
  let owner: string | null = null;
  if (session) {
    owner = session.activeHouseholdId;
  } else {
    const guest = req.cookies.get(GUEST_COOKIE)?.value;
    if (guest && /^[a-f0-9]{64}$/.test(guest)) {
      owner = hashToken(guest);
    }
  }
  if (!owner) return jsonError("expired", 401, req);

  const monthParam = req.nextUrl.searchParams.get("month");
  try {
    if (monthParam) {
      const budget = await getMonthBudget(owner, monthParam);
      if (!budget) return jsonError("invalid", 404, req);
      return jsonOk({ budget }, 200, req);
    }
    const months = await listMonths(owner);
    return jsonOk({ months }, 200, req);
  } catch {
    return jsonError("database", 503, req);
  }
}
