import { NextRequest } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { getSessionContext } from "../../../lib/auth";
import {
  extractSessionToken,
  GUEST_COOKIE,
  jsonError,
  jsonOk,
  optionsResponse,
  verifyMutationRequest,
} from "../../../lib/http";

export const runtime = "nodejs";
export const maxDuration = 30;

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/gif",
]);

const ALLOWED_AUDIO_MIMES = new Set([
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
  "audio/mp4",
  "audio/mpeg",
  "audio/ogg",
  "audio/aac",
  "audio/x-m4a",
  "audio/flac",
  "audio/3gpp",
]);

const labelItem = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]{1,48}$/),
  en: z.string().trim().min(1).max(32),
  bn: z.string().trim().min(1).max(32),
});

const requestSchema = z.object({
  kind: z.enum(["image", "audio", "text"]),
  mimeType: z.string().trim().min(3).max(64).optional(),
  data: z.string().min(16).max(6_500_000).optional(),
  text: z.string().trim().min(1).max(600).optional(),
  locale: z.enum(["en", "bn"]).default("en"),
  categories: z.array(labelItem).min(1).max(30),
  members: z.array(labelItem).min(1).max(30),
});

const modelOutputSchema = z.object({
  items: z
    .array(
      z.object({
        note: z.string().trim().max(100),
        val: z.coerce.number().finite().positive(),
        cat: z.string().trim().max(48),
        who: z.string().trim().max(48).optional(),
        unexpected: z.boolean().optional(),
      }),
    )
    .max(20),
});

const RESPONSE_FORMAT = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          note: { type: "string" },
          val: { type: "integer" },
          cat: { type: "string" },
          who: { type: "string" },
          unexpected: { type: "boolean" },
        },
        required: ["note", "val", "cat"],
      },
    },
  },
  required: ["items"],
};

export function OPTIONS(req: NextRequest) {
  return optionsResponse(req);
}

function isRetryableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const status = (err as { status?: number }).status;
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = String((err as { message?: string }).message || "");
  return /503|429|high demand|overloaded|unavailable|timeout/i.test(msg);
}

