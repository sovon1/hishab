"use client";
import {
  useState,
  useRef,
  useEffect,
  type ReactNode,
  type FormEvent,
} from "react";
import {
  Moon,
  Sun,
  ChevronDown,
  ChevronRight,
  Plus,
  Info,
  House,
  Wallet,
  ChartNoAxesCombined,
  UsersRound,
  Undo2,
  ShoppingBasket,
  BusFront,
  Coffee,
  Pill,
  Shirt,
  ArrowUpRight,
  ArrowDownRight,
  ShieldCheck,
  CircleAlert,
  X,
  ArrowLeft,
  ArrowLeftRight,
  Check,
  Download,
  Mic,
  Trash2,
  Pencil,
  RotateCcw,
  LogIn,
  Share2,
  Copy,
  CalendarClock,
  ReceiptText,
  Camera,
  Square,
  FileText,
  MessageSquareText,
} from "lucide-react";
import {
  type Label,
  type Expense,
  type Budget,
  type Action,
  totals,
  insights,
  uid,
  dayInDhaka,
  apply,
} from "../lib/budget";
import { parse, digits } from "../lib/parse";
import { exportPdfReport } from "../lib/report";
import {
  connectHouseholdStream,
  createAuthApi,
  createExtractApi,
  createMonthApi,
  createWorkspaceApi,
  download,
  flushOutbox,
  getPendingOutbox,
  getServerUrl,
  isNativeCloudSession,
  request,
  setMobileToken,
  setServerUrl,
  storageKey,
  type AuthState,
  type ExtractedExpense,
  type InvitePreview,
  type MonthSummary,
  type WorkspaceDetails,
} from "../lib/client";
import { canEditStructure, type Role } from "../lib/permissions";
import {
  AuthSheet,
  InviteSheet,
  JoinSheet,
  NewHouseholdSheet,
  WorkspacePanel,
} from "./WorkspaceSheets";
import { AdvisorSheet } from "./AdvisorSheet";

const presets = [
  { en: "Rickshaw", bn: "রিকশা", val: 60, cat: "transport" },
  { en: "Bazar", bn: "বাজার", val: 850, cat: "grocery" },
  { en: "Tea", bn: "চা", val: 40, cat: "dining" },
];
const translations: Record<string, string> = {
  "Bus fare": "বাস ভাড়া",
  "Bus pass": "বাস পাস",
  "Tea & snacks": "চা ও নাস্তা",
  Snacks: "নাস্তা",
  Rice: "চাল",
  Vegetables: "সবজি",
  Fish: "মাছ",
  Milk: "দুধ",
  Eggs: "ডিম",
  Fruit: "ফল",
  ...Object.fromEntries(presets.map((p) => [p.en, p.bn])),
};
const errors: Record<string, [string, string]> = {
  invalid: ["Check the fields and try again.", "তথ্য ঠিক করে আবার চেষ্টা করুন।"],
  stale: [
    "The budget changed. Review the latest amounts and try again.",
    "বাজেট বদলেছে। নতুন হিসাব দেখে আবার চেষ্টা করুন।",
  ],
  last: ["Keep at least one family member.", "অন্তত একজন সদস্য রাখুন।"],
  name: ["That name is already in use.", "নামটি আগেই নেওয়া হয়েছে।"],
  funds: [
    "Choose another category with enough left.",
    "পর্যাপ্ত টাকা আছে এমন অন্য খাত বাছুন।",
  ],
  offline: ["Offline · Showing saved data", "অফলাইন · সংরক্ষিত হিসাব দেখছেন"],
  expired: ["Your session expired. Reload the page.", "আবার পেজ খুলুন।"],
  database: [
    "Couldn’t connect. Please try again.",
    "সংযোগ হয়নি। আবার চেষ্টা করুন।",
  ],
  voice: [
    "Couldn’t hear that. Try typing instead.",
    "শোনা যায়নি। লিখে চেষ্টা করুন।",
  ],
  mic_denied: [
    "Microphone access is blocked. Allow mic permission in your browser/app and try again.",
    "মাইক্রোফোন অনুমতি বন্ধ আছে। অনুমতি দিয়ে আবার চেষ্টা করুন।",
  ],
  forbidden: [
    "Your role doesn’t allow this change. Ask a Parent or Owner.",
    "আপনার ভূমিকায় এই পরিবর্তনের অনুমতি নেই। অভিভাবক বা মালিককে জানান।",
  ],
  unauthorized: ["Please sign in first.", "আগে লগইন করুন।"],
  bad_credentials: [
    "Wrong email or password.",
    "ইমেইল বা পাসওয়ার্ড সঠিক নয়।",
  ],
  email_taken: [
    "An account with this email already exists.",
    "এই ইমেইল দিয়ে আগেই অ্যাকাউন্ট খোলা হয়েছে।",
  ],
  invite_invalid: ["Invite code not found.", "আমন্ত্রণ কোড পাওয়া যায়নি।"],
  invite_revoked: ["This invite was revoked.", "এই আমন্ত্রণ বাতিল করা হয়েছে।"],
  invite_expired: ["This invite has expired.", "এই আমন্ত্রণের মেয়াদ শেষ।"],
  invite_used: [
    "This invite has reached its usage limit.",
    "এই আমন্ত্রণের ব্যবহার সীমা শেষ।",
  ],
  last_owner: [
    "Keep at least one household Owner.",
    "অন্তত একজন পরিবারের মালিক থাকতে হবে।",
  ],
  google_unconfigured: [
    "Google login needs GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET in .env.",
    "গুগল লগইনের জন্য .env-এ GOOGLE_CLIENT_ID ও GOOGLE_CLIENT_SECRET দরকার।",
  ],
  google_cancelled: [
    "Google sign-in was cancelled.",
    "গুগল লগইন বাতিল হয়েছে।",
  ],
  google_failed: [
    "Couldn’t complete Google sign-in. Please try again.",
    "গুগল লগইন সম্পন্ন হয়নি। আবার চেষ্টা করুন।",
  ],
  google_unverified: [
    "Your Google email must be verified to sign in.",
    "লগইনের জন্য গুগল ইমেইল যাচাই করা থাকতে হবে।",
  ],
  no_server: [
    "Enter your Hishab server URL to connect.",
    "সংযুক্ত হতে হিসাব সার্ভারের লিংক দিন।",
  ],
  in_use: [
    "Move or delete expenses in this category first.",
    "আগে এই খাতের খরচগুলো সরান বা মুছুন।",
  ],
  extract_unavailable: [
    "Photo and voice scanning isn’t enabled on this server yet.",
    "এই সার্ভারে ছবি বা ভয়েস স্ক্যান এখনো চালু নেই।",
  ],
  extract_failed: [
    "Couldn’t read that clearly. Try typing or taking a clearer photo.",
    "পরিষ্কারভাবে পড়া যায়নি। লিখে দিন বা আরও স্পষ্ট ছবি তুলুন।",
  ],
  extract_empty: [
    "No expenses found in that photo or clip.",
    "ছবি বা ভয়েসে কোনো খরচ পাওয়া যায়নি।",
  ],
};
const readNumber = (value: string) =>
  /^\d{1,9}$/.test(digits(value.trim())) ? Number(digits(value.trim())) : NaN;
