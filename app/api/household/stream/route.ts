import { NextRequest } from "next/server";
import { dayInDhaka } from "../../../../lib/budget";
import { getPlanVersion } from "../../../../lib/database";
import { getSessionContext, hashToken } from "../../../../lib/auth";
import { subscribeHousehold } from "../../../../lib/events";
import {
  corsHeadersFor,
  extractSessionToken,
  GUEST_COOKIE,
  jsonError,
  optionsResponse,
} from "../../../../lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS(req: NextRequest) {
  return optionsResponse(req);
}

export async function GET(req: NextRequest) {
  const session = await getSessionContext(extractSessionToken(req));
  let householdId: string | null = null;
  const userId = session?.user.id;

  if (session) {
    householdId = session.activeHouseholdId;
  } else {
    const guest = req.cookies.get(GUEST_COOKIE)?.value;
    if (guest && /^[a-f0-9]{64}$/.test(guest)) {
      householdId = hashToken(guest);
    }
  }

  if (!householdId) {
    return jsonError("expired", 401, req);
  }

  const encoder = new TextEncoder();
  let lastKnownVersion = await getPlanVersion(householdId, dayInDhaka()).catch(
    () => -1,
  );
  const targetHousehold = householdId;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (event: string, data: unknown) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
          );
        } catch {
          closed = true;
        }
      };

      try {
        controller.enqueue(encoder.encode("retry: 2000\n\n"));
      } catch {
        closed = true;
      }

      const comment = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: ${text}\n\n`));
        } catch {
          closed = true;
        }
      };

      send("connected", {
        householdId: targetHousehold,
        version: lastKnownVersion,
        at: Date.now(),
      });

      const unsubscribe = subscribeHousehold(targetHousehold, (ev) => {
        if (ev.kind === "budget" && ev.version > lastKnownVersion) {
          lastKnownVersion = ev.version;
        }
        send("sync", {
          version: ev.version,
          kind: ev.kind,
          actorName: ev.actorName ?? null,
          self: Boolean(userId && ev.actorUserId && ev.actorUserId === userId),
          at: ev.at,
        });
      });

      const pollTimer = setInterval(async () => {
        if (closed) return;
        try {
          const latest = await getPlanVersion(targetHousehold, dayInDhaka());
          if (latest > lastKnownVersion) {
            lastKnownVersion = latest;
            send("sync", {
              version: latest,
              kind: "budget",
              actorName: null,
              self: false,
              at: Date.now(),
            });
          }
        } catch {
          // Transient DB hiccup; keep stream open.
        }
      }, 3000);

      const pingTimer = setInterval(() => {
        comment("ping");
      }, 15000);

      // Gracefully close before Vercel's 60s function timeout; clients reconnect seamlessly.
      const maxLifeTimer = setTimeout(() => {
        cleanup();
      }, 50000);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(pollTimer);
        clearInterval(pingTimer);
        clearTimeout(maxLifeTimer);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // Already closed.
        }
      };

      req.signal.addEventListener("abort", cleanup);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      ...corsHeadersFor(req),
    },
  });
}
