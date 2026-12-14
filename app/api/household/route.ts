import { NextRequest, NextResponse } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { dayInDhaka, operation } from "../../../lib/budget";
import { access } from "../../../lib/database";
export const runtime = "nodejs";
const request = z.object({
  version: z.number().int().min(0),
  date: z.iso.date(),
  action: operation,
});
const headers = { "Cache-Control": "private, no-store" };
const fail = (error: string, status = 400) =>
  NextResponse.json({ error }, { status, headers });
export async function POST(req: NextRequest) {
  if (
    !req.headers.get("content-type")?.startsWith("application/json") ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return fail("invalid", 403);
  const origin = req.headers.get("origin");
  if (
    origin &&
    (!URL.canParse(origin) || new URL(origin).host !== req.headers.get("host"))
  )
    return fail("invalid", 403);
  if (Number(req.headers.get("content-length")) > 10000)
    return fail("invalid", 413);
  const payload = await req.json().catch(() => null);
  const init = payload?.type === "open";
  const command = request.safeParse(payload);
  if (!init && !command.success) return fail("invalid");
  let token = req.cookies.get("daybreak")?.value;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    if (!init) return fail("expired", 401);
    token = randomBytes(32).toString("hex");
  }
  try {
    const data = await access(
      createHash("sha256").update(token).digest("hex"),
      dayInDhaka(),
      init ? undefined : command.data,
    );
    const response = NextResponse.json(data, { headers });
    if (init)
      response.cookies.set("daybreak", token, {
        sameSite: "lax",
        httpOnly: true,
        path: "/",
        secure: req.nextUrl.protocol === "https:",
        maxAge: 31536000,
      });
    return response;
  } catch (e) {
    const reason = e instanceof Error ? e.message : "unknown";
    if (
      ["stale", "duplicate", "funds", "invalid", "last", "name"].includes(
        reason,
      )
    )
      return fail(reason, 409);
    console.error(
      "Household database request failed",
      e instanceof Error ? e.name : "unknown",
    );
    return fail("database", 503);
  }
}
