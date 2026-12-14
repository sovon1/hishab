import { NextRequest } from "next/server";
import { deleteSession } from "../../../../lib/auth";
import {
  cookieOptions,
  extractSessionToken,
  jsonOk,
  optionsResponse,
  SESSION_COOKIE,
  verifyOriginOnly,
} from "../../../../lib/http";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return optionsResponse(req);
}

export async function POST(req: NextRequest) {
  const blocked = verifyOriginOnly(req);
  if (blocked) return blocked;

  await deleteSession(extractSessionToken(req)).catch(() => {});
  const res = jsonOk({ ok: true }, 200, req);
  res.cookies.set(SESSION_COOKIE, "", cookieOptions(req, 0));
  return res;
}
