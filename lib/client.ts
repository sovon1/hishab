import {
  initial,
  roll,
  apply,
  dayInDhaka,
  type Action,
  type Budget,
} from "./budget";
import type { Role } from "./permissions";

declare const __DAYBREAK_API_URL__: string | undefined;

export const storageKey = "daybreak-v1";
const SERVER_URL_KEY = "daybreak-server-url";
const MOBILE_TOKEN_KEY = "daybreak-mobile-token";
const OUTBOX_KEY = "daybreak-outbox-v1";

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
};

export type HouseholdSummary = {
  id: string;
  nameEn: string;
  nameBn: string;
  role: Role;
  memberId: string | null;
  memberCount: number;
};

export type AuthState = {
  authenticated: boolean;
  googleEnabled: boolean;
  user?: AuthUser;
  activeHouseholdId?: string;
  role?: Role;
  memberId?: string | null;
  households?: HouseholdSummary[];
  sessionToken?: string;
};

export type WorkspaceMember = {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: Role;
  memberId: string | null;
  joinedAt: number;
};

export type WorkspaceInvite = {
  code: string;
  role: "parent" | "member";
  expiresAt: number;
  maxUses: number;
  uses: number;
  createdAt: number;
};

export type WorkspaceDetails = {
  activeHouseholdId: string;
  role: Role;
  memberId: string | null;
  households: HouseholdSummary[];
  members: WorkspaceMember[];
  invites: WorkspaceInvite[];
};

export type InvitePreview = {
  code: string;
  householdNameEn: string;
  householdNameBn: string;
  role: "parent" | "member";
  memberCount: number;
  expiresAt: number;
};

export type StreamPayload = {
  version?: number;
  kind?: "budget" | "workspace";
  actorName?: string | null;
  self?: boolean;
};

export function getDefaultServerUrl(): string {
  try {
    if (typeof __DAYBREAK_API_URL__ === "string" && __DAYBREAK_API_URL__) {
      return __DAYBREAK_API_URL__.replace(/\/+$/, "");
    }
  } catch {
    // Not defined in Next.js web build.
  }
  return "";
}

export function getServerUrl(): string {
  if (typeof localStorage === "undefined") return getDefaultServerUrl();
  const saved = localStorage.getItem(SERVER_URL_KEY)?.trim();
  if (saved) return saved.replace(/\/+$/, "");
  return getDefaultServerUrl();
}

export function setServerUrl(url: string): string {
  const cleaned = url.trim().replace(/\/+$/, "");
  if (typeof localStorage !== "undefined") {
    if (cleaned) localStorage.setItem(SERVER_URL_KEY, cleaned);
    else localStorage.removeItem(SERVER_URL_KEY);
  }
  return cleaned;
}

export function getMobileToken(): string {
  if (typeof localStorage === "undefined") return "";
  return localStorage.getItem(MOBILE_TOKEN_KEY) || "";
}

export function setMobileToken(token: string | null): void {
  if (typeof localStorage === "undefined") return;
  if (token) localStorage.setItem(MOBILE_TOKEN_KEY, token);
  else localStorage.removeItem(MOBILE_TOKEN_KEY);
}

export function getApiBase(native: boolean): string {
  if (!native) return "";
  return getServerUrl();
}

export function isCloudEnabled(native: boolean): boolean {
  if (!native) return true;
  return Boolean(getServerUrl());
}

export function isNativeCloudSession(native: boolean): boolean {
  return native && Boolean(getServerUrl() && getMobileToken());
}

export function getPendingOutbox(): Action[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const raw = localStorage.getItem(OUTBOX_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Action[]) : [];
  } catch {
    return [];
  }
}

function saveOutbox(actions: Action[]): void {
  if (typeof localStorage === "undefined") return;
  try {
    if (actions.length) localStorage.setItem(OUTBOX_KEY, JSON.stringify(actions));
    else localStorage.removeItem(OUTBOX_KEY);
  } catch {}
}

export function clearOutbox(): void {
  saveOutbox([]);
}

