"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowUp,
  FileText,
  PiggyBank,
  RotateCcw,
  Scissors,
  Square,
  TrendingUp,
  UsersRound,
  Wallet,
} from "lucide-react";
import { type Budget, insights, totals } from "../lib/budget";
import { getMobileToken, getServerUrl } from "../lib/client";

type Msg = {
  id: string;
  who: "me" | "them";
  text: string;
  action?: "budgets" | "bills" | "insights" | "pdf";
  streaming?: boolean;
};

export function AdvisorSheet({
  budget,
  bn,
  native,
  L,
  money,
  num,
  title,
  onNavigate,
  onDownloadPdf,
}: {
  budget: Budget;
  bn: boolean;
  native: boolean;
  L: (en: string, bnText: string) => string;
  money: (n: number) => string;
  num: (n: number) => string;
  title: (x: { en: string; bn: string }) => string;
  onNavigate: (page: "budgets" | "bills" | "insights") => void;
  onDownloadPdf: () => void;
}) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [thinking, setThinking] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const isBusy = thinking || streaming;
  const t = totals(budget);
  const ins = insights(budget);
  const planned = Math.round((t.pool * t.day) / t.days);
  const paceDiff = planned - t.spent;
  const topCat = [...t.cats].sort((a, c) => c.used - a.used)[0];

  useEffect(() => {
    const el = scrollRef.current;
    if (el && (messages.length || thinking || streaming)) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, thinking, streaming]);

  useEffect(() => () => abortRef.current?.abort(), []);

  function stop() {
    abortRef.current?.abort();
    abortRef.current = null;
    setThinking(false);
    setStreaming(false);
    setMessages((prev) =>
      prev.map((m) => (m.streaming ? { ...m, streaming: false } : m)),
    );
  }

  function reset() {
    stop();
    setMessages([]);
    setDraft("");
  }

  const prompts = [
    {
      q: L("How is our budget doing this month?", "এ মাসের বাজেট কেমন চলছে?"),
      icon: TrendingUp,
    },
    {
      q: L("Where can we save money right now?", "কোন খাতে খরচ কমানো যাবে?"),
      icon: Scissors,
    },
    {
      q: L("Is our savings goal safe?", "আমাদের সঞ্চয়ের লক্ষ্য কি নিরাপদ?"),
      icon: PiggyBank,
    },
    {
      q: L("Break down spending by family member", "সদস্য অনুযায়ী খরচের বিশ্লেষণ দাও"),
      icon: UsersRound,
    },
  ];

  async function send(raw: string) {
    if (isBusy) return;
    const text = raw.trim();
    if (!text) return;

    const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const prior = messages.slice(-8).map(({ who, text: m }) => ({ who, text: m }));
    setMessages((prev) => [...prev, { id: `me-${uid}`, who: "me", text }]);
    setDraft("");
    inputRef.current?.focus();

    const controller = new AbortController();
    abortRef.current = controller;
    setThinking(true);

    const botId = `bot-${uid}`;
    let started = false;
    let acc = "";

    try {
      const base = native ? getServerUrl() : "";
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      };
      if (native) {
        headers["X-Daybreak-Client"] = "android";
        const tok = getMobileToken();
        if (tok) headers["Authorization"] = `Bearer ${tok}`;
      }

      const res = await fetch(`${base}/api/advisor`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          message: text,
          locale: bn ? "bn" : "en",
          history: prior,
        }),
        signal: controller.signal,
      });

      const ct = res.headers.get("content-type") || "";
      if (res.ok && ct.includes("text/event-stream") && res.body) {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buffer = "";

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += dec.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload) continue;
            try {
              const evt = JSON.parse(payload) as {
                delta?: string;
                done?: boolean;
                action?: Msg["action"];
              };
              if (evt.delta) {
                acc += evt.delta;
                if (!started) {
                  started = true;
                  setThinking(false);
                  setStreaming(true);
                  setMessages((prev) => [
                    ...prev,
                    { id: botId, who: "them", text: acc, streaming: true },
                  ]);
                } else {
                  setMessages((prev) =>
                    prev.map((m) => (m.id === botId ? { ...m, text: acc } : m)),
                  );
                }
              }
              if (evt.done) {
                setStreaming(false);
                setThinking(false);
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === botId
                      ? { ...m, streaming: false, action: evt.action }
                      : m,
                  ),
                );
              }
            } catch {
              // ignore partial frame
            }
          }
        }
        if (!started) {
          throw Error("empty");
        }
      } else {
        throw Error("failed");
      }
    } catch (err) {
      if ((err as Error)?.name === "AbortError") return;
      setThinking(false);
      setStreaming(false);
      const fallback = L(
        `Right now you've spent ${money(t.spent)} of ${money(t.pool)} (${paceDiff < 0 ? `${money(-paceDiff)} over pace` : `${money(paceDiff)} under pace`}). Keep daily spending near ${money(t.allowance)} to stay on track.`,
        `এখন পর্যন্ত ${money(t.pool)} বাজেটের মধ্যে ${money(t.spent)} খরচ হয়েছে (${paceDiff < 0 ? `পরিকল্পনার চেয়ে ${money(-paceDiff)} বেশি` : `পরিকল্পনার চেয়ে ${money(paceDiff)} কম`})। দৈনিক ${money(t.allowance)}-এর মধ্যে থাকলে মাস ঠিক থাকবে।`,
      );
      setMessages((prev) => [
        ...prev,
        { id: botId, who: "them", text: acc || fallback, action: "budgets" },
      ]);
    } finally {
      abortRef.current = null;
      setThinking(false);
      setStreaming(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void send(draft);
  }

  return (
    <div className="adv-shell">
      <div className="adv-head">
        <div className="adv-brand" aria-hidden="true">
          <svg className="adv-doodle" viewBox="0 0 32 32" fill="none">
            <g className="adv-doodle-bubble">
              <rect
                x="5"
                y="6"
                width="22"
                height="17"
                rx="7"
                stroke="currentColor"
                strokeWidth="2"
              />
              <path
                d="M11 23l-2.5 3.5L15 23"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <g className="adv-doodle-eyes">
                <circle cx="12.5" cy="14.5" r="1.5" fill="currentColor" />
                <circle cx="19.5" cy="14.5" r="1.5" fill="currentColor" />
              </g>
            </g>
          </svg>
        </div>
        <div className="adv-id">
          <b>{L("Hishab Advisor", "হিসাব পরামর্শক")}</b>
          <small>
            {L(
              `Analyzing ${title(budget)} · ${num(budget.rows.length)} entries`,
              `${title(budget)} বিশ্লেষণ · ${num(budget.rows.length)}টি খরচ`,
            )}
          </small>
        </div>
        {messages.length > 0 && (
          <button
            type="button"
            className="close"
            title={L("New chat", "নতুন চ্যাট")}
            aria-label={L("New chat", "নতুন চ্যাট")}
            onClick={reset}
          >
            <RotateCcw size={16} />
          </button>
        )}
      </div>

      <div className="adv-metrics">
        <div>
          <small>{L("Pace", "গতি")}</small>
          <b className={paceDiff < 0 ? "danger" : ""}>
            {paceDiff < 0
              ? L(`${money(-paceDiff)} over`, `${money(-paceDiff)} বেশি`)
              : L(`${money(paceDiff)} under`, `${money(paceDiff)} কম`)}
          </b>
        </div>
        <div>
          <small>{L("Top spend", "সর্বোচ্চ খাত")}</small>
          <b>
            {topCat && topCat.used > 0
              ? `${title(topCat)} · ${money(topCat.used)}`
              : "—"}
          </b>
        </div>
        <div>
          <small>{L("Savings", "সঞ্চয়")}</small>
          <b className={ins.savingsAtRisk > 0 ? "danger" : ""}>
            {ins.savingsAtRisk > 0
              ? L(`${money(ins.savingsAtRisk)} at risk`, `${money(ins.savingsAtRisk)} ঝুঁকিতে`)
              : L("On track", "নিরাপদ")}
          </b>
        </div>
      </div>

      <div className="adv-scroll" ref={scrollRef}>
        {messages.length === 0 ? (
          <div className="adv-welcome">
            <div className="adv-banner">
              <b>{L("Ask anything about your family budget", "আপনার পরিবারের হিসাব নিয়ে যা খুশি জানুন")}</b>
              <p>
                {L(
                  "Grounded in your live income, bills, categories, and member spending.",
                  "আপনার আয়, বিল, খাত ও সদস্যদের খরচের ওপর ভিত্তি করে সরাসরি পরামর্শ।",
                )}
              </p>
            </div>
            <div className="adv-prompts">
              {prompts.map((p) => {
                const PIcon = p.icon;
                return (
                  <button
                    key={p.q}
                    type="button"
                    className="adv-prompt"
                    onClick={() => void send(p.q)}
                  >
                    <span className="adv-prompt-ico">
                      <PIcon size={15} />
                    </span>
                    <span>{p.q}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="adv-thread">
            {messages.map((m) => (
              <div key={m.id} className={"adv-msg " + m.who}>
                <div className="adv-bubble">
                  {m.text}
                  {m.streaming && <span className="adv-cursor" aria-hidden="true" />}
                </div>
                {m.who === "them" && !m.streaming && m.action && (
                  <button
                    type="button"
                    className="adv-action"
                    onClick={() => {
                      if (m.action === "pdf") onDownloadPdf();
                      else onNavigate(m.action!);
                    }}
                  >
                    {m.action === "pdf" ? (
                      <>
                        <FileText size={13} />
                        {L("Download PDF report", "পিডিএফ রিপোর্ট")}
                      </>
                    ) : m.action === "bills" ? (
                      <>
                        <Wallet size={13} />
                        {L("Open Bills & savings", "বিল ও সঞ্চয় দেখুন")}
                      </>
                    ) : m.action === "budgets" ? (
                      <>
                        <Wallet size={13} />
                        {L("Open Budgets", "বাজেট দেখুন")}
                      </>
                    ) : (
                      <>
                        <TrendingUp size={13} />
                        {L("Open Insights", "বিশ্লেষণ দেখুন")}
                      </>
                    )}
                  </button>
                )}
              </div>
            ))}
            {thinking && (
              <div className="adv-msg them">
                <div className="adv-bubble adv-dots" aria-label={L("Thinking", "বিশ্লেষণ করছে")}>
                  <i />
                  <i />
                  <i />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <form className="adv-composer" onSubmit={onSubmit}>
        <input
          ref={inputRef}
          type="text"
          maxLength={400}
          placeholder={L(
            "Ask about spending, bills, or savings…",
            "খরচ, বিল বা সঞ্চয় নিয়ে প্রশ্ন করুন…",
          )}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={isBusy}
        />
        {isBusy ? (
          <button
            type="button"
            className="adv-send risk"
            aria-label={L("Stop", "থামান")}
            onClick={stop}
          >
            <Square size={15} />
          </button>
        ) : (
          <button
            type="submit"
            className="adv-send"
            disabled={!draft.trim()}
            aria-label={L("Send", "পাঠান")}
          >
            <ArrowUp size={17} />
          </button>
        )}
      </form>
    </div>
  );
}