export async function POST(req: NextRequest) {
  const blocked = verifyMutationRequest(req, 7_000_000);
  if (blocked) return blocked;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return jsonError("extract_unavailable", 503, req);

  const session = await getSessionContext(extractSessionToken(req));
  const guest = req.cookies.get(GUEST_COOKIE)?.value;
  if (!session && (!guest || !/^[a-f0-9]{64}$/.test(guest))) {
    return jsonError("expired", 401, req);
  }

  const parsed = requestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return jsonError("invalid", 400, req);

  const { kind, data, text, locale, categories, members } = parsed.data;
  let baseMime = (parsed.data.mimeType || "").split(";")[0].trim().toLowerCase();
  if (baseMime === "image/jpg") baseMime = "image/jpeg";

  if (kind === "text") {
    if (!text) return jsonError("invalid", 400, req);
  } else {
    if (!data || !baseMime) return jsonError("invalid", 400, req);
    const allowed =
      kind === "image"
        ? ALLOWED_IMAGE_MIMES.has(baseMime)
        : ALLOWED_AUDIO_MIMES.has(baseMime);
    if (!allowed) return jsonError("invalid", 400, req);
  }

  const catList = categories
    .map((c) => `${c.id} (${c.en} / ${c.bn})`)
    .join(", ");
  const memberList = members
    .map((m) => `${m.id} (${m.en} / ${m.bn})`)
    .join(", ");

  const instruction = [
    "You carefully reason about and extract structured household expenses for a Bangladeshi family budgeting app (currency: BDT / Taka).",
    kind === "image"
      ? "Input is a photo of a handwritten bazar/grocery list, notebook page, cash memo, shop receipt, or bill (in Bangla, English, or Banglish). Read handwriting patiently even if angled, faint, or informal."
      : "Input is natural spoken or typed household spending (in Bangla, English, or Banglish). Reason through the sentence to split distinct expenses and compute exact totals.",
    `Valid category IDs: ${catList}.`,
    `Valid member IDs: ${memberList}.`,
    "Reasoning rules:",
    "- Extract every distinct expense item with its exact whole-number Taka amount (integer > 0).",
    "- Do arithmetic accurately: e.g. '2 kg onion at 80' -> 160; 'rickshaw 50 each way / jawa asha 50 kore' -> 100; 'gave 500 got 120 change' -> 380; '3 × 40' -> 120.",
    "- Convert Bangla digits (০-৯) and spoken Bangla numbers (দেড়শ=150, আড়াইশো=250, সাড়ে তিনশো=350, চারশো=400, পাঁচশো=500, দেড় হাজার=1500, এক হাজার=1000, etc.) to exact integers.",
    "- For receipts/lists that show BOTH line items AND a grand total/subtotal/mot (মোট), return ONLY the individual line items (do not duplicate the grand total). If only a grand total is readable, return that single total with the shop or purpose as note.",
    `- Write a clean, concise, human-friendly item note in ${locale === "bn" ? "Bangla" : "English"} (1–4 words, max 36 chars, NO filler like 'I bought' or 'spent on', NO digits, periods, or hyphens). Example: 'Hilsa fish', 'Rickshaw fare', 'Napa medicine', 'Doctor visit'.`,
    "- Choose the single best matching category ID from the valid list using meaning (including any custom categories). Only use 'other' if none of the categories fit.",
    "- Set 'who' to a valid member ID if a family member is clearly mentioned (e.g. Amma/Mom/মা, Abba/Dad/বাবা, or a member's name); otherwise omit 'who'.",
    "- Set 'unexpected': true only for clearly unplanned/urgent expenses (sudden medicine, hospital/doctor visit, emergency repair, sudden guest).",
    '- Return {"items": []} ONLY if there is genuinely no expense or amount present.',
  ].join("\n");

  const input =
    kind === "text"
      ? [{ type: "text" as const, text: `${instruction}\n\nUser input: ${text}` }]
      : [
          { type: "text" as const, text: instruction },
          kind === "image"
            ? { type: "image" as const, data: data!, mime_type: baseMime }
            : { type: "audio" as const, data: data!, mime_type: baseMime },
        ];

  // Free-tier attempts: prefer "low" reasoning for handwriting & spoken math,
  // with fast automatic retry + minimal fallback on transient 503 high-demand spikes.
  const attempts: Array<{ model: string; level: "low" | "minimal" }> = [
    { model: "gemini-3.5-flash-lite", level: "low" },
    { model: "gemini-3.5-flash-lite", level: "minimal" },
    { model: "gemini-3.5-flash-lite", level: "minimal" },
  ];

  const ai = new GoogleGenAI({ apiKey });
  let rawText = "";
  let lastError: unknown = null;

  for (let i = 0; i < attempts.length; i++) {
    const { model, level } = attempts[i];
    try {
      const interaction = await ai.interactions.create({
        model,
        input,
        store: false,
        generation_config: { thinking_level: level },
        response_format: RESPONSE_FORMAT,
      });
      rawText = interaction.output_text?.trim() || "";
      lastError = null;
      break;
    } catch (e) {
      lastError = e;
      const status =
        e && typeof e === "object" && "status" in e
          ? (e as { status?: number }).status
          : undefined;
      console.error(
        `Expense extract attempt ${i + 1} (${model}/${level}) failed:`,
        status ?? "unknown",
        e instanceof Error ? e.message.slice(0, 140) : "unknown",
      );
      if (!isRetryableError(e) || i === attempts.length - 1) break;
      await new Promise((r) => setTimeout(r, 450 * (i + 1)));
    }
  }

  if (lastError) {
    return jsonError("extract_failed", 502, req);
  }

  try {
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    const decoded = jsonMatch ? JSON.parse(jsonMatch[0]) : { items: [] };
    const validated = modelOutputSchema.safeParse(decoded);
    if (!validated.success) {
      return jsonOk({ items: [] }, 200, req);
    }

    const resolveCat = (raw: string): string => {
      const low = raw.trim().toLowerCase();
      const match = categories.find(
        (c) =>
          c.id.toLowerCase() === low ||
          c.en.toLowerCase() === low ||
          c.bn === raw.trim() ||
          c.en.toLowerCase().includes(low) ||
          low.includes(c.en.toLowerCase()),
      );
      if (match) return match.id;
      return categories.find((c) => c.id === "other")?.id ?? categories[0].id;
    };

    const resolveMember = (raw?: string): string | undefined => {
      if (!raw) return undefined;
      const low = raw.trim().toLowerCase();
      return members.find(
        (m) =>
          m.id.toLowerCase() === low ||
          m.en.toLowerCase() === low ||
          m.bn === raw.trim() ||
          m.en.toLowerCase().includes(low) ||
          low.includes(m.en.toLowerCase()),
      )?.id;
    };

    const items = validated.data.items
      .map((item) => {
        const val = Math.round(item.val);
        if (!Number.isSafeInteger(val) || val < 1 || val > 50_000_000) {
          return null;
        }
        const who = resolveMember(item.who);
        return {
          note: item.note.slice(0, 100),
          val,
          cat: resolveCat(item.cat),
          ...(who ? { who } : {}),
          ...(item.unexpected ? { unexpected: true } : {}),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    return jsonOk({ items }, 200, req);
  } catch (e) {
    console.error(
      "Expense extract parse failed:",
      e instanceof Error ? e.message.slice(0, 120) : "unknown",
    );
    return jsonError("extract_failed", 502, req);
  }
}