function buildHeaders(
  native: boolean,
  hasBody: boolean,
  extra?: HeadersInit,
): Record<string, string> {
  const headers: Record<string, string> = {};
  if (hasBody) headers["Content-Type"] = "application/json";
  if (native) {
    headers["X-Daybreak-Client"] = "android";
    const token = getMobileToken();
    if (token) headers["Authorization"] = `Bearer ${token}`;
  }
  if (extra) {
    if (Array.isArray(extra)) {
      for (const [k, v] of extra) headers[k] = v;
    } else if (extra instanceof Headers) {
      extra.forEach((v, k) => {
        headers[k] = v;
      });
    } else {
      Object.assign(headers, extra);
    }
  }
  return headers;
}

async function apiJson<T>(
  native: boolean,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const base = getApiBase(native);
  if (native && !base) throw Error("no_server");
  const res = await fetch(`${base}${path}`, {
    ...init,
    headers: buildHeaders(native, Boolean(init?.body), init?.headers),
  });
  const data = await res.json().catch(() => ({ error: "database" }));
  if (!res.ok) {
    if (native && res.status === 401 && data.error === "unauthorized") {
      setMobileToken(null);
    }
    throw Error(data.error || "database");
  }
  return data as T;
}

function localRequest(b?: Budget, action?: Action): Budget {
  const day = dayInDhaka();
  const stored = localStorage.getItem(storageKey);
  const current = stored ? (JSON.parse(stored) as Budget) : initial(day);
  if (current.date.slice(0, 7) !== day.slice(0, 7))
    localStorage.setItem(
      storageKey + current.date.slice(0, 7),
      JSON.stringify(current),
    );
  if (action && (current.version !== b?.version || day !== b.date))
    throw Error("stale");
  const data = action ? apply(current, action) : roll(current, day);
  localStorage.setItem(storageKey, JSON.stringify(data));
  return data;
}

export async function flushOutbox(
  native: boolean,
): Promise<{ synced: number; remaining: number; budget: Budget | null }> {
  const pending = getPendingOutbox();
  if (!pending.length || (native && !isNativeCloudSession(native))) {
    return { synced: 0, remaining: pending.length, budget: null };
  }

  let current = await apiJson<Budget>(native, "/api/household", {
    method: "POST",
    body: JSON.stringify({ type: "open" }),
  });

  let synced = 0;
  const remaining: Action[] = [];

  for (let i = 0; i < pending.length; i++) {
    const raw = pending[i];
    const action: Action =
      raw.type === "expense" ? { ...raw, confirm: true } : raw;
    try {
      current = await apiJson<Budget>(native, "/api/household", {
        method: "POST",
        body: JSON.stringify({
          version: current.version,
          date: current.date,
          action,
        }),
      });
      synced++;
    } catch (e) {
      if (e instanceof TypeError) {
        // Network dropped mid-flush: keep the rest for next reconnect.
        remaining.push(...pending.slice(i));
        break;
      }
      // Re-fetch server state and skip permanently rejected action (e.g. forbidden/invalid).
      try {
        current = await apiJson<Budget>(native, "/api/household", {
          method: "POST",
          body: JSON.stringify({ type: "open" }),
        });
      } catch {
        remaining.push(...pending.slice(i));
        break;
      }
    }
  }

  saveOutbox(remaining);
  try {
    localStorage.setItem(storageKey, JSON.stringify(current));
  } catch {}
  return { synced, remaining: remaining.length, budget: current };
}

export async function request(
  native: boolean,
  b?: Budget,
  action?: Action,
): Promise<Budget> {
  if (native && !isNativeCloudSession(native)) {
    return localRequest(b, action);
  }

  if (!action) {
    if (getPendingOutbox().length > 0) {
      try {
        const flushed = await flushOutbox(native);
        if (flushed.budget && flushed.remaining === 0) {
          return flushed.budget;
        }
      } catch {
        // Fall through to normal open or offline cache.
      }
    }
    return apiJson<Budget>(native, "/api/household", {
      method: "POST",
      body: JSON.stringify({ type: "open" }),
    });
  }

  try {
    return await apiJson<Budget>(native, "/api/household", {
      method: "POST",
      body: JSON.stringify({
        version: b!.version,
        date: b!.date,
        action,
      }),
    });
  } catch (e) {
    // On Android, queue offline changes locally and sync automatically on reconnect.
    if (native && e instanceof TypeError && b) {
      const next = apply(b, action);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {}
      saveOutbox([...getPendingOutbox(), action]);
      return next;
    }
    throw e;
  }
}

