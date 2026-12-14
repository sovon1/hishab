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

const ALLOWED_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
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
        val: z.number().finite().positive(),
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
  const baseMime = (parsed.data.mimeType || "").split(";")[0].trim().toLowerCase();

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
    "You extract household expense line items for a Bangladeshi family budgeting app (currency: BDT / Taka).",
    kind === "image"
      ? "The user took a photo of a handwritten note, bazar list, cash memo, or receipt (may be in Bangla, English, or Banglish)."
      : "The user spoke or typed one or more household expenses (may be in Bangla, English, or Banglish).",
    `Valid category IDs: ${catList}.`,
    `Valid member IDs: ${memberList}.`,
    "Rules:",
    "- Extract every distinct purchased item with its whole-number Taka amount (round to nearest integer, > 0).",
    "- If a receipt shows a grand total AND individual line items, return the individual items (not the duplicate grand total). If only a total is legible, return that single total item.",
    "- Convert Bangla digits (০-৯) and spoken Bangla numbers (e.g. দেড়শ=150, আড়াইশো=250, চারশো=400, পাঁচশো=500, হাজার=1000) to integers.",
    `- Write each concise item note in ${locale === "bn" ? "Bangla" : "English"} (max 40 chars).`,
    "- Pick the best matching category ID from the valid list (use 'other' if unsure).",
    "- Only set 'who' to a valid member ID if a family member is explicitly mentioned; otherwise omit it.",
    "- Set 'unexpected': true only for clearly unplanned emergencies (sudden medicine/hospital, urgent repair, etc.).",
    '- If nothing legible/audible looks like an expense, return {"items": []}.',
  ].join("\n");

  try {
    const ai = new GoogleGenAI({ apiKey });
    const input =
      kind === "text"
        ? [{ type: "text" as const, text: `${instruction}\n\nUser input: ${text}` }]
        : [
            { type: "text" as const, text: instruction },
            kind === "image"
              ? { type: "image" as const, data: data!, mime_type: baseMime }
              : { type: "audio" as const, data: data!, mime_type: baseMime },
          ];

    const interaction = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      input,
      store: false,
      generation_config: { thinking_level: "minimal" },
      response_format: RESPONSE_FORMAT,
    });

    const rawText = interaction.output_text?.trim() || "";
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
          c.bn === raw.trim(),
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
          m.bn === raw.trim(),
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
    console.error("Expense extract failed", e instanceof Error ? e.name : "unknown");
    return jsonError("extract_failed", 502, req);
  }
}