function Icon({ id }: { id: string }) {
  if (id === "rickshaw")
    return (
      <svg
        width="21"
        height="21"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="round"
      >
        <circle cx="5" cy="17.5" r="3.4" />
        <circle cx="19" cy="17.5" r="3.4" />
        <path d="M5 17.5 7.5 12h6L19 17.5 16 8h-3M15 12l-4 5.5H5M4 12h5V9H5L3 4Q9 0 12 6H4M7 12l4 5.5" />
      </svg>
    );
  const Tag =
    (
      {
        grocery: ShoppingBasket,
        transport: BusFront,
        dining: Coffee,
        health: Pill,
      } as Record<string, typeof Coffee>
    )[id] || Shirt;
  return <Tag size={21} />;
}
type Screen = { page: string; id?: string };
type InstallEvent = Event & { prompt: () => Promise<void> };
type Speech = {
  lang: string;
  start: () => void;
  abort: () => void;
  onresult: (e: { results: { transcript: string }[][] }) => void;
  onerror: () => void;
  onend: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Speech;
  webkitSpeechRecognition?: new () => Speech;
};
let firstLoad: Promise<Budget> | undefined;
export default function Planner({
  native = false,
  clerkUserId = null,
  onClerkSignIn,
  onClerkSignOut,
}: {
  native?: boolean;
  clerkUserId?: string | null;
  onClerkSignIn?: () => void;
  onClerkSignOut?: () => Promise<void>;
}) {
  const [data, setData] = useState<Budget>(),
    [bn, setBn] = useState(false),
    [night, setNight] = useState(false);
  const [stack, setStack] = useState<Screen[]>([]),
    [busy, setBusy] = useState(false),
    [offline, setOffline] = useState(false),
    [error, setError] = useState("");
  const [toast, setToast] = useState<{ msg: string; undo?: Action }>(),
    [install, setInstall] = useState<InstallEvent>(),
    [installed, setInstalled] = useState(false),
    [hideInstall, setHideInstall] = useState(false);
  const [query, setQuery] = useState(""),
    [cat, setCat] = useState("other"),
    [member, setMember] = useState(""),
    [date, setDate] = useState(""),
    [manual, setManual] = useState(false),
    [duplicate, setDuplicate] = useState(false),
    [unexpected, setUnexpected] = useState(false);
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState(""),
    [person, setPerson] = useState(""),
    [high, setHigh] = useState(false),
    [listen, setListen] = useState(false);
  const [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [value, setValue] = useState("");
  const [voice, setVoice] = useState(false);
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceDetails | null>(null);
  const [live, setLive] = useState(false);
  const [serverUrl, setServerUrlState] = useState("");
  const [pendingCount, setPendingCount] = useState(0);
  const [pendingInvite, setPendingInvite] = useState<InvitePreview | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [months, setMonths] = useState<MonthSummary[]>([]);
  const [viewingMonth, setViewingMonth] = useState<string | null>(null);
  const [archivedBudget, setArchivedBudget] = useState<Budget | null>(null);
  const [scanning, setScanning] = useState<"" | "image" | "audio">("");
  const [recording, setRecording] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [canRecord, setCanRecord] = useState(false);
  const [drafts, setDrafts] = useState<
    (ExtractedExpense & { keep: boolean })[]
  >([]);
  const authApi = createAuthApi(native);
  const workspaceApi = createWorkspaceApi(native);
  const monthApi = createMonthApi(native);
  const extractApi = createExtractApi(native);
  const mic = useRef<Speech | null>(null),
    recorder = useRef<MediaRecorder | null>(null),
    recordChunks = useRef<Blob[]>([]),
    recordTimer = useRef<ReturnType<typeof setTimeout> | null>(null),
    photoInput = useRef<HTMLInputElement>(null),
    dialog = useRef<HTMLDialogElement>(null),
    scroller = useRef<HTMLDivElement>(null),
    locked = useRef(false),
    dataVersionRef = useRef<number>(-1),
    clerkInviteRef = useRef<string | undefined>(undefined),
    clerkSyncedRef = useRef<string | null>(null);
  const current = stack.at(-1),
    page = current?.page,
    id = current?.id;
  const L = (en: string, bang: string) => (bn ? bang : en);
  const title = (item: Label) => (bn ? item.bn : item.en);
  const num = (n: number) => n.toLocaleString(bn ? "bn-BD" : "en-IN");
  const money = (n: number) => (n < 0 ? "−" : "") + "৳" + num(Math.abs(n));
  const currentRole: Role = auth?.authenticated
    ? (workspace?.role ?? auth.role ?? "member")
    : "owner";
  const canStructure = canEditStructure(currentRole);
  const canReset = currentRole === "owner";
  function remember(d: Budget) {
    dataVersionRef.current = d.version;
    setData(d);
    setOffline(false);
    setPendingCount(getPendingOutbox().length);
    try {
      localStorage.setItem(storageKey, JSON.stringify(d));
    } catch {}
  }
  async function refreshWorkspace(nextAuth?: AuthState | null) {
    const activeAuth = nextAuth ?? auth;
    if (!activeAuth?.authenticated) {
      setWorkspace(null);
      return;
    }
    try {
      const ws = await workspaceApi.details();
      setWorkspace(ws);
      setAuth((prev) =>
        prev
          ? {
              ...prev,
              activeHouseholdId: ws.activeHouseholdId,
              role: ws.role,
              memberId: ws.memberId,
              households: ws.households,
            }
          : prev,
      );
    } catch {
      // Non-fatal; workspace details reload when opening Family sheet.
    }
  }
  async function load(first = false) {
    if (locked.current) return;
    try {
      const start = () => request(native);
      const d = await (first ? (firstLoad ??= start()) : start());
      if (!locked.current) remember(d);
    } catch {
      if (!native || isNativeCloudSession(native)) {
        setOffline(true);
        try {
          const saved = localStorage.getItem(storageKey);
          if (saved) setData(JSON.parse(saved));
        } catch {}
      }
      setError("database");
    }
  }
  async function handleSyncNow() {
    if (locked.current) return;
    locked.current = true;
    setBusy(true);
    try {
      const res = await flushOutbox(native);
      setPendingCount(res.remaining);
      if (res.budget) {
        remember(res.budget);
        setToast({
          msg: L(
            `Synced ${res.synced} offline change(s)`,
            `${res.synced}টি অফলাইন পরিবর্তন সিঙ্ক হয়েছে`,
          ),
        });
      }
    } catch {
      setOffline(true);
      setError("offline");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    setBn(localStorage.getItem("bn") === "1");
    setNight(localStorage.getItem("night") === "1");
    setHideInstall(localStorage.getItem("hishab-install-hide") === "1");
    setInstalled(
      native ||
        window.matchMedia?.("(display-mode: standalone)").matches ||
        Boolean((navigator as { standalone?: boolean }).standalone),
    );
    setServerUrlState(getServerUrl());
    setPendingCount(getPendingOutbox().length);
    const w = window as SpeechWindow;
    setVoice(!native && !!(w.SpeechRecognition || w.webkitSpeechRecognition));
    setCanRecord(
      typeof navigator !== "undefined" &&
        Boolean(navigator.mediaDevices?.getUserMedia) &&
        typeof MediaRecorder !== "undefined",
    );
    void load(true);
    const params = !native ? new URLSearchParams(window.location.search) : null;
    const inviteParam = params?.get("invite")?.trim();
    const authErrParam = params?.get("auth_error")?.trim();
    if (!native && params && authErrParam) {
      setError(authErrParam in errors ? authErrParam : "google_failed");
      params.delete("auth_error");
      const nextQuery = params.toString();
      history.replaceState(
        null,
        "",
        location.pathname + (nextQuery ? "?" + nextQuery : ""),
      );
    }
    if (!native || isNativeCloudSession(native)) {
      void authApi
        .me()
        .then(async (state) => {
          setAuth(state);
          if (state.authenticated) void refreshWorkspace(state);
          if (!native && params && inviteParam) {
            params.delete("invite");
            const nextQuery = params.toString();
            history.replaceState(
              null,
              "",
              location.pathname + (nextQuery ? "?" + nextQuery : ""),
            );
            try {
              const preview = await workspaceApi.previewInvite(inviteParam);
              setPendingInvite(preview);
              setStack([{ page: state.authenticated ? "join" : "auth" }]);
            } catch (e) {
              setError(
                e instanceof Error && e.message in errors
                  ? e.message
                  : "invite_invalid",
              );
            }
          }
        })
        .catch(() => {});
    }
    const reconnect = () => {
      setError("");
      void load();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && !locked.current) {
        void load();
      }
    };
    const ready = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstall(undefined);
    };
    if (!native) {
      if ("serviceWorker" in navigator && window.isSecureContext) {
        if (process.env.NODE_ENV === "production")
          navigator.serviceWorker
            .register("/sw.js")
            .then(() => navigator.serviceWorker.ready)
            .then((reg) => {
              const assets = performance
                .getEntriesByType("resource")
                .map((item) => item.name)
                .filter((url) =>
                  url.startsWith(location.origin + "/_next/static/"),
                );
              reg.active?.postMessage({ assets });
            })
            .catch(() => {});
      }
      window.addEventListener("beforeinstallprompt", ready);
      window.addEventListener("appinstalled", onInstalled);
    }
    const onNativeAuth = (e: Event) => {
      const token = (e as CustomEvent<string>).detail;
      if (!native || !token || !/^[a-f0-9]{64}$/.test(token)) return;
      setMobileToken(token);
      void authApi
        .me()
        .then(async (state) => {
          setAuth(state);
          if (state.authenticated) {
            await refreshWorkspace(state);
            const fresh = await request(true);
            remember(fresh);
            setStack([]);
            setToast({
              msg: L(
                `Signed in as ${state.user?.name ?? ""}`,
                `${state.user?.name ?? ""} হিসেবে লগইন হয়েছে`,
              ),
            });
          }
        })
        .catch(() => {
          setError("google_failed");
        });
    };
    window.addEventListener("hishab-auth", onNativeAuth);
    window.addEventListener("online", reconnect);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("hishab-auth", onNativeAuth);
      window.removeEventListener("online", reconnect);
      document.removeEventListener("visibilitychange", onVisible);
      mic.current?.abort();
      recorder.current?.stop();
      if (recordTimer.current) clearTimeout(recordTimer.current);
    };
  }, []);
  useEffect(() => {
    if (!data) return;
    if (native && !auth?.authenticated) {
      setLive(false);
      return;
    }
    return connectHouseholdStream(native, {
      onConnected: () => setLive(true),
      onDisconnect: () => setLive(false),
      onSync: (payload) => {
        if (payload.kind === "workspace") {
          void authApi
            .me()
            .then((s) => {
              setAuth(s);
              if (s.authenticated) void refreshWorkspace(s);
            })
            .catch(() => {});
          void load();
          if (!payload.self && payload.actorName) {
            setToast({
              msg: L(
                `${payload.actorName} updated the family workspace`,
                `${payload.actorName} পরিবার আপডেট করেছেন`,
              ),
            });
          }
          return;
        }
        if (
          !payload.self &&
          typeof payload.version === "number" &&
          payload.version > dataVersionRef.current
        ) {
          void load();
          setToast({
            msg: payload.actorName
              ? L(
                  `Live sync · ${payload.actorName} updated the budget`,
                  `লাইভ সিঙ্ক · ${payload.actorName} হিসাব আপডেট করেছেন`,
                )
              : L(
                  "Live sync · Budget updated",
                  "লাইভ সিঙ্ক · হিসাব আপডেট হয়েছে",
                ),
          });
        }
      },
    });
  }, [native, !!data, auth?.authenticated, auth?.activeHouseholdId, serverUrl]);
  useEffect(() => {
    if (page === "family" && auth?.authenticated) {
      void refreshWorkspace();
    }
    if (page === "insights" && data) {
      void monthApi
        .list()
        .then((res) => setMonths(res.months))
        .catch(() => {});
    }
    if (page !== "insights" && viewingMonth) {
      setViewingMonth(null);
      setArchivedBudget(null);
    }
  }, [native, page, auth?.authenticated, auth?.activeHouseholdId, !!data]);
  useEffect(() => {
    if (native || !clerkUserId || !auth) return;
    if (auth.authenticated || clerkSyncedRef.current === clerkUserId) return;
    clerkSyncedRef.current = clerkUserId;
    const inviteCode = clerkInviteRef.current || pendingInvite?.code;
    clerkInviteRef.current = undefined;
    void authApi
      .clerkSync(inviteCode)
      .then(async (nextAuth) => {
        const merged = {
          ...nextAuth,
          googleEnabled: auth.googleEnabled,
        };
        setAuth(merged);
        setPendingInvite(null);
        await refreshWorkspace(merged);
        const fresh = await request(native);
        remember(fresh);
        setStack([]);
        setToast({
          msg: L(
            `Signed in as ${nextAuth.user?.name ?? ""}`,
            `${nextAuth.user?.name ?? ""} হিসেবে লগইন হয়েছে`,
          ),
        });
      })
      .catch(() => {
        clerkSyncedRef.current = null;
      });
  }, [native, clerkUserId, auth?.authenticated, pendingInvite?.code]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (data && !page && data.date !== dayInDhaka()) void load();
    }, 30000);
    return () => clearInterval(timer);
  }, [data, page]);
  useEffect(() => {
    document.documentElement.lang = bn ? "bn" : "en";
    document
      .querySelector("meta[name=theme-color]")
      ?.setAttribute("content", night ? "#101f30" : "#d9efe5");
  }, [bn, night]);
  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(undefined), 6500);
      return () => clearTimeout(timer);
    }
  }, [toast]);
  useEffect(() => {
    if (!page) return;
    const el = dialog.current!;
    if (!el.open) el.showModal();
    el.scrollTop = 0;
    if (page === "add" && !id?.startsWith("preset"))
      el.querySelector("input")?.focus({ preventScroll: true });
    return () => {
      mic.current?.abort();
      mic.current = null;
      if (recorder.current && recorder.current.state === "recording") {
        recorder.current.stop();
      }
      if (recordTimer.current) {
        clearTimeout(recordTimer.current);
        recordTimer.current = null;
      }
    };
  }, [page, id]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!page && data) add();
      }
    };
    document.addEventListener("keydown", key);
    const back = () => {
      if (page) close();
    };
    window.addEventListener("daybreak-back", back);
    return () => {
      document.removeEventListener("keydown", key);
      window.removeEventListener("daybreak-back", back);
    };
  });
  useEffect(() => {
    if (data && location.search.includes("add=1")) {
      history.replaceState(null, "", location.pathname);
      add();
    }
  }, [!!data]);
  if (!data)
    return (
      <main className="phone a center">
        <div className="loading">
          <img src="/icon.png" width="62" height="62" alt="" />
          <h2>Hishab</h2>
          {error ? (
            <>
              <p>{L(...errors.database)}</p>
              <button className="primary" onClick={() => void load()}>
                {L("Retry", "আবার চেষ্টা করুন")}
              </button>
            </>
          ) : (
            <p role="status">{L("Opening your budget…", "হিসাব খুলছি…")}</p>
          )}
        </div>
      </main>
    );
  const b = data,
    s = totals(b),
    ins = insights(b),
    active = b.members.filter((m) => m.active);
  const quickChips = (() => {
    const learned = ins.frequent
      .filter((f) => b.categories.some((c) => c.id === f.cat))
      .map((f) => ({
        en: f.note,
        bn: Object.hasOwn(translations, f.note) ? translations[f.note] : f.note,
        cat: f.cat,
        val: f.val,
        learned: true,
      }));
    const list = [...learned];
    for (const p of presets) {
      if (list.length >= 3) break;
      if (!list.some((x) => x.en.toLowerCase() === p.en.toLowerCase())) {
        list.push({ ...p, learned: false });
      }
    }
    return list.slice(0, 3);
  })();
  const month = new Date(b.date + "T00:00:00Z").toLocaleDateString(
    bn ? "bn-BD" : "en-GB",
    { month: "long", timeZone: "UTC" },
  );
  const category = (key: string) => s.cats.find((c) => c.id === key)!;
  const who = (key: string) => b.members.find((m) => m.id === key)!;
  const desc = (r: Expense) =>
    r.note
      ? bn && Object.hasOwn(translations, r.note)
        ? translations[r.note]
        : r.note
      : title(category(r.cat));
  const alertCat = s.cats
    .filter((c) => c.left < 0 || c.pct >= 0.8 || c.runsOut < s.days)
    .sort((a, b) => b.pct - a.pct)[0];
  const editing = b.rows.find((r) => r.id === id && page === "add");
  const found = parse(query);
  function amount(n: number) {
    return (
      <span className="amt">
        {n < 0 ? "−" : ""}
        <span className="tk">৳</span>
        {num(Math.abs(n))}
      </span>
    );
  }
  function line(label: string, n: number) {
    return (
      <div className="line spread">
        <span>{label}</span>
        {amount(n)}
      </div>
    );
  }
  function open(page: string, id?: string) {
    if (locked.current) return;
    setError("");
    setStack((prev) => [...prev, { page, id }]);
    setToast(undefined);
  }
  function close(all = false) {
    if (locked.current) return;
    setError("");
    setStack((prev) => (all ? [] : prev.slice(0, -1)));
  }
  function add(preset?: number, r?: Expense, c?: string) {
    const q = preset !== undefined ? presets[preset] : undefined;
    setQuery(
      r
        ? (r.note + " " + num(r.val).replaceAll(",", "")).trim()
        : q
          ? title(q) + " " + num(q.val)
          : "",
    );
    setDate(r?.date || b.date);
    const linked =
      auth?.memberId && active.some((m) => m.id === auth.memberId)
        ? auth.memberId
        : active[0].id;
    setMember(r?.who || linked);
    setCat(r?.cat || q?.cat || c || "other");
    setManual(!!c || !!r);
    setUnexpected(Boolean(r?.unexpected));
    setDuplicate(false);
    setDrafts([]);
    setScanning("");
    open("add", r?.id || (q ? "preset" + preset : undefined));
  }
  function quickLog(chip: { en: string; bn: string; cat: string; val: number }) {
    const linked =
      auth?.memberId && active.some((m) => m.id === auth.memberId)
        ? auth.memberId
        : active[0].id;
    const entry = {
      id: uid(),
      cat: chip.cat,
      who: linked,
      date: b.date,
      note: chip.en,
      val: chip.val,
    };
    void save(
      { type: "expense", entry, edit: false, confirm: true },
      { type: "remove", id: entry.id },
      L(
        title(chip) + " · " + money(entry.val) + " saved",
        title(chip) + " · " + money(entry.val) + " যোগ হয়েছে",
      ),
    );
  }
  async function selectInsightMonth(ym: string) {
    if (ym === b.date.slice(0, 7)) {
      setViewingMonth(null);
      setArchivedBudget(null);
      return;
    }
    setViewingMonth(ym);
    try {
      const res = await monthApi.get(ym);
      setArchivedBudget(res.budget);
    } catch {
      setViewingMonth(null);
      setArchivedBudget(null);
    }
  }
  function buildFamilyDigest(targetBudget: Budget) {
    const t = totals(targetBudget);
    const mName = new Date(targetBudget.date + "T00:00:00Z").toLocaleDateString(
      bn ? "bn-BD" : "en-GB",
      { month: "long", timeZone: "UTC" },
    );
    const topCat = [...t.cats].sort((a, c) => c.used - a.used)[0];
    if (bn) {
      return [
        `হিসাব · ${targetBudget.bn} (${mName})`,
        `আজ খরচ: ${money(t.today)} · আজ বাকি: ${money(Math.max(0, t.left))}`,
        `এ মাসে খরচ: ${money(t.spent)} / ${money(t.pool)} · বাকি: ${money(t.remaining)}`,
        topCat && topCat.used > 0
          ? `সর্বোচ্চ খাত: ${topCat.bn} (${money(topCat.used)})`
          : "",
      ]
        .filter(Boolean)
        .join("\n");
    }
    return [
      `Hishab · ${targetBudget.en} (${mName})`,
      `Today: ${money(t.today)} spent · ${money(Math.max(0, t.left))} left`,
      `Month: ${money(t.spent)} of ${money(t.pool)} · ${money(t.remaining)} remaining`,
      topCat && topCat.used > 0
        ? `Top category: ${topCat.en} (${money(topCat.used)})`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
  }
  function typed(text: string) {
    setQuery(text);
    setDuplicate(false);
    if (!manual) setCat(parse(text).cat || "other");
  }
  function applyExtracted(items: ExtractedExpense[]) {
    if (!items.length) {
      setError("extract_empty");
      return;
    }
    if (items.length === 1) {
      const it = items[0];
      const safeNote = it.note
        .replace(/[0-9০-৯.+−\-]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      const candidate = (safeNote + " " + num(it.val).replaceAll(",", "")).trim();
      if (parse(candidate).val === it.val) {
        setDrafts([]);
        setQuery(candidate);
        setCat(it.cat);
        setManual(true);
        if (it.who && active.some((m) => m.id === it.who)) setMember(it.who);
        setUnexpected(Boolean(it.unexpected));
        setDuplicate(false);
        setError("");
        return;
      }
    }
    setError("");
    setDrafts(items.map((it) => ({ ...it, keep: true })));
  }
  function readFileAsBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || "");
        const b64 = res.split(",")[1] || "";
        if (b64.length >= 16) resolve(b64);
        else reject(Error("extract_failed"));
      };
      reader.onerror = () => reject(Error("extract_failed"));
      reader.readAsDataURL(file);
    });
  }
  async function compressImage(
    file: File,
  ): Promise<{ data: string; mimeType: string }> {
    const drawToJpeg = (
      src: CanvasImageSource,
      sw: number,
      sh: number,
    ): { data: string; mimeType: string } => {
      if (!sw || !sh) throw Error("extract_failed");
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(sw, sh, 1));
      const w = Math.max(1, Math.round(sw * scale));
      const h = Math.max(1, Math.round(sh * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw Error("extract_failed");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(src, 0, 0, w, h);
      let dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      let base64 = dataUrl.split(",")[1] || "";
      if (base64.length > 3_200_000) {
        dataUrl = canvas.toDataURL("image/jpeg", 0.65);
        base64 = dataUrl.split(",")[1] || "";
      }
      if (base64.length < 16 || base64.length > 4_200_000) throw Error("extract_failed");
      return { data: base64, mimeType: "image/jpeg" };
    };

    // Path 1: createImageBitmap handles EXIF orientation and large phone camera photos reliably.
    if (typeof createImageBitmap === "function") {
      try {
        const bmp = await createImageBitmap(file);
        try {
          return drawToJpeg(bmp, bmp.width, bmp.height);
        } finally {
          bmp.close();
        }
      } catch {
        // Fall through to FileReader + Image.
      }
    }

    // Path 2: Data URL + Image (more reliable than blob: URLs in Android WebView).
    try {
      const b64 = await readFileAsBase64(file);
      const mime = file.type || "image/jpeg";
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(Error("decode"));
        el.src = `data:${mime};base64,${b64}`;
      });
      return drawToJpeg(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
    } catch {
      // Path 3: Send raw file directly (supports HEIC/HEIF which Canvas can't decode, while Gemini can).
      const rawB64 = await readFileAsBase64(file);
      if (rawB64.length > 4_200_000) throw Error("extract_failed");
      const rawMime =
        file.type && file.type.startsWith("image/")
          ? file.type
          : /\.heic$/i.test(file.name)
            ? "image/heic"
            : /\.png$/i.test(file.name)
              ? "image/png"
              : /\.webp$/i.test(file.name)
                ? "image/webp"
                : "image/jpeg";
      return { data: rawB64, mimeType: rawMime };
    }
  }
  async function blobToWavBase64(blob: Blob): Promise<string> {
    const arr = await blob.arrayBuffer();
    const ctx = new AudioContext();
    try {
      const decoded = await ctx.decodeAudioData(arr.slice(0));
      const targetRate = 16000;
      const ratio = decoded.sampleRate / targetRate;
      const src = decoded.getChannelData(0);
      const length = Math.max(1, Math.floor(src.length / ratio));
      const pcm = new Int16Array(length);
      for (let i = 0; i < length; i++) {
        const s = Math.max(-1, Math.min(1, src[Math.floor(i * ratio)] || 0));
        pcm[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      const buf = new ArrayBuffer(44 + pcm.byteLength);
      const view = new DataView(buf);
      const writeStr = (off: number, str: string) => {
        for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
      };
      writeStr(0, "RIFF");
      view.setUint32(4, 36 + pcm.byteLength, true);
      writeStr(8, "WAVE");
      writeStr(12, "fmt ");
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, targetRate, true);
      view.setUint32(28, targetRate * 2, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      writeStr(36, "data");
      view.setUint32(40, pcm.byteLength, true);
      new Int16Array(buf, 44).set(pcm);
      const bytes = new Uint8Array(buf);
      let bin = "";
      for (let i = 0; i < bytes.length; i += 0x8000) {
        bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      }
      return btoa(bin);
    } finally {
      void ctx.close().catch(() => {});
    }
  }
  async function runExtract(
    kind: "image" | "audio" | "text",
    data?: string,
    mimeType?: string,
    text?: string,
  ) {
    setError("");
    setScanning(kind === "image" ? "image" : "audio");
    try {
      const res = await extractApi.extract({
        kind,
        ...(mimeType ? { mimeType } : {}),
        ...(data ? { data } : {}),
        ...(text ? { text } : {}),
        locale: bn ? "bn" : "en",
        categories: b.categories.map(({ id: cid, en, bn: bname }) => ({
          id: cid,
          en,
          bn: bname,
        })),
        members: active.map(({ id: mid, en, bn: bname }) => ({
          id: mid,
          en,
          bn: bname,
        })),
      });
      applyExtracted(res.items);
    } catch (e) {
      const reason = e instanceof Error ? e.message : "extract_failed";
      setError(reason in errors ? reason : "extract_failed");
    } finally {
      setScanning("");
    }
  }
  async function handlePhotoSelected(file: File | undefined) {
    if (!file) return;
    if (offline) {
      setError("offline");
      return;
    }
    setError("");
    setScanning("image");
    try {
      const { data: b64, mimeType } = await compressImage(file);
      await runExtract("image", b64, mimeType);
    } catch {
      setScanning("");
      setError("extract_failed");
    }
  }
  async function toggleVoiceCapture() {
    if (recording) {
      if (recordTimer.current) {
        clearTimeout(recordTimer.current);
        recordTimer.current = null;
      }
      recorder.current?.stop();
      return;
    }
    if (listen) {
      mic.current?.abort();
      return;
    }
    if (!offline && canRecord && (!native || isNativeCloudSession(native))) {
      setError("");
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        const mime = [
          "audio/webm;codecs=opus",
          "audio/webm",
          "audio/mp4",
          "audio/ogg",
        ].find((t) => MediaRecorder.isTypeSupported(t));
        const mr = mime
          ? new MediaRecorder(stream, { mimeType: mime })
          : new MediaRecorder(stream);
        recorder.current = mr;
        recordChunks.current = [];
        let silenceMonitor: ReturnType<typeof setInterval> | null = null;
        let tickTimer: ReturnType<typeof setInterval> | null = null;
        let audioCtx: AudioContext | null = null;
        const startedAt = Date.now();
        setRecSec(0);
        tickTimer = setInterval(() => {
          setRecSec(Math.floor((Date.now() - startedAt) / 1000));
        }, 500);
        try {
          audioCtx = new AudioContext();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 512;
          source.connect(analyser);
          const buf = new Uint8Array(analyser.fftSize);
          let heardSpeech = false;
          let silentSince = 0;
          silenceMonitor = setInterval(() => {
            if (mr.state !== "recording") return;
            analyser.getByteTimeDomainData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i++) {
              const v = (buf[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.sqrt(sum / buf.length);
            if (rms > 0.014) {
              heardSpeech = true;
              silentSince = 0;
            } else if (heardSpeech && Date.now() - startedAt > 1800) {
              if (!silentSince) silentSince = Date.now();
              else if (Date.now() - silentSince > 1700) {
                mr.stop();
              }
            }
          }, 150);
        } catch {
          // Proceed without auto-silence detection if AudioContext is unavailable.
        }
        mr.ondataavailable = (ev) => {
          if (ev.data.size > 0) recordChunks.current.push(ev.data);
        };
        mr.onstop = () => {
          setRecording(false);
          setRecSec(0);
          if (silenceMonitor) clearInterval(silenceMonitor);
          if (tickTimer) clearInterval(tickTimer);
          if (audioCtx) void audioCtx.close().catch(() => {});
          if (recordTimer.current) {
            clearTimeout(recordTimer.current);
            recordTimer.current = null;
          }
          stream.getTracks().forEach((tr) => tr.stop());
          const chunks = recordChunks.current;
          recordChunks.current = [];
          if (!chunks.length) {
            setError("voice");
            return;
          }
          const actualMime = (mr.mimeType || mime || "audio/webm").split(";")[0];
          const blob = new Blob(chunks, { type: actualMime });
          if (blob.size < 250) {
            setError("voice");
            return;
          }
          setScanning("audio");
          void blobToWavBase64(blob)
            .then((wavB64) => runExtract("audio", wavB64, "audio/wav"))
            .catch(() => {
              const reader = new FileReader();
              reader.onloadend = () => {
                const result = String(reader.result || "");
                const b64 = result.split(",")[1];
                if (b64) void runExtract("audio", b64, actualMime);
                else {
                  setScanning("");
                  setError("voice");
                }
              };
              reader.readAsDataURL(blob);
            });
        };
        setRecording(true);
        mr.start(250);
        recordTimer.current = setTimeout(() => {
          if (mr.state === "recording") mr.stop();
        }, 15000);
        return;
      } catch (err) {
        setRecording(false);
        setRecSec(0);
        const name = err instanceof Error ? err.name : "";
        if (name === "NotAllowedError" || name === "PermissionDeniedError") {
          setError("mic_denied");
          return;
        }
      }
    }
    speech();
  }
  function saveDrafts() {
    const selected = drafts.filter((d) => d.keep);
    if (!selected.length) return;
    const entries = selected.map((d) => ({
      id: uid(),
      cat: b.categories.some((c) => c.id === d.cat) ? d.cat : "other",
      who:
        d.who && active.some((m) => m.id === d.who)
          ? d.who
          : member || active[0].id,
      date,
      note: d.note,
      val: d.val,
      ...(d.unexpected ? { unexpected: true } : {}),
    }));
    const totalVal = entries.reduce((sum, x) => sum + x.val, 0);
    setDrafts([]);
    void save(
      { type: "expenses", entries },
      undefined,
      L(
        `${entries.length} expenses · ${money(totalVal)} saved`,
        `${num(entries.length)}টি খরচ · ${money(totalVal)} যোগ হয়েছে`,
      ),
    );
  }
  function speech() {
    if (listen) {
      mic.current?.abort();
      return;
    }
    const w = window as SpeechWindow,
      S = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!S) return;
    const m = new S();
    mic.current = m;
    m.lang = bn ? "bn-BD" : "en-US";
    m.onresult = (e) => {
      const transcript = e.results[0][0].transcript.replace(/[.।]$/, "").trim();
      if (!transcript) return;
      if (!offline && (!native || isNativeCloudSession(native))) {
        void runExtract("text", undefined, undefined, transcript);
      } else {
        typed(transcript);
      }
    };
    m.onerror = () => {
      if (mic.current === m) setError("voice");
    };
    m.onend = () => setListen(false);
    try {
      setError("");
      setListen(true);
      m.start();
    } catch {
      setListen(false);
      setError("voice");
    }
  }
  async function runWorkspaceAction<T>(
    fn: () => Promise<T>,
    onDone?: (result: T) => void | Promise<void>,
  ) {
    if (locked.current) return;
    setError("");
    locked.current = true;
    setBusy(true);
    try {
      const result = await fn();
      await onDone?.(result);
    } catch (e) {
      const reason = e instanceof Error ? e.message : "database";
      setError(reason in errors ? reason : "database");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  async function handleLogin(
    email: string,
    password: string,
    inviteCode?: string,
  ) {
    await runWorkspaceAction(
      () => authApi.login({ email, password, inviteCode }),
      async (nextAuth) => {
        const merged = {
          ...nextAuth,
          googleEnabled: auth?.googleEnabled ?? false,
        };
        setAuth(merged);
        setPendingInvite(null);
        await refreshWorkspace(merged);
        const fresh = await request(native);
        remember(fresh);
        setStack([]);
        setToast({
          msg: L(
            `Welcome back, ${nextAuth.user?.name ?? ""}`,
            `স্বাগতম, ${nextAuth.user?.name ?? ""}`,
          ),
        });
      },
    );
  }
  async function handleRegister(
    name: string,
    email: string,
    password: string,
    inviteCode?: string,
  ) {
    await runWorkspaceAction(
      () => authApi.register({ name, email, password, inviteCode }),
      async (nextAuth) => {
        const merged = {
          ...nextAuth,
          googleEnabled: auth?.googleEnabled ?? false,
        };
        setAuth(merged);
        setPendingInvite(null);
        await refreshWorkspace(merged);
        const fresh = await request(native);
        remember(fresh);
        setStack([]);
        setToast({
          msg: inviteCode
            ? L("Joined family workspace", "পরিবারে যুক্ত হয়েছেন")
            : L("Account created", "অ্যাকাউন্ট তৈরি হয়েছে"),
        });
      },
    );
  }
  async function handleLogout() {
    await runWorkspaceAction(
      async () => {
        await authApi.logout();
        await onClerkSignOut?.();
      },
      async () => {
        clerkSyncedRef.current = null;
        setAuth((prev) => ({
          authenticated: false,
          googleEnabled: prev?.googleEnabled ?? false,
        }));
        setWorkspace(null);
        const fresh = await request(native);
        remember(fresh);
        setStack([]);
        setToast({ msg: L("Signed out", "লগআউট হয়েছে") });
      },
    );
  }
  function applyWorkspaceUpdate(ws: WorkspaceDetails) {
    setWorkspace(ws);
    setAuth((prev) =>
      prev
        ? {
            ...prev,
            activeHouseholdId: ws.activeHouseholdId,
            role: ws.role,
            memberId: ws.memberId,
            households: ws.households,
          }
        : prev,
    );
  }
  async function handleSwitchHousehold(householdId: string) {
    await runWorkspaceAction(
      () => workspaceApi.switchTo(householdId),
      async (ws) => {
        applyWorkspaceUpdate(ws);
        const fresh = await request(native);
        remember(fresh);
        setToast({ msg: L("Switched household", "পরিবার বদলেছে") });
      },
    );
  }
  async function handleCreateHousehold(
    nameEn: string,
    nameBn: string,
    demo: boolean,
  ) {
    await runWorkspaceAction(
      () => workspaceApi.create(nameEn, nameBn, demo),
      async (ws) => {
        applyWorkspaceUpdate(ws);
        const fresh = await request(native);
        remember(fresh);
        setStack([]);
        setToast({ msg: L("Household created", "নতুন পরিবার তৈরি হয়েছে") });
      },
    );
  }
  async function handleCreateInvite(inviteRole: "parent" | "member") {
    await runWorkspaceAction(
      () => workspaceApi.createInvite(inviteRole),
      async () => {
        await refreshWorkspace();
        setToast({ msg: L("Invite link created", "আমন্ত্রণ লিংক তৈরি হয়েছে") });
      },
    );
  }
  async function handleRevokeInvite(code: string) {
    await runWorkspaceAction(
      () => workspaceApi.revokeInvite(code),
      async () => {
        await refreshWorkspace();
        setToast({ msg: L("Invite revoked", "আমন্ত্রণ বাতিল হয়েছে") });
      },
    );
  }
  async function handlePreviewInvite(code: string) {
    await runWorkspaceAction(
      () => workspaceApi.previewInvite(code),
      (preview) => {
        setPendingInvite(preview);
      },
    );
  }
  async function handleJoinInvite(code: string) {
    await runWorkspaceAction(
      () => workspaceApi.join(code),
      async (ws) => {
        applyWorkspaceUpdate(ws);
        setPendingInvite(null);
        const fresh = await request(native);
        remember(fresh);
        setStack([]);
        setToast({ msg: L("Joined shared family", "পরিবারে যুক্ত হয়েছেন") });
      },
    );
  }
  async function handleUpdateMember(
    userId: string,
    patch: { role?: Role; memberId?: string | null },
  ) {
    await runWorkspaceAction(
      () => workspaceApi.updateMember({ userId, ...patch }),
      (ws) => {
        applyWorkspaceUpdate(ws);
        setToast({ msg: L("Permissions updated", "অনুমতি আপডেট হয়েছে") });
      },
    );
  }
  async function handleRemoveMember(userId: string) {
    await runWorkspaceAction(
      () => workspaceApi.removeMember(userId),
      async (res) => {
        if ("leftAll" in res) {
          await authApi.logout().catch(() => {});
          setAuth((prev) => ({
            authenticated: false,
            googleEnabled: prev?.googleEnabled ?? false,
          }));
          setWorkspace(null);
        } else {
          applyWorkspaceUpdate(res);
        }
        const fresh = await request(native);
        remember(fresh);
        setToast({ msg: L("Updated family access", "পরিবারের অ্যাক্সেস আপডেট হয়েছে") });
      },
    );
  }
  function copyText(text: string, msg: string) {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).catch(() => {});
    }
    setToast({ msg });
  }
  async function save(
    a: Action,
    undo?: Action,
    msg = L("Saved", "সংরক্ষিত হয়েছে"),
  ) {
    if (locked.current) return;
    if (offline && !native) {
      setError("offline");
      return;
    }
    setError("");
    locked.current = true;
    setBusy(true);
    try {
      apply(b, a);
      const beforePending = getPendingOutbox().length;
      const fresh = await request(native, b, a);
      const afterPending = getPendingOutbox().length;
      remember(fresh);
      if (afterPending > beforePending) {
        setOffline(true);
        setToast({
          msg: L(
            "Saved offline · will sync automatically",
            "অফলাইনে সংরক্ষিত · অনলাইন হলে সিঙ্ক হবে",
          ),
        });
      } else {
        setToast({ msg, undo });
      }
      setStack([]);
      if (a.type === "expense" || a.type === "reset")
        scroller.current?.scrollTo({ top: 0 });
    } catch (e) {
      const reason = e instanceof Error ? e.message : "database";
      if (reason === "duplicate") setDuplicate(true);
      else if (reason === "stale") {
        setStack([]);
        try {
          remember(await request(native));
        } catch {}
        setError("stale");
      } else
        setError(
          reason in errors
            ? reason
            : e instanceof TypeError
              ? "database"
              : "invalid",
        );
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }
  function submitExpense(e: FormEvent) {
    e.preventDefault();
    if (!found.val) {
      if (
        !editing &&
        query.trim().length >= 3 &&
        !offline &&
        (!native || isNativeCloudSession(native))
      ) {
        void runExtract("text", undefined, undefined, query.trim());
      }
      return;
    }
    const entry = {
      id: editing?.id || uid(),
      cat,
      who: member,
      date,
      note: found.note,
      val: found.val,
      ...(unexpected ? { unexpected: true } : {}),
    };
    if (
      editing &&
      query ===
        (editing.note + " " + num(editing.val).replaceAll(",", "")).trim()
    )
      entry.note = editing.note;
    const known = presets.find((p) =>
      [p.bn, p.en.toLowerCase()].includes(entry.note.toLowerCase()),
    );
    if (known) entry.note = known.en;
    void save(
      { type: "expense", entry, edit: !!editing, confirm: duplicate },
      editing
        ? { type: "expense", entry: editing, edit: true, confirm: true }
        : { type: "remove", id: entry.id },
      L(money(entry.val) + " saved", money(entry.val) + " যোগ হয়েছে"),
    );
  }
  function transfer(target: string) {
    const donor = s.cats
      .filter((c) => c.id !== target && c.left > 0)
      .sort((a, b) => b.left - a.left)[0];
    setFrom(donor?.id || "");
    setTo(target);
    setValue(String(Math.max(0, -category(target).left) || ""));
    open("transfer");
  }
  function heading(label: string, go: string, link = L("See all", "সব দেখুন")) {
    return (
      <div className="section spread">
        <h2>{label}</h2>
        <button className="link" onClick={() => open(go)}>
          {link}
          <ChevronRight size={16} />
        </button>
      </div>
    );
  }
  function row(r: Expense) {
    return (
      <button
        type="button"
        className="entry"
        key={r.id}
        onClick={() => add(undefined, r)}
      >
        <span className={"tile " + r.cat}>
          <Icon id={r.note === "Rickshaw" ? "rickshaw" : r.cat} />
        </span>
        <div>
          <b>{desc(r)}</b>
          {r.unexpected && <small className="ledger-only">{L("Unexpected","জরুরি")}</small>}
          <small className="compact-meta">
            {title(who(r.who))}
            {r.date !== b.date
              ? " · " + num(+r.date.slice(-2)) + " " + month
              : ""}
            {r.unexpected ? " · " + L("Unexpected", "জরুরি") : ""}
          </small>
        </div>
        <span className="ledger-cell">{title(category(r.cat))}</span>
        <span className="ledger-cell">{title(who(r.who))}</span>
        <span className="ledger-cell">{num(+r.date.slice(-2))} {month}</span>
        {amount(r.val)}
      </button>
    );
  }
  function bar(c: (typeof s.cats)[number]) {
    return (
      <button
        className={"cat " + (c.pct >= 0.85 ? "risk" : "")}
        key={c.id}
        onClick={() => open("category", c.id)}
      >
        <span className="tile">
          <Icon id={c.id} />
        </span>
        <div>
          <div className="spread">
            <span>{title(c)}</span>
            <small>
              {money(Math.abs(c.left))}{" "}
              {c.left < 0 ? L("over", "বেশি") : L("left", "বাকি")}
            </small>
          </div>
          <span className="bar">
            <i style={{ width: Math.min(100, c.pct * 100) + "%" }} />
          </span>
        </div>
      </button>
    );
  }
  function trend(target: Budget = b, wide = false) {
    const t = totals(target);
    const mName = new Date(target.date + "T00:00:00Z").toLocaleDateString(
      bn ? "bn-BD" : "en-GB",
      { month: "long", timeZone: "UTC" },
    );
    const diff = Math.floor((t.pool * t.day) / t.days) - t.spent;
    const scale = Math.max(1, t.spent, t.pool),
      x = (n: number) => (340 * n) / t.days,
      y = (n: number) => 144 - (120 * Math.max(0, n)) / scale;
    let total = 0;
    const path =
      "M0 144" +
      t.daily.map((n, i) => " L" + x(i + 1) + " " + y((total += n))).join("");
    return (
      <div className="trend">
        <div className="spread">
          <span className="muted">{L("Left this month", "এ মাসে বাকি")}</span>
          <span className={"pace " + (diff < 0 ? "danger" : "")}>
            {diff < 0 ? (
              <ArrowUpRight size={16} />
            ) : (
              <ArrowDownRight size={16} />
            )}
            {money(Math.abs(diff))}{" "}
            {diff < 0 ? L("over pace", "বেশি") : L("under pace", "কম")}
          </span>
        </div>
        <div className="monthly">{amount(t.remaining)}
          {wide && <small>{money(t.spent)} {L("spent", "খরচ")}</small>}
        </div>
        <div className="plot-wrap">
          <svg
            className="plot"
            role="img"
            aria-label={L(
              "Spending compared with monthly plan",
              "মাসের খরচ ও পরিকল্পনা",
            )}
            viewBox="0 0 342 151"
            preserveAspectRatio={wide ? "none" : undefined}
          >
            <path
              stroke="var(--line)"
              strokeDasharray="2 4"
              d="M0 27H341M0 66H341M0 105H341M0 144H341"
            />
            <path
              stroke="var(--mute)"
              strokeDasharray="5 5"
              strokeWidth="1.5"
              d={"M0 144 L340 " + y(t.pool)}
            />
            <path
              className="plot-area"
              d={path + " V144 Z"}
              fill="var(--accent)"
              opacity=".08"
            />
            <path
              key={target.date + "-" + t.spent}
              className="plot-line"
              pathLength={100}
              d={path}
              stroke="var(--accent)"
              strokeWidth="3"
              fill="none"
              strokeLinejoin="round"
            />
            <circle
              cx={x(t.day)}
              cy={y(t.spent)}
              r="8"
              fill="var(--accent)"
              opacity=".16"
            />
            <circle
              cx={x(t.day)}
              cy={y(t.spent)}
              r="4.8"
              fill="var(--accent)"
              stroke="var(--bg)"
              strokeWidth="2"
            />
            {wide && (
              <path
                d={`M${x(t.day)} ${y(t.spent)}h0.01`}
                stroke="var(--accent)"
                strokeLinecap="round"
                strokeWidth="10"
              />
            )}
            {!wide && (
              <text y="14" fill="var(--accent)" fontSize="13" fontWeight="600">
                {money(t.spent)} {L("spent", "খরচ")}
              </text>
            )}
          </svg>
          <span
            className={"plot-anchor" + (diff < 0 ? " danger" : "")}
            aria-hidden="true"
            style={{
              left: `${(x(t.day) / 342) * 100}%`,
              top: `${(y(t.spent) / 151) * 100}%`,
            }}
          >
            <span className="plot-pulse" />
            <svg
              className="plot-boat"
              width="20"
              height="20"
              viewBox="0 0 26 26"
            >
              <path
                fill="currentColor"
                d="M13 3C7.2 10 7.2 12.8 6.4 16.2Q10 14.5 13 16.2ZM14.8 6.5L20 15.4L14.8 16.2ZM3.5 17.6Q13 20.4 22.5 16.8L19.2 21.2H6.8Z"
              />
            </svg>
          </span>
        </div>
        <div className="spread ticks">
          <span>
            {num(1)} {mName}
          </span>
          <span>
            {target.date === b.date
              ? L("Today", "আজ") + " · " + num(t.day)
              : num(t.day) + " " + mName}
          </span>
          <span>
            {num(t.days)} {mName}
          </span>
        </div>
        <div className="legend">
          <span>{L("Actual", "খরচ")}</span>
          <span>{L("Plan", "পরিকল্পনা")}</span>
        </div>
      </div>
    );
  }

  function expenseForm() {
    const before = s.spent - (editing?.val || 0),
      usedToday = s.today - (editing?.date === b.date ? editing.val : 0);
    const previewPool = s.pool - before - found.val;
    const todaySpent = usedToday + (date === b.date ? found.val : 0);
    const after =
      Math.max(0, Math.floor((previewPool + todaySpent) / s.leftDays)) -
      todaySpent;
    const left =
      category(cat).left + (editing?.cat === cat ? editing.val : 0) - found.val;
    return (
      <form
        onSubmit={submitExpense}
        onChange={() => {
          setError("");
        }}
      >
        <label htmlFor="purchase">
          {L("Purchase and amount", "কী কিনলেন ও কত টাকা")}
        </label>
        <div className="row">
          <input
            id="purchase"
            autoComplete="off"
            maxLength={115}
            placeholder={L("Try bazar 850", "যেমন বাজার ৮৫০")}
            value={query}
            onChange={(e) => typed(e.target.value)}
          />
          {!editing && (!native || isNativeCloudSession(native)) && (
            <>
              <input
                ref={photoInput}
                type="file"
                accept="image/*"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  void handlePhotoSelected(f);
                }}
              />
              <button
                type="button"
                aria-label={L("Scan photo or list", "ছবি বা লিস্ট স্ক্যান")}
                title={L("Scan handwritten list or receipt", "হাতে লেখা লিস্ট বা রসিদের ছবি")}
                className="close"
                disabled={busy || !!scanning || recording}
                onClick={() => photoInput.current?.click()}
              >
                <Camera size={19} />
              </button>
            </>
          )}
          {(canRecord || voice) && (
            <button
              type="button"
              aria-label={
                recording || listen
                  ? L("Stop listening", "শোনা বন্ধ করুন")
                  : L("Voice input", "মুখে বলুন")
              }
              title={L("Speak expense in Bangla or English", "বাংলা বা ইংরেজিতে বলুন")}
              className={"close " + (recording || listen ? "risk" : "")}
              disabled={busy || !!scanning}
              onClick={() => void toggleVoiceCapture()}
            >
              {recording ? <Square size={17} /> : <Mic size={20} />}
            </button>
          )}
        </div>
        {(recording || listen || scanning) && (
          <small className="scan-status">
            {recording
              ? L(
                  `Recording 0:${String(recSec).padStart(2, "0")} · speak naturally, tap stop when done`,
                  `রেকর্ড হচ্ছে ০:${num(recSec).padStart(2, "০")} · বলুন, শেষে বন্ধ করুন`,
                )
              : listen
                ? L("Listening…", "শুনছি…")
                : scanning === "image"
                  ? L("Reading photo…", "ছবি পড়া হচ্ছে…")
                  : L("Understanding…", "হিসাব মিলানো হচ্ছে…")}
          </small>
        )}
        {drafts.length > 0 && (
          <div className="scan-list">
            <div className="spread">
              <b>
                {L(
                  `Found ${drafts.length} items`,
                  `${num(drafts.length)}টি খরচ পাওয়া গেছে`,
                )}
              </b>
              <button
                type="button"
                className="link"
                onClick={() => setDrafts([])}
              >
                {L("Clear", "মুছুন")}
              </button>
            </div>
            {drafts.map((d, idx) => (
              <label key={idx} className="scan-item">
                <input
                  type="checkbox"
                  checked={d.keep}
                  onChange={(e) =>
                    setDrafts((prev) =>
                      prev.map((x, i) =>
                        i === idx ? { ...x, keep: e.target.checked } : x,
                      ),
                    )
                  }
                />
                <span>
                  <b>{d.note || title(category(d.cat))}</b>
                  <small>
                    {title(category(d.cat))}
                    {d.who && active.some((m) => m.id === d.who)
                      ? " · " + title(who(d.who))
                      : ""}
                    {d.unexpected ? " · " + L("Unexpected", "জরুরি") : ""}
                  </small>
                </span>
                {amount(d.val)}
              </label>
            ))}
            <button
              type="button"
              className="primary"
              disabled={busy || !drafts.some((d) => d.keep)}
              onClick={saveDrafts}
            >
              {L(
                `Save ${drafts.filter((d) => d.keep).length} expenses`,
                `${num(drafts.filter((d) => d.keep).length)}টি খরচ যোগ করুন`,
              )}{" "}
              ·{" "}
              {money(
                drafts
                  .filter((d) => d.keep)
                  .reduce((sum, x) => sum + x.val, 0),
              )}
            </button>
          </div>
        )}
        {!editing && (
          <div className="suggest">
            {presets.map((p) => (
              <button
                type="button"
                key={p.en}
                onClick={() => {
                  setQuery(title(p) + " " + num(p.val));
                  setManual(false);
                  setCat(p.cat);
                  setDuplicate(false);
                }}
              >
                {title(p)}
                <br />
                {money(p.val)}
              </button>
            ))}
          </div>
        )}
        <div className="row">
          <label>
            {L("Category", "খাত")}
            <select
              value={cat}
              onChange={(e) => {
                setCat(e.target.value);
                setManual(true);
                setDuplicate(false);
              }}
            >
              {s.cats.map((c) => (
                <option key={c.id} value={c.id}>
                  {title(c)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {L("Spent by", "খরচ করেছেন")}
            <select
              value={member}
              onChange={(e) => {
                setMember(e.target.value);
                setDuplicate(false);
              }}
            >
              {b.members
                .filter((m) => m.active || m.id === editing?.who)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {title(m)}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <label>
          {L("Date", "তারিখ")}
          <input
            type="date"
            required
            value={date}
            min={b.date.slice(0, 8) + "01"}
            max={b.date}
            onChange={(e) => {
              setDate(e.target.value);
              setDuplicate(false);
            }}
          />
        </label>
        <label className="row">
          <input
            type="checkbox"
            checked={unexpected}
            onChange={(e) => setUnexpected(e.target.checked)}
          />
          {L("Unexpected / emergency need", "অপ্রত্যাশিত / জরুরি খরচ")}
        </label>
        <div aria-live="polite" className="review">
          {found.val ? (
            <>
              {line(
                after < 0
                  ? L("Over today’s plan", "আজকের সীমার বেশি")
                  : L("Left today after saving", "যোগ করলে আজ বাকি"),
                Math.abs(after),
              )}
              {left < 0 ? (
                <div className="alert">
                  <CircleAlert size={19} />
                  {title(category(cat))}{" "}
                  {L(
                    "would be " + money(-left) + " over budget.",
                    "খাতে বাজেটের চেয়ে " + money(-left) + " বেশি হবে।",
                  )}
                </div>
              ) : (
                line(title(category(cat)) + L(" left", " খাতে বাকি"), left)
              )}
              {previewPool < 0 && (
                <small className="danger">
                  {L(
                    "This exceeds the monthly plan by ",
                    "মাসিক বাজেটের চেয়ে বেশি ",
                  )}
                  {money(-previewPool)}
                </small>
              )}
            </>
          ) : (
            <small>
              {L(
                "Enter whole taka. You can add amounts like 250+80.",
                "পূর্ণ টাকার অঙ্ক লিখুন। যোগ করতে পারেন যেমন ২৫০+৮০।",
              )}
            </small>
          )}
        </div>
        {duplicate && (
          <p className="danger">
            {L(
              "A similar purchase was just recorded. Add it again?",
              "এই খরচটি একটু আগেই লেখা হয়েছে। আবার যোগ করবেন?",
            )}
          </p>
        )}
        <button
          type="submit"
          className="primary"
          disabled={busy || !found.val || !date}
        >
          {duplicate
            ? L("Add again", "আবার যোগ করুন")
            : editing
              ? L("Save changes", "পরিবর্তন রাখুন")
              : L("Save expense", "খরচ যোগ করুন")}
          {found.val ? " · " + money(found.val) : ""}
        </button>
        {editing && (
          <button
            type="button"
            className="link danger"
            onClick={() => open("delete", editing.id)}
          >
            <Trash2 size={16} />
            {L("Delete expense", "খরচ মুছুন")}
          </button>
        )}
      </form>
    );
  }
  function configForm() {
    const plan = page === "plan",
      bill = page === "bill",
      m = page === "member";
    const obj = plan
      ? b
      : bill
        ? b.bills.find((r) => r.id === id)
        : m
          ? b.members.find((r) => r.id === id)
          : s.cats.find((c) => c.id === id);
    function submit(e: FormEvent<HTMLFormElement>) {
      e.preventDefault();
      const fd = new FormData(e.currentTarget),
        get = (name: string) => String(fd.get(name) || "").trim(),
        en = get("en") || get("bn"),
        bn = get("bn") || en;
      const fields = { en, bn, id: id || uid() };
      if (plan)
        void save({
          type: "plan",
          en,
          bn,
          income: readNumber(get("income")),
          savings: readNumber(get("savings")),
        });
      else if (bill) {
        const dueRaw = get("dueDay");
        const dueNum = dueRaw ? readNumber(dueRaw) : undefined;
        void save({
          type: "bill",
          ...fields,
          amount: readNumber(get("val")),
          paid: fd.has("paid"),
          ...(dueNum && dueNum >= 1 && dueNum <= 31 ? { dueDay: dueNum } : {}),
        });
      }
      else if (m) void save({ type: "member", ...fields });
      else
        void save({
          type: "category",
          ...fields,
          limit: readNumber(get("val")),
        });
    }
    function field(key: string, label: string, n: number) {
      return (
        <label>
          {label}
          <input
            required
            inputMode="numeric"
            maxLength={9}
            name={key}
            defaultValue={num(n).replaceAll(",", "")}
          />
        </label>
      );
    }
    return (
      <form onSubmit={submit}>
        <label>
          {L("Name", "নাম")}
          <input name="en" required maxLength={32} defaultValue={obj?.en} />
        </label>
        <label>
          {L("Bangla name (optional)", "বাংলা নাম (ঐচ্ছিক)")}
          <input name="bn" maxLength={32} defaultValue={obj?.bn} />
        </label>
        {plan ? (
          <>
            {field("income", L("Monthly income", "মাসিক আয়"), b.income)}
            {field(
              "savings",
              L("Monthly savings target", "মাসিক সঞ্চয়ের লক্ষ্য"),
              b.savings,
            )}
          </>
        ) : bill ? (
          <>
            {field(
              "val",
              L("Amount", "টাকার পরিমাণ"),
              b.bills.find((r) => r.id === id)?.amount ?? 0,
            )}
            <label>
              {L("Due day of month (optional)", "মাসের কত তারিখে বিল (ঐচ্ছিক)")}
              <input
                inputMode="numeric"
                maxLength={2}
                name="dueDay"
                placeholder="15"
                defaultValue={
                  b.bills.find((r) => r.id === id)?.dueDay ?? ""
                }
              />
            </label>
            <label className="row">
              <input
                type="checkbox"
                name="paid"
                defaultChecked={b.bills.find((r) => r.id === id)?.paid}
              />
              {L("Paid this month", "এ মাসে পরিশোধিত")}
            </label>
          </>
        ) : m ? null : (
          field(
            "val",
            L("Monthly limit", "মাসিক সীমা"),
            s.cats.find((c) => c.id === id)?.limit ?? 0,
          )
        )}
        <button className="primary" disabled={busy}>
          {L("Save", "সংরক্ষণ করুন")}
        </button>
        {m && id && (
          <button
            type="button"
            className="link danger"
            onClick={() => open("retire", id)}
          >
            {L("Remove member", "সদস্য সরান")}
          </button>
        )}
        {bill && id && (
          <button
            type="button"
            className="link danger"
            onClick={() =>
              void save(
                { type: "removeBill", id },
                undefined,
                L("Bill removed", "বিল মুছে ফেলা হয়েছে"),
              )
            }
          >
            <Trash2 size={15} />
            {L("Delete bill", "বিল মুছুন")}
          </button>
        )}
        {!plan && !bill && !m && id && b.categories.length > 1 && (
          <button
            type="button"
            className="link danger"
            onClick={() =>
              void save(
                { type: "removeCategory", id },
                undefined,
                L("Category removed", "খাত মুছে ফেলা হয়েছে"),
              )
            }
          >
            <Trash2 size={15} />
            {L("Delete category", "খাত মুছুন")}
          </button>
        )}
      </form>
    );
  }
  function content(): [string, ReactNode] {
    const catOpts = s.cats.map((c) => (
      <option value={c.id} key={c.id}>
        {title(c)}
      </option>
    ));
    const planLink = canStructure ? (
      <button className="link" onClick={() => open("plan")}>
        <Pencil size={16} />
        {L("Edit income & savings", "আয় ও সঞ্চয় পরিবর্তন")}
      </button>
    ) : null;
    switch (page) {
      case "auth":
        return [
          L("Family account", "পারিবারিক অ্যাকাউন্ট"),
          <AuthSheet
            key={authMode + (pendingInvite?.code ?? "")}
            L={L}
            busy={busy}
            native={native}
            googleEnabled={auth?.googleEnabled ?? false}
            onClerkSignIn={
              onClerkSignIn
                ? (inviteCode?: string) => {
                    clerkInviteRef.current = inviteCode;
                    setStack([]);
                    onClerkSignIn();
                  }
                : undefined
            }
            serverUrl={serverUrl}
            onSaveServerUrl={(u) => setServerUrlState(setServerUrl(u))}
            initialMode={authMode}
            pendingInvite={pendingInvite}
            onLogin={handleLogin}
            onRegister={handleRegister}
          />,
        ];
      case "invite":
        return [
          L("Invite family", "পরিবারে আমন্ত্রণ"),
          <InviteSheet
            key="invite"
            L={L}
            busy={busy}
            role={currentRole}
            serverUrl={serverUrl}
            workspace={workspace}
            onCreateInvite={handleCreateInvite}
            onRevokeInvite={handleRevokeInvite}
            onCopy={copyText}
          />,
        ];
      case "join":
        return [
          L("Join a family", "পরিবারে যোগ দিন"),
          <JoinSheet
            key={pendingInvite?.code ?? "join"}
            L={L}
            busy={busy}
            preview={pendingInvite}
            onPreview={handlePreviewInvite}
            onJoin={handleJoinInvite}
          />,
        ];
      case "new-household":
        return [
          L("New household", "নতুন পরিবার"),
          <NewHouseholdSheet
            key="new-household"
            L={L}
            busy={busy}
            onCreate={handleCreateHousehold}
          />,
        ];
      case "add":
        return [
          editing
            ? L("Edit expense", "খরচ পরিবর্তন")
            : L("Add expense", "খরচ লিখুন"),
          expenseForm(),
        ];
      case "delete": {
        const r = b.rows.find((x) => x.id === id)!;
        return [
          L("Delete expense?", "খরচ মুছবেন?"),
          <>
            {line(desc(r), r.val)}
            <button
              className="primary destructive"
              onClick={() =>
                void save(
                  { type: "remove", id: r.id },
                  { type: "expense", edit: false, entry: r, confirm: true },
                  L("Deleted", "মুছে ফেলা হয়েছে"),
                )
              }
            >
              {L("Delete", "মুছুন")}
            </button>
          </>,
        ];
      }
      case "history": {
        const rows = b.rows.filter(
          (r) =>
            (!filter || r.cat === filter) &&
            (!person || r.who === person) &&
            [
              r.note,
              desc(r),
              category(r.cat).en,
              category(r.cat).bn,
              String(r.val),
            ]
              .join(" ")
              .toLowerCase()
              .includes(digits(search.toLowerCase().trim())),
        );
        if (high) rows.sort((a, b) => b.val - a.val);
        return [
          month + L(" expenses", " মাসের খরচ"),
          <>
            <input
              aria-label={L("Search", "খুঁজুন")}
              placeholder={L("Search purchases", "খরচ খুঁজুন")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="row">
              <select
                aria-label={L("Category", "খাত")}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">{L("All categories", "সব খাত")}</option>
                {catOpts}
              </select>
              <select
                aria-label={L("Member", "সদস্য")}
                value={person}
                onChange={(e) => setPerson(e.target.value)}
              >
                <option value="">{L("Everyone", "সবাই")}</option>
                {b.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {title(m)}
                  </option>
                ))}
              </select>
            </div>
            <div className="spread">
              <button className="link" onClick={() => setHigh(!high)}>
                {high
                  ? L("Highest first", "বড় অঙ্ক আগে")
                  : L("Newest first", "সাম্প্রতিক আগে")}{" "}
                <ChevronDown size={16} />
              </button>
              {!native && (
                <div className="row" style={{ gap: "14px" }}>
                  <button
                    className="link"
                    onClick={() => exportPdfReport(b, bn)}
                  >
                    <FileText size={16} />
                    {L("PDF report", "পিডিএফ")}
                  </button>
                  <button
                    className="link"
                    onClick={() =>
                      download(
                        [
                          [
                            L("Date", "তারিখ"),
                            L("Note", "বিবরণ"),
                            L("Category", "খাত"),
                            L("Member", "সদস্য"),
                            L("BDT", "টাকা"),
                          ],
                          ...rows.map((r) => [
                            r.date,
                            desc(r),
                            title(category(r.cat)),
                            title(who(r.who)),
                            String(r.val),
                          ]),
                        ],
                        b.date.slice(0, 7),
                      )
                    }
                  >
                    <Download size={16} />
                    CSV
                  </button>
                </div>
              )}
            </div>
            {line(
              L("Total", "মোট"),
              rows.reduce((v, r) => v + r.val, 0),
            )}
            <div className="ledger-head">
              <span>{L("Purchase","খরচ")}</span>
              <span>{L("Category","খাত")}</span>
              <span>{L("Member","সদস্য")}</span>
              <span>{L("Date","তারিখ")}</span>
              <span>{L("Amount","টাকা")}</span>
            </div>
            {rows.length ? (
              rows.map(row)
            ) : (
              <p>{L("No matching expenses.", "কোনো খরচ পাওয়া যায়নি।")}</p>
            )}
          </>,
        ];
      }
      case "details":
        return [
          L("Today’s plan", "আজকের হিসাব"),
          <>
            {line(L("Monthly income", "মাসিক আয়"), b.income)}
            {line(L("Bills & savings", "বিল ও সঞ্চয়"), s.reserved)}
            {line(L("Spending budget", "খরচের বাজেট"), s.pool)}
            {line(
              L("Spent before today", "গতকাল পর্যন্ত খরচ"),
              s.spent - s.today,
            )}
            <p>
              {L(
                "The opening balance is divided across " +
                  num(s.leftDays) +
                  " days, including today.",
                "আজসহ বাকি " +
                  num(s.leftDays) +
                  " দিনে সকালের টাকা ভাগ করা হয়েছে।",
              )}
            </p>
            {line(L("Today’s allowance", "আজকের বরাদ্দ"), s.allowance)}
            {line(L("Spent today", "আজ খরচ"), s.today)}
            {line(
              s.left < 0
                ? L("Over today", "আজ বেশি")
                : L("Left today", "আজ বাকি"),
              Math.abs(s.left),
            )}
            {line(L("Left this month", "এ মাসে বাকি"), s.remaining)}
            {planLink}
            <button className="primary" onClick={() => open("bills")}>
              {L("Bills & savings", "বিল ও সঞ্চয়")}
            </button>
          </>,
        ];
      case "bills":
        return [
          L("Bills & savings", "বিল ও সঞ্চয়"),
          <>
            <p>
              {L(
                "These amounts are already set aside. Marking a bill paid won’t deduct it twice.",
                "এই টাকা আগেই আলাদা করা হয়েছে। বিল পরিশোধ করলে আবার কাটা হবে না।",
              )}
            </p>
            {b.bills.map((r) => {
              const daysUntil =
                r.dueDay !== undefined ? r.dueDay - s.day : null;
              return (
                <div key={r.id} className="line spread">
                  {canStructure ? (
                    <button
                      className="row edit"
                      onClick={() => open("bill", r.id)}
                    >
                      <span>
                        {title(r)}
                        {r.dueDay !== undefined && (
                          <small className="bill-due">
                            {L("Due " + num(r.dueDay), num(r.dueDay) + " তারিখ")}
                            {!r.paid && daysUntil !== null && daysUntil <= 5
                              ? daysUntil < 0
                                ? " · " + L("Overdue", "বাকি")
                                : daysUntil === 0
                                  ? " · " + L("Today", "আজ")
                                  : " · " +
                                    L(
                                      "in " + daysUntil + "d",
                                      num(daysUntil) + " দিনে",
                                    )
                              : ""}
                          </small>
                        )}
                      </span>
                      <Pencil size={14} />
                    </button>
                  ) : (
                    <span className="row edit">
                      <span>
                        {title(r)}
                        {r.dueDay !== undefined && (
                          <small className="bill-due">
                            {L("Due " + num(r.dueDay), num(r.dueDay) + " তারিখ")}
                          </small>
                        )}
                      </span>
                    </span>
                  )}
                  {amount(r.amount)}
                  {canStructure ? (
                    <button
                      className="link"
                      onClick={() =>
                        void save(
                          { type: "bill", ...r, paid: !r.paid },
                          { type: "bill", ...r },
                        )
                      }
                    >
                      {r.paid ? (
                        <>
                          <Check size={16} />
                          {L("Paid", "পরিশোধিত")}
                        </>
                      ) : (
                        L("Mark paid", "পরিশোধ করুন")
                      )}
                    </button>
                  ) : (
                    <small>
                      {r.paid
                        ? L("Paid", "পরিশোধিত")
                        : L("Unpaid", "বাকি")}
                    </small>
                  )}
                </div>
              );
            })}
            {canStructure && (
              <button className="link" onClick={() => open("bill")}>
                <Plus size={17} />
                {L("Add bill", "বিল যোগ করুন")}
              </button>
            )}
            {line(L("Savings target", "সঞ্চয়ের লক্ষ্য"), b.savings)}
            {line(L("Set aside", "আলাদা রাখা হয়েছে"), s.reserved)}
            {planLink}
          </>,
        ];
      case "family":
        return [
          title(b),
          <>
            <WorkspacePanel
              L={L}
              title={title}
              native={native}
              auth={auth}
              workspace={workspace}
              budget={b}
              live={live}
              pendingCount={pendingCount}
              busy={busy}
              onOpenAuth={(mode = "login") => {
                setAuthMode(mode);
                open("auth");
              }}
              onOpenInvite={() => open("invite")}
              onOpenJoin={() => open("join")}
              onOpenNewHousehold={() => open("new-household")}
              onSwitchHousehold={handleSwitchHousehold}
              onUpdateMember={handleUpdateMember}
              onRemoveMember={handleRemoveMember}
              onSyncNow={handleSyncNow}
              onLogout={handleLogout}
            />
            <p>{L("Today’s spending by member", "আজ কে কত খরচ করেছেন")}</p>
            {b.members
              .filter(
                (m) =>
                  m.active ||
                  b.rows.some((r) => r.date === b.date && r.who === m.id),
              )
              .map((m) =>
                canStructure ? (
                  <button
                    key={m.id}
                    className="line spread full"
                    onClick={() => open("member", m.id)}
                  >
                    {title(m)}
                    {!m.active && L(" (removed)", " (সরানো)")}
                    {amount(
                      b.rows
                        .filter((r) => r.who === m.id && r.date === b.date)
                        .reduce((v, r) => v + r.val, 0),
                    )}
                    <Pencil size={15} />
                  </button>
                ) : (
                  <div key={m.id} className="line spread full">
                    <span>
                      {title(m)}
                      {!m.active && L(" (removed)", " (সরানো)")}
                    </span>
                    {amount(
                      b.rows
                        .filter((r) => r.who === m.id && r.date === b.date)
                        .reduce((v, r) => v + r.val, 0),
                    )}
                  </div>
                ),
              )}
            {canStructure && (
              <button className="link" onClick={() => open("member")}>
                <Plus size={16} />
                {L("Add member", "সদস্য যোগ করুন")}
              </button>
            )}
            {planLink}
            {(!native || isNativeCloudSession(native)) && (
              <button className="adv-entry" onClick={() => open("advisor")}>
                <span className="adv-entry-ico" aria-hidden="true">
                  <MessageSquareText size={17} />
                </span>
                <span>
                  <b>{L("Hishab Advisor", "হিসাব পরামর্শক")}</b>
                  <small>
                    {L(
                      "Analyze spending & ask questions about your budget",
                      "আপনার খরচ বিশ্লেষণ ও বাজেট নিয়ে সরাসরি পরামর্শ নিন",
                    )}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
            )}
            <button className="link" onClick={() => open("history")}>
              {L("Expense history", "খরচের ইতিহাস")}
              <ChevronRight size={16} />
            </button>
            <h3>{L("Hishab", "হিসাব")}</h3>
            <p className="muted">
              {auth?.authenticated
                ? native
                  ? L(
                      "Cloud sync active · Expenses sync with your web family and queue offline when you lose signal.",
                      "ক্লাউড সিঙ্ক চালু · খরচ ওয়েব পরিবারের সাথে সিঙ্ক হয় এবং অফলাইনে থাকলে সংরক্ষিত থাকে।",
                    )
                  : L(
                      "Signed in · Your household syncs live across every family member’s device.",
                      "লগইন করা · আপনার পরিবারের হিসাব সবার ডিভাইসে লাইভ সিঙ্ক হয়।",
                    )
                : native
                  ? L(
                      "Offline mode · Sign in above to sync with your shared family workspace.",
                      "অফলাইন মোড · যৌথ পরিবারের সাথে সিঙ্ক করতে উপরে লগইন করুন।",
                    )
                  : L(
                      "Guest mode · Sign in to save this household to your account and invite family members.",
                      "গেস্ট মোড · হিসাব সংরক্ষণ ও পরিবারকে আমন্ত্রণ জানাতে লগইন করুন।",
                    )}
            </p>
            {!native && (
              <>
                <a
                  className="link"
                  href="/downloads/daybreak.apk"
                  download="Hishab.apk"
                >
                  <Download size={17} />
                  {L("Download Android APK", "অ্যান্ড্রয়েড অ্যাপ ডাউনলোড")}
                </a>
                {install && (
                  <button
                    className="link"
                    onClick={() => {
                      void install.prompt();
                      setInstall(undefined);
                    }}
                  >
                    {L("Install web app", "ওয়েব অ্যাপ ইনস্টল করুন")}
                  </button>
                )}
              </>
            )}
            {b.demo && canReset && (
              <>
                <button className="primary" onClick={() => open("start")}>
                  {L("Start my own budget", "নিজের বাজেট শুরু করুন")}
                </button>
                <button className="link" onClick={() => open("reset")}>
                  <RotateCcw size={16} />
                  {L("Reset demo data", "নমুনা হিসাব রিসেট করুন")}
                </button>
              </>
            )}
          </>,
        ];
      case "retire":
        return [
          L("Remove member?", "সদস্য সরাবেন?"),
          <>
            <p>
              {L(
                "Past expenses stay in the ledger.",
                "আগের খরচ হিসাবেই থাকবে।",
              )}
            </p>
            <button
              className="primary destructive"
              onClick={() => void save({ type: "retire", id: id! })}
            >
              {L("Remove", "সরান")}
            </button>
          </>,
        ];
      case "start":
      case "reset":
        return [
          page === "reset"
            ? L("Reset demo?", "রিসেট করবেন?")
            : L("Start fresh?", "নতুন করে শুরু করবেন?"),
          <>
            <p>
              {L(
                "All changes to this month’s sample household will be erased. This cannot be undone.",
                "এ মাসের নমুনা পরিবারের সব পরিবর্তন মুছে যাবে। পরে আর ফিরিয়ে আনা যাবে না।",
              )}
            </p>
            <button
              className="primary destructive"
              onClick={() =>
                void save({ type: "reset", demo: page === "reset" })
              }
            >
              {page === "reset"
                ? L("Reset demo", "রিসেট করুন")
                : L("Clear sample & start", "নমুনা মুছে শুরু করুন")}
            </button>
          </>,
        ];
      case "plan":
        return [L("Household plan", "পরিবারের পরিকল্পনা"), configForm()];
      case "bill":
        return [L("Fixed bill", "নির্দিষ্ট বিল"), configForm()];
      case "member":
        return [L("Family member", "পরিবারের সদস্য"), configForm()];
      case "limit":
        return [
          id ? L("Edit category", "খাত পরিবর্তন") : L("New category", "নতুন খাত"),
          configForm(),
        ];
      case "advisor":
        return [
          L("Hishab Advisor", "হিসাব পরামর্শক"),
          <AdvisorSheet
            key={b.version + "-" + b.date}
            budget={b}
            bn={bn}
            native={native}
            L={L}
            money={money}
            num={num}
            title={title}
            onNavigate={(target) => open(target)}
            onDownloadPdf={() => exportPdfReport(b, bn)}
          />,
        ];
      case "budgets":
        return [
          month + L(" budgets", " বাজেট"),
          <>
            {line(L("Income", "আয়"), b.income)}
            {line(L("Bills & savings", "বিল ও সঞ্চয়"), s.reserved)}
            {line(L("Available for expenses", "খরচের বাজেট"), s.pool)}
            <div className={s.unallocated < 0 ? "danger" : ""}>
              {line(
                s.unallocated < 0
                  ? L("Overallocated", "অতিরিক্ত বরাদ্দ")
                  : L("Unallocated", "বরাদ্দ বাকি"),
                Math.abs(s.unallocated),
              )}
            </div>
            <div className="spread">
              {planLink}
              <button className="link" onClick={() => open("bills")}>
                {L("Bills", "বিল")}
                <ChevronRight size={16} />
              </button>
            </div>
            {s.cats.map(bar)}
            {canStructure && (
              <button className="link" onClick={() => open("limit")}>
                <Plus size={16} />
                {L("Add category", "খাত যোগ করুন")}
              </button>
            )}
            {b.transfers.length > 0 && (
              <>
                <h3>{L("Transfer history", "স্থানান্তরের ইতিহাস")}</h3>
                {b.transfers.map((t, i) => (
                  <div key={i}>
                    {line(
                      title(category(t.from)) + " → " + title(category(t.to)),
                      t.amount,
                    )}
                  </div>
                ))}
              </>
            )}
          </>,
        ];
      case "category": {
        const c = category(id!);
        return [
          title(c),
          <>
            {line(L("Budget", "বরাদ্দ"), c.limit)}
            {line(L("Spent", "খরচ"), c.used)}
            {line(
              c.left < 0 ? L("Over budget", "বাজেটের বেশি") : L("Left", "বাকি"),
              Math.abs(c.left),
            )}
            <p>
              {c.left < 0
                ? L(
                    "This category is over its limit. Move money from another category to cover it.",
                    "খরচ সীমা ছাড়িয়েছে। অন্য খাতের টাকা এনে ঘাটতি পূরণ করুন।",
                  )
                : c.left === 0
                  ? L(
                      "No money left in this category.",
                      "এই খাতে আর টাকা বাকি নেই।",
                    )
                  : L(
                      "Keep spending around " +
                        money(c.cap) +
                        " a day for " +
                        num(s.leftDays) +
                        " days.",
                      "বাকি " +
                        num(s.leftDays) +
                        " দিনে দৈনিক " +
                        money(c.cap) +
                        " এর মধ্যে খরচ রাখুন।",
                    )}
            </p>
            {c.left > 0 && c.runsOut < s.days && (
              <p className="danger">
                {L(
                  "At this pace, the budget may run out by " +
                    month +
                    " " +
                    num(c.runsOut) +
                    ".",
                  "এই হারে চললে " +
                    num(c.runsOut) +
                    " " +
                    month +
                    " নাগাদ বাজেট শেষ হতে পারে।",
                )}
              </p>
            )}
            {canStructure && (
              <>
                {c.left < 0 &&
                  ins.rebalance &&
                  ins.rebalance.to.id === c.id && (
                    <button
                      className="primary center"
                      disabled={busy}
                      onClick={() =>
                        void save(
                          {
                            type: "transfer",
                            from: ins.rebalance!.from.id,
                            to: c.id,
                            amount: ins.rebalance!.amount,
                          },
                          undefined,
                          L("Budget rebalanced", "বাজেট সমন্বয় হয়েছে"),
                        )
                      }
                    >
                      <ArrowLeftRight size={18} />
                      {L(
                        `Cover ${money(ins.rebalance.amount)} from ${title(ins.rebalance.from)}`,
                        `${title(ins.rebalance.from)} থেকে ${money(ins.rebalance.amount)} আনুন`,
                      )}
                    </button>
                  )}
                <button
                  className={
                    c.left < 0 && ins.rebalance?.to.id === c.id
                      ? "link"
                      : "primary center"
                  }
                  onClick={() => transfer(c.id)}
                >
                  <ArrowLeftRight size={18} />
                  {L("Move money here", "অন্য খাত থেকে আনুন")}
                </button>
                <button className="link" onClick={() => open("limit", c.id)}>
                  <Pencil size={16} />
                  {L("Edit limit", "সীমা পরিবর্তন")}
                </button>
              </>
            )}
            <button
              className="link"
              onClick={() => add(undefined, undefined, c.id)}
            >
              <Plus size={16} />
              {L("Add expense", "খরচ লিখুন")}
            </button>
            {b.rows.filter((r) => r.cat === c.id).map(row)}
          </>,
        ];
      }
      case "transfer": {
        const v = readNumber(value),
          funds = from ? category(from).left : 0;
        return [
          L("Move budget", "বরাদ্দ স্থানান্তর"),
          <>
            <label>
              {L("From", "যে খাত থেকে")}
              <select value={from} onChange={(e) => setFrom(e.target.value)}>
                <option value="">{L("Select category", "খাত বাছুন")}</option>
                {s.cats
                  .filter((c) => c.left > 0 && c.id !== to)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {title(c)} · {money(c.left)}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              {L("To", "যে খাতে")}
              <select
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  if (from === e.target.value) setFrom("");
                }}
              >
                {catOpts}
              </select>
            </label>
            <label>
              {L("Amount", "টাকা")}
              <input
                inputMode="numeric"
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
            </label>
            <small>
              {!from
                ? L(
                    "Select a category with unused funds.",
                    "বাকি টাকা আছে এমন খাত বাছুন।",
                  )
                : v > funds
                  ? L(
                      "More than the available amount.",
                      "বাকি টাকার চেয়ে বেশি।",
                    )
                  : L(
                      "The total budget stays the same.",
                      "মোট বাজেট একই থাকবে।",
                    )}
            </small>
            <button
              className="primary"
              disabled={busy || !(v > 0 && v <= funds)}
              onClick={() =>
                void save(
                  { type: "transfer", from, to, amount: v },
                  undefined,
                  L("Budget updated", "বাজেট বদলেছে"),
                )
              }
            >
              {L("Move", "স্থানান্তর করুন")} {v > 0 && money(v)}
            </button>
          </>,
        ];
      }
      default: {
        const viewBudget = archivedBudget ?? b;
        const vt = totals(viewBudget);
        const vi = insights(viewBudget);
        const currentYm = b.date.slice(0, 7);
        const viewYm = viewBudget.date.slice(0, 7);
        const isCurrentMonth = viewYm === currentYm;
        const viewMonthName = new Date(
          viewBudget.date + "T00:00:00Z",
        ).toLocaleDateString(bn ? "bn-BD" : "en-GB", {
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        });
        const priorSummary = months.find((m) => m.month < viewYm);
        const momDiff =
          priorSummary && priorSummary.spent > 0
            ? vt.spent - priorSummary.spent
            : null;
        const momPct =
          momDiff !== null && priorSummary && priorSummary.spent > 0
            ? Math.round((Math.abs(momDiff) / priorSummary.spent) * 100)
            : null;
        const digest = buildFamilyDigest(viewBudget);
        const waHref = `https://wa.me/?text=${encodeURIComponent(digest)}`;
        return [
          viewMonthName,
          <>
            {months.length > 1 && (
              <div className="month-pills" role="tablist">
                {months.slice(0, 6).map((m) => {
                  const label = new Date(
                    m.month + "-01T00:00:00Z",
                  ).toLocaleDateString(bn ? "bn-BD" : "en-GB", {
                    month: "short",
                    year: "2-digit",
                    timeZone: "UTC",
                  });
                  const selected = m.month === viewYm;
                  return (
                    <button
                      key={m.month}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      className={"month-pill" + (selected ? " active" : "")}
                      onClick={() => void selectInsightMonth(m.month)}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
            {momDiff !== null && momPct !== null && priorSummary && (
              <div className={"mom-chip" + (momDiff > 0 ? " risk" : "")}>
                {momDiff <= 0
                  ? L(
                      `${money(-momDiff)} less than ${priorSummary.month} (${momPct}% lower)`,
                      `${priorSummary.month}-এর চেয়ে ${money(-momDiff)} কম (${num(momPct)}%)`,
                    )
                  : L(
                      `${money(momDiff)} more than ${priorSummary.month} (${momPct}% higher)`,
                      `${priorSummary.month}-এর চেয়ে ${money(momDiff)} বেশি (${num(momPct)}%)`,
                    )}
              </div>
            )}
            {trend(viewBudget)}
            {line(L("Budget", "মোট বাজেট"), vt.pool)}
            {line(L("Spent", "খরচ"), vt.spent)}
            {line(L("Remaining", "বাকি"), vt.remaining)}
            {isCurrentMonth && (
              <div className="insight-card">
                <div className="spread">
                  <small>{L("Daily average", "দৈনিক গড়")}</small>
                  <b>{money(vi.dailyAvg)}/d</b>
                </div>
                <div className="spread">
                  <small>{L("Projected month-end", "মাস শেষে সম্ভাব্য")}</small>
                  <b className={vi.projectedRemaining < 0 ? "danger" : ""}>
                    {money(Math.abs(vi.projectedRemaining))}{" "}
                    {vi.projectedRemaining < 0
                      ? L("over", "বেশি")
                      : L("left", "বাকি")}
                  </b>
                </div>
                {viewBudget.savings > 0 && (
                  <small className={vi.savingsAtRisk > 0 ? "danger" : "muted"}>
                    {vi.savingsAtRisk > 0
                      ? L(
                          `${money(vi.savingsAtRisk)} of your ${money(viewBudget.savings)} savings is at risk. Keep daily under ${money(vt.allowance)}.`,
                          `এই হারে ${money(viewBudget.savings)} সঞ্চয়ের ${money(vi.savingsAtRisk)} ঝুঁকিতে। দৈনিক ${money(vt.allowance)}-এর মধ্যে থাকুন।`,
                        )
                      : L(
                          `Your ${money(viewBudget.savings)} savings goal is on track.`,
                          `আপনার ${money(viewBudget.savings)} সঞ্চয়ের লক্ষ্য ঠিক পথে আছে।`,
                        )}
                  </small>
                )}
              </div>
            )}
            {vi.byMember.some((m) => m.used > 0) && (
              <div className="insight-block">
                <h3>{L("By family member", "সদস্য অনুযায়ী খরচ")}</h3>
                {vi.byMember
                  .filter((m) => m.used > 0)
                  .map((m) => (
                    <div key={m.id} className="member-bar">
                      <div className="spread">
                        <span>{title(m)}</span>
                        <small>
                          {money(m.used)} · {num(Math.round(m.pct * 100))}%
                        </small>
                      </div>
                      <span className="bar">
                        <i
                          style={{
                            width: Math.min(100, m.pct * 100) + "%",
                          }}
                        />
                      </span>
                    </div>
                  ))}
              </div>
            )}
            {vi.unexpectedTotal > 0 &&
              line(
                L(
                  `Unexpected needs (${vi.unexpectedCount})`,
                  `অপ্রত্যাশিত খরচ (${num(vi.unexpectedCount)})`,
                ),
                vi.unexpectedTotal,
              )}
            {(!native || isNativeCloudSession(native)) && (
              <button
                type="button"
                className="adv-entry"
                onClick={() => open("advisor")}
              >
                <span className="adv-entry-ico" aria-hidden="true">
                  <MessageSquareText size={17} />
                </span>
                <span>
                  <b>{L("Ask Hishab Advisor", "হিসাব পরামর্শককে জিজ্ঞাসা করুন")}</b>
                  <small>
                    {L(
                      "Chat about your spending pace, savings & where to cut back",
                      "খরচের গতি, সঞ্চয় ও কোথায় কমানো যাবে তা নিয়ে কথা বলুন",
                    )}
                  </small>
                </span>
                <ChevronRight size={16} />
              </button>
            )}
            <div className="row ws-actions">
              {!native && (
                <button
                  type="button"
                  className="link"
                  onClick={() => exportPdfReport(viewBudget, bn)}
                >
                  <FileText size={15} />
                  {L("Download PDF report", "পিডিএফ রিপোর্ট")}
                </button>
              )}
              <a
                className="link"
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Share2 size={15} />
                {L("Share on WhatsApp", "হোয়াটসঅ্যাপে শেয়ার")}
              </a>
              <button
                type="button"
                className="link"
                onClick={() =>
                  copyText(
                    digest,
                    L("Family summary copied", "সারাংশ কপি হয়েছে"),
                  )
                }
              >
                <Copy size={15} />
                {L("Copy summary", "সারাংশ কপি")}
              </button>
            </div>
            {isCurrentMonth && (
              <>
                <button className="primary" onClick={() => open("budgets")}>
                  {L("Review budgets", "বাজেট দেখুন")}
                </button>
                <button className="link" onClick={() => open("history")}>
                  {L("All expenses", "সব খরচ")}
                  <ChevronRight size={16} />
                </button>
              </>
            )}
          </>,
        ];
      }
    }
  }

  const [headingText, body] = page ? content() : ["", null];
  const errorBox = error ? (
    <p className="alert" role="alert">
      {L(...(errors[error] ?? errors.database))}
    </p>
  ) : null;
  const navItems = [
    ["Home", "হোম", House, () => scroller.current?.scrollTo({ top: 0 })],
    ["Budgets", "বাজেট", Wallet, () => open("budgets")],
    ["Add expense", "খরচ লিখুন", Plus, () => add()],
    ["Insights", "বিশ্লেষণ", ChartNoAxesCombined, () => open("insights")],
    ["Family", "পরিবার", UsersRound, () => open("family")],
  ] as const;
  return (
    <main
      lang={bn ? "bn" : "en"}
      className={"phone a" + (night ? " night" : "")}
    >
      <div className="scroll" ref={scroller}>
        <header className="spread">
          <button className="row family" onClick={() => open("family")}>
            <span className="crest">
              <svg
                width="26"
                height="26"
                viewBox="0 0 26 26"
                aria-hidden="true"
              >
                <path
                  fill="currentColor"
                  d="M13 2C6 10 6 13 5 17Q9 15 13 17ZM15 6L21 16L15 17ZM2 18Q13 21 24 17L20 22H6Z"
                />
              </svg>
            </span>
            <span>{title(b)}</span>
            {auth?.authenticated && live && (
              <span
                className="live-dot"
                title={L("Live family sync active", "লাইভ সিঙ্ক চালু")}
              />
            )}
            <ChevronDown size={15} />
          </button>
          <div className="desktop-links" role="navigation" aria-label={L("Household","পরিবার")}>
            <button onClick={()=>open("history")}><ReceiptText size={17}/>{L("Expenses","খরচ")}</button>
            <button onClick={()=>open("budgets")}><Wallet size={17}/>{L("Budgets","বাজেট")}</button>
            <button onClick={()=>open("bills")}><CalendarClock size={17}/>{L("Bills","বিল")}</button>
            <button onClick={()=>open("insights")}><ChartNoAxesCombined size={17}/>{L("Insights","বিশ্লেষণ")}</button>
          </div>
          <div className="row controls">
            {auth?.authenticated && auth.user ? (
              <button
                className="acct-pill"
                aria-label={L("Account & family", "অ্যাকাউন্ট ও পরিবার")}
                onClick={() => open("family")}
              >
                <span className="acct-dot">
                  {auth.user.name.slice(0, 1).toUpperCase()}
                </span>
              </button>
            ) : (
              <button
                className="acct-signin"
                onClick={() => {
                  setAuthMode("login");
                  open("auth");
                }}
              >
                <LogIn size={15} />
                <span>{L("Sign in", "লগইন")}</span>
              </button>
            )}
            <button
              onClick={() => {
                localStorage.setItem("bn", bn ? "0" : "1");
                setBn(!bn);
              }}
            >
              <span className="locale">{L("বাংলা", "English")}</span>
            </button>
            <button
              className="theme"
              aria-label={
                night ? L("Light mode", "আলো") : L("Dark mode", "অন্ধকার")
              }
              onClick={() => {
                localStorage.setItem("night", night ? "0" : "1");
                setNight(!night);
              }}
            >
              {night ? <Sun /> : <Moon />}
            </button>
            <button className="primary center desk" onClick={() => add()}>
              <Plus size={20} />
              {L("Add expense", "খরচ লিখুন")}
            </button>
          </div>
        </header>
        {offline && (
          <div role="status" className="alert">
            {L(...errors.offline)}
            <button className="link" onClick={() => void load()}>
              {L("Retry", "আবার চেষ্টা")}
            </button>
          </div>
        )}
        <div className="workspace">
          <div className="daily">
            <div className="sky">
              <button className="balance" onClick={() => open("details")}>
                <div className="labelday">
                  {s.left < 0
                    ? L("Over today’s plan", "আজকের সীমার বেশি")
                    : L("Left to spend today", "আজ আর খরচ করতে পারেন")}
                  <Info size={16} />
                </div>
                <div
                  className={
                    "big" + (Math.abs(s.left) > 99999 ? " compact" : "")
                  }
                  key={s.left}
                >
                  <span className="tk">৳</span>
                  {num(Math.abs(s.left))}
                </div>
                <div className="details">
                  {L(
                    money(s.today) + " spent of " + money(s.allowance),
                    money(s.allowance) + " থেকে খরচ হয়েছে " + money(s.today),
                  )}
                </div>
              </button>
              <img
                className="river"
                src={night ? "/night.svg" : "/day.svg"}
                alt=""
              />
            </div>
            <div className="pad">
              <div className="duo">
                <button onClick={() => open("details")}>
                  <small className="mobile-summary">{L("Left this month", "এ মাসে বাকি")}</small>
                  <span className="mobile-summary">{amount(s.remaining)}</span>
                  <small className="desktop-summary">{L("Monthly income", "মাসিক আয়")}</small>
                  <span className="desktop-summary">{amount(b.income)}</span>
                </button>
                <button onClick={() => open("bills")}>
                  <small>
                    {L("Bills & savings", "বিল ও সঞ্চয়")}{" "}
                    <ShieldCheck size={15} />
                  </small>
                  {amount(s.reserved)}
                </button>
              </div>
              <div className="activity-panel">
              {s.pool <= 0 || s.unallocated < 0 || s.remaining < 0 ? (
                <button
                  className="alert"
                  onClick={() => open(!b.income ? "plan" : "budgets")}
                >
                  <CircleAlert size={20} />
                  {!b.income
                    ? L(
                        "Set monthly income to get started",
                        "শুরু করতে মাসিক আয় লিখুন",
                      )
                    : s.remaining < 0
                      ? L("Over monthly budget by ", "মাসিক বাজেটের বেশি ") +
                        money(-s.remaining)
                      : L("Review your spending plan", "খরচের পরিকল্পনা দেখুন")}
                  <ChevronRight className="end" size={17} />
                </button>
              ) : (
                alertCat ? (
                  <button
                    className="alert"
                    onClick={() => open("category", alertCat.id)}
                  >
                    <Icon id={alertCat.id} />
                    <span>
                      {title(alertCat)} · {money(Math.abs(alertCat.left))}{" "}
                      {alertCat.left < 0
                        ? L("over", "বেশি")
                        : L("left", "বাকি")}
                      <small>
                        {alertCat.left < 0 &&
                        canStructure &&
                        ins.rebalance?.to.id === alertCat.id
                          ? L(
                              `Tap to cover from ${title(ins.rebalance.from)}`,
                              `${title(ins.rebalance.from)} থেকে সমন্বয় করুন`,
                            )
                          : alertCat.left < 0
                            ? L("Review the budget", "বাজেট দেখুন")
                            : L(
                                "For the next " + s.leftDays + " days",
                                "আগামী " + num(s.leftDays) + " দিনের জন্য",
                              )}
                      </small>
                    </span>
                    <ChevronRight size={17} className="end" />
                  </button>
                ) : (
                  ins.upcomingBills[0] && (
                    <button
                      className="alert bill-alert"
                      onClick={() => open("bills")}
                    >
                      <CalendarClock size={19} />
                      <span>
                        {title(ins.upcomingBills[0])} ·{" "}
                        {money(ins.upcomingBills[0].amount)}
                        <small>
                          {ins.upcomingBills[0].daysUntil < 0
                            ? L("Bill overdue · Mark paid", "বিল বাকি · পরিশোধ করুন")
                            : ins.upcomingBills[0].daysUntil === 0
                              ? L("Due today · Mark paid", "আজই বিল · পরিশোধ করুন")
                              : L(
                                  `Due in ${ins.upcomingBills[0].daysUntil} day(s)`,
                                  `${num(ins.upcomingBills[0].daysUntil)} দিনের মধ্যে বিল`,
                                )}
                        </small>
                      </span>
                      <ChevronRight size={17} className="end" />
                    </button>
                  )
                )
              )}
              <div className="section spread">
                <h2>{L("Quick add", "দ্রুত খরচ লিখুন")}</h2>
                <button className="link" onClick={() => add()}>
                  <Plus size={16} />
                  {L("Custom", "অন্য খরচ")}
                </button>
              </div>
              <div className="repeat">
                {quickChips.map((p) => (
                  <button
                    key={p.en + p.cat}
                    className="row"
                    disabled={busy}
                    onClick={() => quickLog(p)}
                  >
                    <span className={"tile " + p.cat}>
                      <Icon id={p.en === "Rickshaw" ? "rickshaw" : p.cat} />
                    </span>
                    <span>
                      {title(p)}
                      {amount(p.val)}
                    </span>
                  </button>
                ))}
              </div>
              {heading(L("Today’s expenses", "আজকের খরচ"), "history")}
              {s.today ? (
                b.rows
                  .filter((r) => r.date === b.date)
                  .slice(0, 3)
                  .map(row)
              ) : (
                <p className="muted">
                  {L("No purchases today.", "আজ কোনো খরচ নেই।")}
                </p>
              )}
              {b.demo && canReset && (
                <button className="link sample" onClick={() => open("start")}>
                  {L(
                    "Sample household · Start my own budget",
                    "নমুনা পরিবার · নিজের বাজেট শুরু করুন",
                  )}
                  <ChevronRight size={15} />
                </button>
              )}
              </div>
            </div>
          </div>
          <div className="monthlyCol desk">
            <div className="pace-panel">
            {heading(
              month + L(" spending", " মাসের খরচ"),
              "insights",
              L("Details", "বিস্তারিত"),
            )}
            {trend(b,true)}
            </div>
            <div className="budget-panel">
            {heading(L("Budgets", "বাজেট"), "budgets")}
            {s.cats.map(bar)}
            </div>
          </div>
        </div>
        {!native && !installed && !hideInstall && (
          <footer className="install-foot">
            <div className="install-brand">
              <span className="install-icon" aria-hidden="true">
                <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
                  <rect
                    x="8"
                    y="3.5"
                    width="16"
                    height="25"
                    rx="4"
                    stroke="currentColor"
                    strokeWidth="1.75"
                  />
                  <line
                    x1="13.5"
                    y1="25"
                    x2="18.5"
                    y2="25"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                  />
                  <g className="install-drop">
                    <path
                      d="M16 9v7.5m0 0-3-3m3 3 3-3"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </g>
                  <path
                    className="install-wave"
                    d="M10.5 21.2q2.7-1.1 5.5 0t5.5 0"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    opacity=".65"
                  />
                </svg>
              </span>
              <div>
                <b>{L("Install Hishab on your phone", "ফোনে হিসাব ইনস্টল করুন")}</b>
                <small>
                  {L(
                    "1-tap expense entry, offline mode & live family sync",
                    "এক ট্যাপেই খরচ লেখা, অফলাইন সুবিধা ও লাইভ সিঙ্ক",
                  )}
                </small>
              </div>
            </div>
            <div className="install-actions">
              {install ? (
                <>
                  <button
                    type="button"
                    className="install-btn"
                    onClick={() => {
                      void install.prompt();
                      setInstall(undefined);
                    }}
                  >
                    <Download size={15} />
                    {L("Install app", "ইনস্টল করুন")}
                  </button>
                  <a
                    className="link"
                    href="/downloads/daybreak.apk"
                    download="Hishab.apk"
                  >
                    APK
                  </a>
                </>
              ) : (
                <a
                  className="install-btn"
                  href="/downloads/daybreak.apk"
                  download="Hishab.apk"
                >
                  <Download size={15} />
                  {L("Get Android app", "অ্যান্ড্রয়েড অ্যাপ")}
                </a>
              )}
              <button
                type="button"
                className="install-dismiss"
                aria-label={L("Dismiss", "বন্ধ করুন")}
                onClick={() => {
                  setHideInstall(true);
                  try {
                    localStorage.setItem("hishab-install-hide", "1");
                  } catch {}
                }}
              >
                <X size={16} />
              </button>
            </div>
          </footer>
        )}
      </div>
      <nav>
        {navItems.map(([en, n, Symbol, tap], i) => (
          <button
            key={en}
            onClick={tap}
            className={i === 0 ? "home" : i === 2 ? "add" : ""}
            aria-label={L(en, n)}
          >
            <Symbol size={i === 2 ? 28 : 21} />
            {i !== 2 && L(en, n)}
          </button>
        ))}
      </nav>
      {!page && (!native || isNativeCloudSession(native)) && (
        <button
          type="button"
          className="adv-fab"
          aria-label={L("Ask Hishab Advisor", "হিসাব পরামর্শক")}
          title={L("Ask Hishab Advisor", "হিসাব পরামর্শক")}
          onClick={() => open("advisor")}
        >
          <svg className="adv-doodle" viewBox="0 0 32 32" fill="none" aria-hidden="true">
            <g className="adv-doodle-bubble">
              <rect
                x="5"
                y="6"
                width="22"
                height="17"
                rx="7"
                stroke="currentColor"
                strokeWidth="2.2"
              />
              <path
                d="M11 23l-2.5 3.5L15 23"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <g className="adv-doodle-eyes">
                <circle cx="12.5" cy="14.5" r="1.6" fill="currentColor" />
                <circle cx="19.5" cy="14.5" r="1.6" fill="currentColor" />
              </g>
            </g>
          </svg>
          <span className="adv-fab-label">{L("Advisor", "পরামর্শক")}</span>
        </button>
      )}
      {toast && (
        <div className="toast spread" role="status">
          {toast.msg}
          {toast.undo ? (
            <button
              className="row"
              onClick={() =>
                void save(
                  toast.undo!,
                  undefined,
                  L("Undone", "ফিরিয়ে নেওয়া হয়েছে"),
                )
              }
            >
              <Undo2 size={17} />
              {L("Undo", "ফিরিয়ে নিন")}
            </button>
          ) : (
            <button
              aria-label={L("Close", "বন্ধ করুন")}
              onClick={() => setToast(undefined)}
            >
              <X size={16} />
            </button>
          )}
        </div>
      )}
      {!page && error && !offline && (
        <button className="toast" role="alert" onClick={() => setError("")}>
          {L(...(errors[error] ?? errors.database))} <X size={16} />
        </button>
      )}
      {page && (
        <dialog
          ref={dialog}
          className="sheet"
          data-page={page}
          aria-labelledby="sheet-title"
          onCancel={(e) => {
            e.preventDefault();
            close();
          }}
          onClick={(e) => {
            if (e.target === dialog.current) {
              const box = e.currentTarget.getBoundingClientRect();
              if (
                e.clientY < box.top ||
                e.clientX < box.left ||
                e.clientX > box.right ||
                e.clientY > box.bottom
              )
                close(true);
            }
          }}
        >
          <div key={page + id} className="sheetbody">
            <div className="spread">
              <div className="row">
                {stack.length > 1 && (
                  <button
                    className="close"
                    aria-label={L("Back", "ফিরে যান")}
                    onClick={() => close()}
                  >
                    <ArrowLeft size={19} />
                  </button>
                )}
                <h2 id="sheet-title">{headingText}</h2>
              </div>
              <button
                aria-label={L("Close", "বন্ধ করুন")}
                className="close"
                onClick={() => close(true)}
              >
                <X size={19} />
              </button>
            </div>
            <fieldset disabled={busy}>{body}</fieldset>
            {errorBox}
          </div>
        </dialog>
      )}
    </main>
  );
}