export type MonthSummary = {
  month: string;
  spent: number;
  pool: number;
  income: number;
  savings: number;
  count: number;
};

export type ExtractedExpense = {
  note: string;
  val: number;
  cat: string;
  who?: string;
  unexpected?: boolean;
};

export function createExtractApi(native: boolean) {
  return {
    extract: (payload: {
      kind: "image" | "audio" | "text";
      mimeType?: string;
      data?: string;
      text?: string;
      locale: "en" | "bn";
      categories: { id: string; en: string; bn: string }[];
      members: { id: string; en: string; bn: string }[];
    }) =>
      apiJson<{ items: ExtractedExpense[] }>(native, "/api/extract", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
  };
}

export function createMonthApi(native: boolean) {
  return {
    list: async (): Promise<{ months: MonthSummary[] }> => {
      if (native && !isNativeCloudSession(native)) {
        const stored = localStorage.getItem(storageKey);
        const list: MonthSummary[] = [];
        const seen = new Set<string>();
        const pushBudget = (b: Budget) => {
          const m = b.date.slice(0, 7);
          if (seen.has(m)) return;
          seen.add(m);
          const bills = b.bills.reduce((v, r) => v + r.amount, 0);
          const spent = b.rows.reduce((v, r) => v + r.val, 0);
          list.push({
            month: m,
            spent,
            pool: b.income - bills - b.savings,
            income: b.income,
            savings: b.savings,
            count: b.rows.length,
          });
        };
        if (stored) pushBudget(JSON.parse(stored) as Budget);
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(storageKey) && k !== storageKey) {
            try {
              pushBudget(JSON.parse(localStorage.getItem(k)!) as Budget);
            } catch {}
          }
        }
        return { months: list.sort((a, b) => b.month.localeCompare(a.month)) };
      }
      return apiJson<{ months: MonthSummary[] }>(native, "/api/household/months");
    },
    get: async (month: string): Promise<{ budget: Budget }> => {
      if (native && !isNativeCloudSession(native)) {
        const saved = localStorage.getItem(storageKey + month);
        if (saved) return { budget: JSON.parse(saved) as Budget };
        throw Error("invalid");
      }
      return apiJson<{ budget: Budget }>(
        native,
        `/api/household/months?month=${encodeURIComponent(month)}`,
      );
    },
  };
}

