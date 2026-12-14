"use client";
import { useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  Link2,
  LogIn,
  LogOut,
  Plus,
  Radio,
  Shield,
  Trash2,
  UserPlus,
  UsersRound,
} from "lucide-react";
import type { Budget, Label } from "../lib/budget";
import type {
  AuthState,
  InvitePreview,
  WorkspaceDetails,
} from "../lib/client";
import {
  canInviteRole,
  canManageInvites,
  canManageMembers,
  type Role,
} from "../lib/permissions";

type Translate = (en: string, bn: string) => string;

export function roleLabel(role: Role, L: Translate): string {
  if (role === "owner") return L("Owner", "মালিক");
  if (role === "parent") return L("Parent", "অভিভাবক");
  return L("Member", "সদস্য");
}

export function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.2 0-5.8-2.1-6.8-5H1.2v3.1A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.2 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.2a12 12 0 0 0 0 10.8l4-3.1Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.8c1.8 0 3.4.6 4.6 1.8l3.5-3.5A12 12 0 0 0 1.2 6.6l4 3.1c1-2.9 3.6-4.9 6.8-4.9Z"
      />
    </svg>
  );
}

export function AuthSheet({
  L,
  busy,
  native,
  googleEnabled,
  onClerkSignIn,
  serverUrl,
  onSaveServerUrl,
  initialMode,
  pendingInvite,
  onLogin,
  onRegister,
}: {
  L: Translate;
  busy: boolean;
  native: boolean;
  googleEnabled: boolean;
  onClerkSignIn?: (inviteCode?: string) => void;
  serverUrl: string;
  onSaveServerUrl: (url: string) => void;
  initialMode?: "login" | "register";
  pendingInvite?: InvitePreview | null;
  onLogin: (email: string, password: string, inviteCode?: string) => Promise<void>;
  onRegister: (
    name: string,
    email: string,
    password: string,
    inviteCode?: string,
  ) => Promise<void>;
}) {
  const [mode, setMode] = useState<"login" | "register">(
    initialMode ?? (pendingInvite ? "register" : "login"),
  );
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState(pendingInvite?.code ?? "");
  const [urlInput, setUrlInput] = useState(serverUrl);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (native) onSaveServerUrl(urlInput);
    if (mode === "register") {
      await onRegister(name, email, password, inviteCode.trim() || undefined);
    } else {
      await onLogin(email, password, inviteCode.trim() || undefined);
    }
  }

  const googleHref = inviteCode.trim()
    ? `/api/auth/google?invite=${encodeURIComponent(inviteCode.trim())}`
    : "/api/auth/google";

  return (
    <div className="ws-stack">
      {pendingInvite && (
        <div className="ws-banner">
          <UsersRound size={18} />
          <div>
            <b>
              {L(
                `Invited to ${pendingInvite.householdNameEn}`,
                `${pendingInvite.householdNameBn}-এ আমন্ত্রণ`,
              )}
            </b>
            <small>
              {L(
                `Sign in or create an account to join as ${roleLabel(pendingInvite.role, L)}.`,
                `${roleLabel(pendingInvite.role, L)} হিসেবে যোগ দিতে লগইন বা অ্যাকাউন্ট তৈরি করুন।`,
              )}
            </small>
          </div>
        </div>
      )}

      <div className="ws-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "login"}
          className={mode === "login" ? "active" : ""}
          onClick={() => setMode("login")}
        >
          {L("Sign in", "লগইন")}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "register"}
          className={mode === "register" ? "active" : ""}
          onClick={() => setMode("register")}
        >
          {L("Create account", "নতুন অ্যাকাউন্ট")}
        </button>
      </div>

      {native ? (
        <>
          <button
            type="button"
            className="ws-google"
            disabled={busy}
            onClick={() => {
              const cleaned = (urlInput || serverUrl || "https://family-hishab.vercel.app")
                .trim()
                .replace(/\/+$/, "");
              onSaveServerUrl(cleaned);
              const inv = inviteCode.trim();
              const target =
                cleaned +
                "/mobile-auth" +
                (inv ? "?invite=" + encodeURIComponent(inv) : "");
              const bridge = (
                window as Window & {
                  HishabNative?: { openExternalAuth?: (u: string) => void };
                }
              ).HishabNative;
              if (bridge?.openExternalAuth) {
                bridge.openExternalAuth(target);
              } else {
                window.open(target, "_blank", "noopener,noreferrer");
              }
            }}
          >
            <GoogleMark />
            <span>{L("Continue with Google", "গুগল দিয়ে চালিয়ে যান")}</span>
          </button>

          <div className="ws-divider">
            <span>{L("or with email", "অথবা ইমেইল দিয়ে")}</span>
          </div>
        </>
      ) : (
        <>
          {onClerkSignIn ? (
            <button
              type="button"
              className="ws-google"
              disabled={busy}
              onClick={() => onClerkSignIn(inviteCode.trim() || undefined)}
            >
              <GoogleMark />
              <span>{L("Continue with Google", "গুগল দিয়ে চালিয়ে যান")}</span>
            </button>
          ) : googleEnabled ? (
            <a className="ws-google" href={googleHref}>
              <GoogleMark />
              <span>{L("Continue with Google", "গুগল দিয়ে চালিয়ে যান")}</span>
            </a>
          ) : (
            <div className="ws-google-hint">
              <div className="row">
                <GoogleMark />
                <span>{L("Google sign-in ready", "গুগল লগইন প্রস্তুত")}</span>
              </div>
              <small>
                {L(
                  "Add Clerk or Google OAuth keys in .env to enable Google sign-in.",
                  "গুগল লগইন চালু করতে .env-এ Clerk বা Google OAuth কী যোগ করুন।",
                )}
              </small>
            </div>
          )}

          <div className="ws-divider">
            <span>{L("or with email", "অথবা ইমেইল দিয়ে")}</span>
          </div>
        </>
      )}

      <form onSubmit={(e) => void submit(e)}>
        {native && (
          <label>
            {L("Sync server URL", "সিঙ্ক সার্ভার লিংক")}
            <input
              type="url"
              required
              placeholder="https://family-hishab.vercel.app"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
            />
          </label>
        )}
        {mode === "register" && (
          <label>
            {L("Your name", "আপনার নাম")}
            <input
              required
              maxLength={32}
              autoComplete="name"
              placeholder={L("e.g. Amma, Abba, Sovon", "যেমন আম্মা, আব্বা, শোভন")}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
        )}
        <label>
          {L("Email", "ইমেইল")}
          <input
            type="email"
            required
            maxLength={120}
            autoComplete="email"
            placeholder="family@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          {L("Password", "পাসওয়ার্ড")}
          <input
            type="password"
            required
            minLength={mode === "register" ? 8 : 1}
            maxLength={128}
            autoComplete={
              mode === "register" ? "new-password" : "current-password"
            }
            placeholder={
              mode === "register"
                ? L("At least 8 characters", "কমপক্ষে ৮ অক্ষর")
                : "••••••••"
            }
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <label>
          {L("Family invite code (optional)", "পরিবারের আমন্ত্রণ কোড (ঐচ্ছিক)")}
          <input
            maxLength={24}
            placeholder="ABCD2345"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
          />
        </label>
        <button className="primary" type="submit" disabled={busy}>
          {mode === "register"
            ? L("Create account", "অ্যাকাউন্ট তৈরি করুন")
            : L("Sign in", "লগইন করুন")}
        </button>
      </form>
      {mode === "register" && !inviteCode.trim() && (
        <small className="muted">
          {L(
            "Your current browser budget will be linked to your new account.",
            "এই ব্রাউজারের বর্তমান হিসাব আপনার নতুন অ্যাকাউন্টে যুক্ত হবে।",
          )}
        </small>
      )}
    </div>
  );
}

