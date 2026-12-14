import { NextRequest } from "next/server";
import { z } from "zod";
import { getSessionContext } from "../../../lib/auth";
import { dayInDhaka, insights, totals } from "../../../lib/budget";
import { access, listMonths } from "../../../lib/database";
import {
  corsHeadersFor,
  extractSessionToken,
  GUEST_COOKIE,
  jsonError,
  optionsResponse,
  verifyMutationRequest,
} from "../../../lib/http";
import { createHash } from "crypto";

export const runtime = "nodejs";
export const maxDuration = 30;

const MODEL = "gemini-3.5-flash-lite";

const advisorRequestSchema = z.object({
  message: z.string().trim().min(1).max(600),
  locale: z.enum(["en", "bn"]).default("en"),
  history: z
    .array(
      z.object({
        who: z.enum(["me", "them"]),
        text: z.string().max(1500),
      }),
    )
    .max(10)
    .optional(),
});

type AdvisorAction = "budgets" | "bills" | "insights" | "pdf";

function inferAction(userMsg: string, replyText: string): AdvisorAction | undefined {
  const q = userMsg.toLowerCase();
  if (/pdf|report|রিপোর্ট|পিডিএফ|export|statement/i.test(q)) return "pdf";
  if (/bill|rent|electricity|gas|বিল|ভাড়া|বিদ্যুৎ/i.test(q)) return "bills";
  if (/cut|save|over|limit|rebalance|transfer|বাজেট|খাত|সঞ্চয়|কমানো/i.test(q))
    return "budgets";
  if (/member|who spent|forecast|trend|month|সদস্য|মাস|তুলনা/i.test(q))
    return "insights";
  if (/rebalance|transfer|over budget/i.test(replyText)) return "budgets";
  return undefined;
}

export function OPTIONS(req: NextRequest) {
  return optionsResponse(req);
}

