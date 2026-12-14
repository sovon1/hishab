import { NextRequest } from "next/server";
import { getSessionContext, isGoogleOAuthConfigured } from "../../../../lib/auth";
import {
  extractSessionToken,
  jsonOk,
  optionsResponse,
} from "../../../../lib/http";

export const runtime = "nodejs";

export function OPTIONS(req: NextRequest) {
  return optionsResponse(req);
}

export async function GET(req: NextRequest) {
  const session = await getSessionContext(extractSessionToken(req));
  const googleEnabled = isGoogleOAuthConfigured();
  if (!session) {
    return jsonOk({ authenticated: false, googleEnabled }, 200, req);
  }
  return jsonOk(
    {
      authenticated: true,
      googleEnabled,
      user: session.user,
      activeHouseholdId: session.activeHouseholdId,
      role: session.role,
      memberId: session.memberId,
      households: session.households,
    },
    200,
    req,
  );
}