export function createAuthApi(native: boolean) {
  return {
    me: () => apiJson<AuthState>(native, "/api/auth/me"),
    register: async (payload: {
      name: string;
      email: string;
      password: string;
      inviteCode?: string;
    }) => {
      const res = await apiJson<AuthState>(native, "/api/auth/register", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (native && res.sessionToken) setMobileToken(res.sessionToken);
      return res;
    },
    login: async (payload: {
      email: string;
      password: string;
      inviteCode?: string;
    }) => {
      const res = await apiJson<AuthState>(native, "/api/auth/login", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (native && res.sessionToken) setMobileToken(res.sessionToken);
      return res;
    },
    logout: async () => {
      try {
        await apiJson<{ ok: boolean }>(native, "/api/auth/logout", {
          method: "POST",
        });
      } finally {
        if (native) {
          setMobileToken(null);
          clearOutbox();
        }
      }
      return { ok: true };
    },
    clerkSync: (inviteCode?: string) =>
      apiJson<AuthState>(native, "/api/auth/clerk-sync", {
        method: "POST",
        body: JSON.stringify({ inviteCode: inviteCode || undefined }),
      }),
  };
}

export function createWorkspaceApi(native: boolean) {
  return {
    details: () => apiJson<WorkspaceDetails>(native, "/api/workspaces"),
    create: (nameEn: string, nameBn?: string, demo = false) =>
      apiJson<WorkspaceDetails>(native, "/api/workspaces", {
        method: "POST",
        body: JSON.stringify({ action: "create", nameEn, nameBn, demo }),
      }),
    switchTo: (householdId: string) =>
      apiJson<WorkspaceDetails>(native, "/api/workspaces", {
        method: "POST",
        body: JSON.stringify({ action: "switch", householdId }),
      }),
    previewInvite: (code: string) =>
      apiJson<InvitePreview>(
        native,
        `/api/workspaces/invites?code=${encodeURIComponent(code)}`,
      ),
    createInvite: (role: "parent" | "member") =>
      apiJson<{ invite: WorkspaceInvite }>(native, "/api/workspaces/invites", {
        method: "POST",
        body: JSON.stringify({ role }),
      }),
    revokeInvite: (code: string) =>
      apiJson<{ ok: boolean }>(native, "/api/workspaces/invites", {
        method: "DELETE",
        body: JSON.stringify({ code }),
      }),
    join: (code: string) =>
      apiJson<WorkspaceDetails>(native, "/api/workspaces/join", {
        method: "POST",
        body: JSON.stringify({ code }),
      }),
    updateMember: (payload: {
      userId: string;
      role?: Role;
      memberId?: string | null;
    }) =>
      apiJson<WorkspaceDetails>(native, "/api/workspaces/members", {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    removeMember: (userId: string) =>
      apiJson<WorkspaceDetails | { leftAll: true }>(
        native,
        "/api/workspaces/members",
        {
          method: "DELETE",
          body: JSON.stringify({ userId }),
        },
      ),
  };
}

export function connectHouseholdStream(
  native: boolean,
  handlers: {
    onConnected: () => void;
    onSync: (payload: StreamPayload) => void;
    onDisconnect: () => void;
  },
): () => void {
  if (!native) {
    let source: EventSource | null = null;
    try {
      source = new EventSource("/api/household/stream");
      source.addEventListener("connected", () => handlers.onConnected());
      source.addEventListener("sync", (ev) => {
        try {
          handlers.onSync(JSON.parse((ev as MessageEvent).data) as StreamPayload);
        } catch {}
      });
      source.onerror = () => handlers.onDisconnect();
    } catch {
      handlers.onDisconnect();
    }
    return () => {
      source?.close();
      handlers.onDisconnect();
    };
  }

  // Native Android WebView uses fetch() streaming with Bearer auth.
  if (!isNativeCloudSession(true)) {
    handlers.onDisconnect();
    return () => {};
  }

  const base = getServerUrl();
  let stopped = false;
  let controller: AbortController | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;

  const run = async () => {
    if (stopped) return;
    controller = new AbortController();
    try {
      const res = await fetch(`${base}/api/household/stream`, {
        headers: buildHeaders(true, false),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) throw Error("stream");
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buffer = "";
      let eventName = "";

      while (!stopped) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += dec.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (line.startsWith("event:")) {
            eventName = line.slice(6).trim();
          } else if (line.startsWith("data:")) {
            const raw = line.slice(5).trim();
            if (eventName === "connected") {
              handlers.onConnected();
            } else if (eventName === "sync") {
              try {
                handlers.onSync(JSON.parse(raw) as StreamPayload);
              } catch {}
            }
          } else if (line === "") {
            eventName = "";
          }
        }
      }
    } catch {
      // Reconnect below unless stopped.
    }
    if (!stopped) {
      handlers.onDisconnect();
      retryTimer = setTimeout(() => void run(), 4000);
    }
  };

  void run();
  return () => {
    stopped = true;
    if (retryTimer) clearTimeout(retryTimer);
    controller?.abort();
    handlers.onDisconnect();
  };
}

export function download(data: string[][], month: string) {
  const csv =
    "\ufeff" +
    data
      .map((row) =>
        row
          .map(
            (s) =>
              '"' +
              (/^[\s]*[=+\-@]/.test(s) ? "'" : "") +
              s.replaceAll('"', '""') +
              '"',
          )
          .join(","),
      )
      .join("\r\n");
  const url = URL.createObjectURL(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
    ),
    a = document.createElement("a");
  a.href = url;
  a.download = "Hishab-" + month + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