export async function POST(req: NextRequest) {
  const blocked = verifyMutationRequest(req, 32_000);
  if (blocked) return blocked;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return jsonError("extract_unavailable", 503, req);

  const session = await getSessionContext(extractSessionToken(req));
  const guest = req.cookies.get(GUEST_COOKIE)?.value;
  let householdKey: string | null = null;
  if (session) {
    householdKey = session.activeHouseholdId;
  } else if (guest && /^[a-f0-9]{64}$/.test(guest)) {
    householdKey = createHash("sha256").update(guest).digest("hex");
  }
  if (!householdKey) return jsonError("expired", 401, req);

  const parsed = advisorRequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("invalid", 400, req);

  const { message, locale, history = [] } = parsed.data;

  try {
    const today = dayInDhaka();
    const [budget, monthSummaries] = await Promise.all([
      access(householdKey, today),
      listMonths(householdKey).catch(() => []),
    ]);

    const t = totals(budget);
    const ins = insights(budget);
    const planned = Math.round((t.pool * t.day) / t.days);
    const paceDiff = planned - t.spent;
    const catMap = new Map(budget.categories.map((c) => [c.id, c]));
    const memMap = new Map(budget.members.map((m) => [m.id, m]));

    const categoriesBlock = t.cats
      .map(
        (c) =>
          `- ${c.en} (${c.bn}): spent ৳${c.used} / limit ৳${c.limit} (${c.left < 0 ? `OVER by ৳${-c.left}` : `৳${c.left} left`}, ${Math.round(c.pct * 100)}% used${c.runsOut < t.days && c.left > 0 ? `, may run out by day ${c.runsOut}` : ""})`,
      )
      .join("\n");

    const billsBlock = budget.bills
      .map(
        (r) =>
          `- ${r.en} (${r.bn}): ৳${r.amount}, ${r.paid ? "PAID" : "UNPAID"}${r.dueDay ? `, due day ${r.dueDay}` : ""}`,
      )
      .join("\n");

    const membersBlock = ins.byMember
      .map(
        (m) =>
          `- ${m.en} (${m.bn}): ৳${m.used} (${Math.round(m.pct * 100)}% of spending, ${m.count} entries)`,
      )
      .join("\n");

    const recentBlock = budget.rows
      .slice(0, 25)
      .map((r) => {
        const c = catMap.get(r.cat);
        const m = memMap.get(r.who);
        return `- ${r.date}: ${r.note || c?.en || "Expense"} — ৳${r.val} [${c?.en ?? r.cat}, by ${m?.en ?? r.who}${r.unexpected ? ", EMERGENCY" : ""}]`;
      })
      .join("\n");

    const priorMonthsBlock = monthSummaries
      .slice(0, 4)
      .map(
        (m) =>
          `- ${m.month}: spent ৳${m.spent} / pool ৳${m.pool} (income ৳${m.income}, savings ৳${m.savings}, ${m.count} entries)`,
      )
      .join("\n");

    const systemInstruction = [
      "You are Hishab Advisor — a calm, sharp, practical personal finance advisor built inside Hishab (হিসাব), a Bangladeshi family budget planner.",
      "Your job is to analyze the family's REAL live budget data below and give clear, genuinely helpful, grounded insights and actionable suggestions.",
      "",
      "STYLE RULES:",
      `- Reply in ${locale === "bn" ? "natural, warm Bangla (বাংলা) using ৳ Taka" : "crisp, warm English using ৳ Taka"}, OR match the user's language if they write in Bangla/English/Banglish.`,
      "- Keep answers concise (2–5 short sentences or at most 3 tight bullet points using plain '•' bullets — no markdown headings, no asterisks/bold syntax, no fluff).",
      "- Always cite exact Taka (৳) numbers from the VERIFIED HOUSEHOLD DATA below. NEVER invent transactions, categories, or amounts.",
      "- Give concrete, realistic advice suited to Bangladeshi families (bazar planning, transport, fixed bills, protecting savings goal, rebalancing over-budget categories).",
      "- If asked something unrelated to their finances, gently steer back to their household budget.",
      "",
      "VERIFIED HOUSEHOLD DATA (LIVE):",
      `Household: ${budget.en} (${budget.bn})`,
      `Date: ${budget.date} (Day ${t.day} of ${t.days}, ${t.leftDays} days remaining including today)`,
      `Monthly Income: ৳${budget.income}`,
      `Fixed Bills Total: ৳${t.bills} | Monthly Savings Target: ৳${budget.savings} | Reserved Upfront: ৳${t.reserved}`,
      `Spending Pool (Income - Bills - Savings): ৳${t.pool} (Unallocated: ৳${t.unallocated})`,
      `Total Spent This Month: ৳${t.spent} | Remaining Pool: ৳${t.remaining}`,
      `Spent Today: ৳${t.today} | Today's Safe Allowance: ৳${t.allowance} | Left Today: ৳${t.left}`,
      `Pace vs Plan: ${paceDiff < 0 ? `OVER pace by ৳${-paceDiff}` : `UNDER pace by ৳${paceDiff}`} (Daily Avg: ৳${ins.dailyAvg}/day)`,
      `Projected Month-End: ৳${ins.projectedSpent} spent (${ins.projectedRemaining < 0 ? `৳${-ins.projectedRemaining} over pool` : `৳${ins.projectedRemaining} remaining`})`,
      `Savings At Risk: ৳${ins.savingsAtRisk} (out of ৳${budget.savings} target)`,
      ins.rebalance
        ? `Best Rebalance Option: Move ৳${ins.rebalance.amount} from ${ins.rebalance.from.en} to cover ${ins.rebalance.to.en}`
        : "Rebalance: All categories currently within limits.",
      `Unexpected / Emergency Expenses: ৳${ins.unexpectedTotal} (${ins.unexpectedCount} items)`,
      "",
      "CATEGORIES:",
      categoriesBlock || "None",
      "",
      "FIXED BILLS:",
      billsBlock || "None",
      "",
      "SPENDING BY FAMILY MEMBER:",
      membersBlock || "No spending yet",
      "",
      "MONTHLY HISTORY:",
      priorMonthsBlock || "Current month only",
      "",
      "RECENT EXPENSES (newest first, up to 25):",
      recentBlock || "No expenses yet this month.",
    ].join("\n");

    const contents = [
      ...history.slice(-8).map((turn) => ({
        role: turn.who === "me" ? "user" : "model",
        parts: [{ text: turn.text }],
      })),
      { role: "user", parts: [{ text: message }] },
    ];

    const payload = JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents,
      generationConfig: {
        temperature: 0.45,
        maxOutputTokens: 420,
      },
    });

    let upstream: Response | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:streamGenerateContent?alt=sse`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: payload,
          signal: AbortSignal.timeout(25_000),
        },
      );
      if (res.ok && res.body) {
        upstream = res;
        break;
      }
      if ((res.status === 503 || res.status === 429) && attempt === 0) {
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      break;
    }

    if (!upstream || !upstream.body) {
      return jsonError("extract_failed", 502, req);
    }

    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const reader = upstream.body.getReader();

    const sseStream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let buffer = "";
        let fullText = "";
        const emit = (obj: Record<string, unknown>) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        };
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split(/\r?\n/);
            buffer = lines.pop() ?? "";
            for (const line of lines) {
              if (!line.startsWith("data:")) continue;
              const raw = line.slice(5).trim();
              if (!raw || raw === "[DONE]") continue;
              try {
                const chunk = JSON.parse(raw) as {
                  candidates?: Array<{
                    content?: { parts?: Array<{ text?: string }> };
                  }>;
                };
                const delta = chunk.candidates?.[0]?.content?.parts
                  ?.map((p) => p.text ?? "")
                  .join("");
                if (delta) {
                  fullText += delta;
                  emit({ delta });
                }
              } catch {
                // Ignore partial JSON frames
              }
            }
          }
          emit({ done: true, action: inferAction(message, fullText) });
          controller.close();
        } catch {
          emit({ done: true, error: "interrupted" });
          controller.close();
        }
      },
      cancel() {
        void reader.cancel();
      },
    });

    return new Response(sseStream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        ...corsHeadersFor(req),
      },
    });
  } catch (e) {
    console.error("Advisor failed:", e instanceof Error ? e.message.slice(0, 120) : "unknown");
    return jsonError("extract_failed", 502, req);
  }
}