export function InviteSheet({
  L,
  busy,
  role,
  serverUrl,
  workspace,
  onCreateInvite,
  onRevokeInvite,
  onCopy,
}: {
  L: Translate;
  busy: boolean;
  role: Role;
  serverUrl: string;
  workspace: WorkspaceDetails | null;
  onCreateInvite: (inviteRole: "parent" | "member") => Promise<void>;
  onRevokeInvite: (code: string) => Promise<void>;
  onCopy: (text: string, label: string) => void;
}) {
  const [inviteRole, setInviteRole] = useState<"parent" | "member">("member");
  const canParent = canInviteRole(role, "parent");

  const shareUrl = (code: string) => {
    const origin =
      serverUrl ||
      (typeof window !== "undefined" ? window.location.origin : "");
    return origin ? `${origin}/?invite=${code}` : `/?invite=${code}`;
  };

  return (
    <div className="ws-stack">
      <p className="muted">
        {L(
          "Share a code or link so family members join this exact household and sync expenses live.",
          "কোড বা লিংক শেয়ার করলে পরিবারের সদস্যরা এই হিসাবে যোগ দিয়ে লাইভ সিঙ্ক করতে পারবেন।",
        )}
      </p>

      <label>
        {L("Role for invited person", "আমন্ত্রিত সদস্যের ভূমিকা")}
        <select
          value={inviteRole}
          onChange={(e) =>
            setInviteRole(e.target.value as "parent" | "member")
          }
        >
          <option value="member">
            {L(
              "Member · Add & edit expenses",
              "সদস্য · খরচ লেখা ও পরিবর্তন",
            )}
          </option>
          {canParent && (
            <option value="parent">
              {L(
                "Parent · Manage budgets, bills & members",
                "অভিভাবক · বাজেট, বিল ও সদস্য পরিচালনা",
              )}
            </option>
          )}
        </select>
      </label>

      <button
        className="primary center"
        disabled={busy}
        onClick={() => void onCreateInvite(inviteRole)}
      >
        <UserPlus size={18} />
        {L("Generate invite link", "আমন্ত্রণ লিংক তৈরি করুন")}
      </button>

      {workspace && workspace.invites.length > 0 && (
        <>
          <h3>{L("Active invites", "সক্রিয় আমন্ত্রণ")}</h3>
          {workspace.invites.map((inv) => (
            <div key={inv.code} className="ws-invite-card">
              <div className="spread">
                <div>
                  <code className="ws-code">{inv.code}</code>
                  <span className={"ws-badge " + inv.role}>
                    {roleLabel(inv.role, L)}
                  </span>
                </div>
                <small>
                  {inv.uses}/{inv.maxUses} {L("used", "ব্যবহৃত")}
                </small>
              </div>
              <div className="row ws-actions">
                <button
                  type="button"
                  className="link"
                  onClick={() =>
                    onCopy(
                      shareUrl(inv.code),
                      L("Invite link copied", "আমন্ত্রণ লিংক কপি হয়েছে"),
                    )
                  }
                >
                  <Link2 size={15} />
                  {L("Copy link", "লিংক কপি")}
                </button>
                <button
                  type="button"
                  className="link"
                  onClick={() =>
                    onCopy(
                      inv.code,
                      L("Invite code copied", "কোড কপি হয়েছে"),
                    )
                  }
                >
                  <Copy size={15} />
                  {L("Copy code", "কোড কপি")}
                </button>
                <button
                  type="button"
                  className="link danger end"
                  onClick={() => void onRevokeInvite(inv.code)}
                >
                  <Trash2 size={15} />
                  {L("Revoke", "বাতিল")}
                </button>
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export function JoinSheet({
  L,
  busy,
  initialCode,
  preview,
  onPreview,
  onJoin,
}: {
  L: Translate;
  busy: boolean;
  initialCode?: string;
  preview: InvitePreview | null;
  onPreview: (code: string) => Promise<void>;
  onJoin: (code: string) => Promise<void>;
}) {
  const [code, setCode] = useState(initialCode || preview?.code || "");

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!code.trim()) return;
    await onJoin(code.trim());
  }

  return (
    <div className="ws-stack">
      <p className="muted">
        {L(
          "Enter an 8-character family invite code to join a shared household.",
          "যৌথ পরিবারের হিসাবে যোগ দিতে ৮ অক্ষরের আমন্ত্রণ কোড লিখুন।",
        )}
      </p>
      {preview && (
        <div className="ws-banner">
          <UsersRound size={18} />
          <div>
            <b>{L(preview.householdNameEn, preview.householdNameBn)}</b>
            <small>
              {L(
                `Joining as ${roleLabel(preview.role, L)} · ${preview.memberCount} member(s)`,
                `${roleLabel(preview.role, L)} হিসেবে যোগদান · ${preview.memberCount} জন সদস্য`,
              )}
            </small>
          </div>
        </div>
      )}
      <form onSubmit={(e) => void submit(e)}>
        <label>
          {L("Invite code", "আমন্ত্রণ কোড")}
          <input
            required
            maxLength={24}
            placeholder="ABCD2345"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
          />
        </label>
        <div className="row ws-actions">
          <button
            type="button"
            className="link"
            disabled={busy || code.trim().length < 4}
            onClick={() => void onPreview(code.trim())}
          >
            {L("Check code", "কোড যাচাই")}
          </button>
        </div>
        <button
          type="submit"
          className="primary"
          disabled={busy || code.trim().length < 4}
        >
          {L("Join family", "পরিবারে যোগ দিন")}
        </button>
      </form>
    </div>
  );
}

export function NewHouseholdSheet({
  L,
  busy,
  onCreate,
}: {
  L: Translate;
  busy: boolean;
  onCreate: (nameEn: string, nameBn: string, demo: boolean) => Promise<void>;
}) {
  const [nameEn, setNameEn] = useState("");
  const [nameBn, setNameBn] = useState("");
  const [demo, setDemo] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!nameEn.trim()) return;
    await onCreate(nameEn.trim(), nameBn.trim() || nameEn.trim(), demo);
  }

  return (
    <form onSubmit={(e) => void submit(e)}>
      <label>
        {L("Household name", "পরিবারের নাম")}
        <input
          required
          maxLength={32}
          placeholder={L("e.g. Rahman family", "যেমন রহমান পরিবার")}
          value={nameEn}
          onChange={(e) => setNameEn(e.target.value)}
        />
      </label>
      <label>
        {L("Bangla name (optional)", "বাংলা নাম (ঐচ্ছিক)")}
        <input
          maxLength={32}
          placeholder="রহমান পরিবার"
          value={nameBn}
          onChange={(e) => setNameBn(e.target.value)}
        />
      </label>
      <label className="row">
        <input
          type="checkbox"
          checked={demo}
          onChange={(e) => setDemo(e.target.checked)}
        />
        {L("Start with sample data", "নমুনা তথ্য দিয়ে শুরু করুন")}
      </label>
      <button type="submit" className="primary" disabled={busy || !nameEn.trim()}>
        {L("Create household", "পরিবার তৈরি করুন")}
      </button>
    </form>
  );
}

export function WorkspacePanel({
  L,
  title,
  native,
  auth,
  workspace,
  budget,
  live,
  pendingCount,
  busy,
  onOpenAuth,
  onOpenInvite,
  onOpenJoin,
  onOpenNewHousehold,
  onSwitchHousehold,
  onUpdateMember,
  onRemoveMember,
  onSyncNow,
  onLogout,
}: {
  L: Translate;
  title: (item: Label) => string;
  native: boolean;
  auth: AuthState | null;
  workspace: WorkspaceDetails | null;
  budget: Budget;
  live: boolean;
  pendingCount: number;
  busy: boolean;
  onOpenAuth: (mode?: "login" | "register") => void;
  onOpenInvite: () => void;
  onOpenJoin: () => void;
  onOpenNewHousehold: () => void;
  onSwitchHousehold: (householdId: string) => Promise<void>;
  onUpdateMember: (
    userId: string,
    patch: { role?: Role; memberId?: string | null },
  ) => Promise<void>;
  onRemoveMember: (userId: string) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  if (!auth?.authenticated || !auth.user) {
    return (
      <div className="ws-card">
        <div className="spread">
          <div>
            <h3>
              {native
                ? L("Connect to family cloud", "পারিবারিক ক্লাউডে যুক্ত হন")
                : L("Shared family account", "যৌথ পারিবারিক অ্যাকাউন্ট")}
            </h3>
            <small>
              {native
                ? L(
                    "Sign in to sync this Android app with your web family budget and cache changes offline.",
                    "ওয়েব ও পরিবারের সবার সাথে এই অ্যান্ড্রয়েড অ্যাপ সিঙ্ক করতে লগইন করুন। অফলাইনেও খরচ রাখা যাবে।",
                  )
                : L(
                    "Sign in to sync expenses live across Amma, Abba & family devices.",
                    "আম্মা, আব্বা ও পরিবারের সবার ফোনে লাইভ সিঙ্ক করতে লগইন করুন।",
                  )}
            </small>
          </div>
        </div>
        <div className="ws-btn-row">
          <button
            type="button"
            className="primary center"
            onClick={() => onOpenAuth("login")}
          >
            <LogIn size={17} />
            {L("Sign in / Register", "লগইন / রেজিস্টার")}
          </button>
        </div>
      </div>
    );
  }

  const role = workspace?.role ?? auth.role ?? "member";
  const households = workspace?.households ?? auth.households ?? [];
  const members = workspace?.members ?? [];
  const canInvite = canManageInvites(role);
  const isOwner = canManageMembers(role);
  const activeBudgetMembers = budget.members.filter((m) => m.active);

  return (
    <div className="ws-card">
      <div className="spread">
        <div className="row">
          <span className="ws-avatar">
            {auth.user.name.slice(0, 1).toUpperCase()}
          </span>
          <div>
            <div className="row ws-tight">
              <b>{auth.user.name}</b>
              <span className={"ws-badge " + role}>{roleLabel(role, L)}</span>
            </div>
            <small>{auth.user.email}</small>
          </div>
        </div>
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => void onLogout()}
        >
          <LogOut size={15} />
          {L("Sign out", "লগআউট")}
        </button>
      </div>

      <div className="spread ws-meta">
        <span className={"ws-live " + (live ? "on" : "")}>
          <Radio size={14} />
          {pendingCount > 0
            ? L(
                `${pendingCount} offline change(s) pending`,
                `${pendingCount}টি অফলাইন পরিবর্তন বাকি`,
              )
            : live
              ? L("Live family sync active", "লাইভ সিঙ্ক চালু")
              : L("Connecting live sync…", "লাইভ সিঙ্ক সংযোগ হচ্ছে…")}
        </span>
        {pendingCount > 0 ? (
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => void onSyncNow()}
          >
            {L("Sync now", "এখনই সিঙ্ক করুন")}
          </button>
        ) : (
          members.length > 0 && (
            <small>
              {members.length} {L("account(s)", "অ্যাকাউন্ট")}
            </small>
          )
        )}
      </div>

      {households.length > 1 && (
        <label className="ws-switcher">
          {L("Active household", "বর্তমান পরিবার")}
          <select
            value={auth.activeHouseholdId}
            disabled={busy}
            onChange={(e) => void onSwitchHousehold(e.target.value)}
          >
            {households.map((h) => (
              <option key={h.id} value={h.id}>
                {L(h.nameEn, h.nameBn)} ({roleLabel(h.role, L)})
              </option>
            ))}
          </select>
        </label>
      )}

      <div className="row ws-actions">
        {canInvite && (
          <button type="button" className="link" onClick={onOpenInvite}>
            <UserPlus size={15} />
            {L("Invite family", "আমন্ত্রণ জানান")}
          </button>
        )}
        <button type="button" className="link" onClick={onOpenJoin}>
          <Link2 size={15} />
          {L("Join with code", "কোড দিয়ে যোগ")}
        </button>
        <button type="button" className="link" onClick={onOpenNewHousehold}>
          <Plus size={15} />
          {L("New household", "নতুন পরিবার")}
        </button>
      </div>

      {members.length > 0 && (
        <div className="ws-members">
          <div className="row ws-tight">
            <Shield size={14} />
            <small>
              <b>{L("Connected accounts & roles", "যুক্ত অ্যাকাউন্ট ও ভূমিকা")}</b>
            </small>
          </div>
          {members.map((m) => {
            const isSelf = m.userId === auth.user?.id;
            return (
              <div key={m.userId} className="ws-member-row">
                <div className="spread">
                  <div>
                    <b>
                      {m.name} {isSelf ? L("(You)", "(আপনি)") : ""}
                    </b>
                    <small>{m.email}</small>
                  </div>
                  <span className={"ws-badge " + m.role}>
                    {roleLabel(m.role, L)}
                  </span>
                </div>
                <div className="ws-member-controls">
                  {(isSelf || isOwner) && (
                    <label>
                      <span>{L("Tracks as", "খরচের নাম")}</span>
                      <select
                        value={m.memberId || ""}
                        disabled={busy}
                        onChange={(e) =>
                          void onUpdateMember(m.userId, {
                            memberId: e.target.value || null,
                          })
                        }
                      >
                        <option value="">{L("Not linked", "যুক্ত নয়")}</option>
                        {activeBudgetMembers.map((bm) => (
                          <option key={bm.id} value={bm.id}>
                            {title(bm)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {isOwner && !isSelf && (
                    <label>
                      <span>{L("Role", "ভূমিকা")}</span>
                      <select
                        value={m.role}
                        disabled={busy}
                        onChange={(e) =>
                          void onUpdateMember(m.userId, {
                            role: e.target.value as Role,
                          })
                        }
                      >
                        <option value="owner">{L("Owner", "মালিক")}</option>
                        <option value="parent">{L("Parent", "অভিভাবক")}</option>
                        <option value="member">{L("Member", "সদস্য")}</option>
                      </select>
                    </label>
                  )}
                  {((isOwner && !isSelf) ||
                    (isSelf && m.role !== "owner") ||
                    (isSelf &&
                      members.filter((x) => x.role === "owner").length > 1)) && (
                    <button
                      type="button"
                      className="link danger"
                      disabled={busy}
                      onClick={() => void onRemoveMember(m.userId)}
                    >
                      <Trash2 size={14} />
                      {isSelf ? L("Leave", "বের হন") : L("Remove", "সরান")}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {role === "member" && (
        <small className="muted ws-role-note">
          <Check size={14} />{" "}
          {L(
            "Member access: you can add and edit expenses. Ask a Parent or Owner to adjust budgets or bills.",
            "সদস্য অনুমতি: আপনি খরচ যোগ ও পরিবর্তন করতে পারবেন। বাজেট বা বিল বদলাতে অভিভাবক বা মালিকের সাহায্য নিন।",
          )}
        </small>
      )}
    </div>
  );
}
