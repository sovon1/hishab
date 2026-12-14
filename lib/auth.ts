import {
  createHash,
  randomBytes,
  scrypt as scryptCb,
  timingSafeEqual,
} from "node:crypto";
import type { Transaction } from "@libsql/client";
import { apply, initial, uid, type Budget } from "./budget";
import {
  getClient,
  loadBudgetInTx,
  saveBudgetInTx,
  withWriteTx,
} from "./database";
import {
  canInviteRole,
  canManageInvites,
  canManageMembers,
  type Role,
} from "./permissions";

const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type UserProfile = {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
};

export type WorkspaceSummary = {
  id: string;
  nameEn: string;
  nameBn: string;
  role: Role;
  memberId: string | null;
  memberCount: number;
};

export type WorkspaceAccount = {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  role: Role;
  memberId: string | null;
  joinedAt: number;
};

export type InviteSummary = {
  code: string;
  role: "parent" | "member";
  expiresAt: number;
  maxUses: number;
  uses: number;
  createdAt: number;
};

export type SessionContext = {
  user: UserProfile;
  activeHouseholdId: string;
  role: Role;
  memberId: string | null;
  households: WorkspaceSummary[];
  tokenHash: string;
};

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim(),
  );
}

export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("hex");
}

export function generateInviteCode(): string {
  const bytes = randomBytes(8);
  let code = "";
  for (let i = 0; i < 8; i++) {
    code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
  }
  return code;
}

export function normalizeInviteCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function scryptAsync(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCb(password, salt, 64, { N: 16384, r: 8, p: 1 }, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await scryptAsync(password, salt);
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  stored: string | null | undefined,
): Promise<boolean> {
  if (!stored) return false;
  const parts = stored.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = Buffer.from(parts[1], "hex");
  const expected = Buffer.from(parts[2], "hex");
  if (salt.length !== 16 || expected.length !== 64) return false;
  const actual = await scryptAsync(password, salt);
  return timingSafeEqual(actual, expected);
}

function sanitizeDisplayName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  return trimmed.slice(0, 32) || "Member";
}

function defaultMemberLabel(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] || fullName.trim();
  return first.slice(0, 24) || "Member";
}

async function ensureUserBudgetMemberInTx(
  tx: Transaction,
  householdId: string,
  userName: string,
  date: string,
): Promise<{ memberId: string; budget: Budget; changed: boolean }> {
  const { data: loaded, needsSave } = await loadBudgetInTx(tx, householdId, date);
  let budget = loaded;
  if (needsSave) await saveBudgetInTx(tx, householdId, budget);

  const label = defaultMemberLabel(userName);
  const existing = budget.members.find(
    (m) =>
      m.active &&
      (m.en.toLowerCase() === label.toLowerCase() ||
        m.bn.toLowerCase() === label.toLowerCase()),
  );
  if (existing) {
    return { memberId: existing.id, budget, changed: false };
  }

  let candidate = label;
  let suffix = 2;
  while (
    budget.members.some(
      (m) =>
        m.en.toLowerCase() === candidate.toLowerCase() ||
        m.bn.toLowerCase() === candidate.toLowerCase(),
    )
  ) {
    candidate = `${label.slice(0, 20)} ${suffix++}`;
  }

  const newId = "m_" + uid().slice(0, 12);
  budget = apply(budget, {
    type: "member",
    id: newId,
    en: candidate,
    bn: candidate,
  });
  await saveBudgetInTx(tx, householdId, budget);
  return { memberId: newId, budget, changed: true };
}

async function joinInviteInTx(
  tx: Transaction,
  userId: string,
  userName: string,
  rawCode: string,
  date: string,
): Promise<{ householdId: string; joined: boolean; version: number }> {
  const code = normalizeInviteCode(rawCode);
  if (!code) throw Error("invite_invalid");
  const [invite] = (
    await tx.execute({
      sql: "SELECT code, household_id, role, expires_at, max_uses, uses, revoked FROM invites WHERE code=? LIMIT 1",
      args: [code],
    })
  ).rows;
  if (!invite) throw Error("invite_invalid");
  if (Number(invite.revoked)) throw Error("invite_revoked");
  if (Number(invite.expires_at) < Date.now()) throw Error("invite_expired");
  if (Number(invite.uses) >= Number(invite.max_uses)) throw Error("invite_used");

  const householdId = String(invite.household_id);
  const inviteRole = String(invite.role) as "parent" | "member";

  const [existingMembership] = (
    await tx.execute({
      sql: "SELECT role FROM household_members WHERE household_id=? AND user_id=? LIMIT 1",
      args: [householdId, userId],
    })
  ).rows;
  if (existingMembership) {
    const { data } = await loadBudgetInTx(tx, householdId, date);
    return { householdId, joined: false, version: data.version };
  }

  const { memberId, budget } = await ensureUserBudgetMemberInTx(
    tx,
    householdId,
    userName,
    date,
  );

  await tx.execute({
    sql: "INSERT INTO household_members(household_id, user_id, role, member_id, joined_at) VALUES(?,?,?,?,?)",
    args: [householdId, userId, inviteRole, memberId, Date.now()],
  });
  await tx.execute({
    sql: "UPDATE invites SET uses = uses + 1 WHERE code=?",
    args: [code],
  });
  return { householdId, joined: true, version: budget.version };
}

async function createInitialHouseholdForUserInTx(
  tx: Transaction,
  userId: string,
  userName: string,
  date: string,
  guestOwner?: string,
): Promise<string> {
  const now = Date.now();
  if (guestOwner) {
    const [existingHousehold] = (
      await tx.execute({
        sql: "SELECT id FROM households WHERE id=? LIMIT 1",
        args: [guestOwner],
      })
    ).rows;
    const [existingPlan] = (
      await tx.execute({
        sql: "SELECT settings FROM plans WHERE owner=? ORDER BY month DESC LIMIT 1",
        args: [guestOwner],
      })
    ).rows;

    if (!existingHousehold && existingPlan) {
      const settings = JSON.parse(String(existingPlan.settings)) as {
        en?: string;
        bn?: string;
        members?: { id: string; active: boolean }[];
      };
      const nameEn = (settings.en || "My family").slice(0, 32);
      const nameBn = (settings.bn || "আমার পরিবার").slice(0, 32);
      const firstActive = settings.members?.find((m) => m.active)?.id ?? null;
      await tx.execute({
        sql: "INSERT INTO households(id, name_en, name_bn, created_by, created_at) VALUES(?,?,?,?,?)",
        args: [guestOwner, nameEn, nameBn, userId, now],
      });
      await tx.execute({
        sql: "INSERT INTO household_members(household_id, user_id, role, member_id, joined_at) VALUES(?,?,?,?,?)",
        args: [guestOwner, userId, "owner", firstActive, now],
      });
      return guestOwner;
    }
  }

  const householdId = "hh_" + uid();
  const base = initial(date, true);
  const firstLabel = defaultMemberLabel(userName);
  await saveBudgetInTx(tx, householdId, base);
  await tx.execute({
    sql: "INSERT INTO households(id, name_en, name_bn, created_by, created_at) VALUES(?,?,?,?,?)",
    args: [householdId, base.en, base.bn, userId, now],
  });
  const matchedMember =
    base.members.find(
      (m) => m.active && m.en.toLowerCase() === firstLabel.toLowerCase(),
    )?.id ??
    base.members.find((m) => m.active)?.id ??
    null;
  await tx.execute({
    sql: "INSERT INTO household_members(household_id, user_id, role, member_id, joined_at) VALUES(?,?,?,?,?)",
    args: [householdId, userId, "owner", matchedMember, now],
  });
  return householdId;
}

async function createSessionInTx(
  tx: Transaction,
  userId: string,
  activeHouseholdId: string,
): Promise<{ rawToken: string; tokenHash: string }> {
  const rawToken = generateSessionToken();
  const tokenHash = hashToken(rawToken);
  const now = Date.now();
  await tx.execute({
    sql: "INSERT INTO sessions(token_hash, user_id, active_household_id, expires_at, created_at) VALUES(?,?,?,?,?)",
    args: [tokenHash, userId, activeHouseholdId, now + SESSION_TTL_MS, now],
  });
  return { rawToken, tokenHash };
}

async function loadHouseholdsForUser(
  userId: string,
): Promise<WorkspaceSummary[]> {
  const client = await getClient();
  const res = await client.execute({
    sql: `SELECT h.id, h.name_en, h.name_bn, hm.role, hm.member_id,
          (SELECT COUNT(*) FROM household_members hm2 WHERE hm2.household_id = h.id) AS member_count
          FROM household_members hm
          JOIN households h ON h.id = hm.household_id
          WHERE hm.user_id = ?
          ORDER BY hm.joined_at ASC`,
    args: [userId],
  });
  return res.rows.map((r) => ({
    id: String(r.id),
    nameEn: String(r.name_en),
    nameBn: String(r.name_bn),
    role: String(r.role) as Role,
    memberId: r.member_id ? String(r.member_id) : null,
    memberCount: Number(r.member_count),
  }));
}

export async function getSessionContext(
  rawToken: string | undefined,
): Promise<SessionContext | null> {
  if (!rawToken || !/^[a-f0-9]{64}$/.test(rawToken)) return null;
  const tokenHash = hashToken(rawToken);
  const client = await getClient();
  const [row] = (
    await client.execute({
      sql: `SELECT s.token_hash, s.active_household_id, s.expires_at,
            u.id AS user_id, u.email, u.name, u.avatar_url
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = ?
            LIMIT 1`,
      args: [tokenHash],
    })
  ).rows;
  if (!row) return null;
  if (Number(row.expires_at) <= Date.now()) {
    await withWriteTx(async (tx) => {
      await tx.execute({
        sql: "DELETE FROM sessions WHERE token_hash=?",
        args: [tokenHash],
      });
    });
    return null;
  }

  const user: UserProfile = {
    id: String(row.user_id),
    email: String(row.email),
    name: String(row.name),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
  };

  let households = await loadHouseholdsForUser(user.id);
  if (households.length === 0) {
    return null;
  }

  let activeHouseholdId = row.active_household_id
    ? String(row.active_household_id)
    : "";
  let active = households.find((h) => h.id === activeHouseholdId);
  if (!active) {
    active = households[0];
    activeHouseholdId = active.id;
    await withWriteTx(async (tx) => {
      await tx.execute({
        sql: "UPDATE sessions SET active_household_id=? WHERE token_hash=?",
        args: [activeHouseholdId, tokenHash],
      });
    });
    households = await loadHouseholdsForUser(user.id);
    active = households.find((h) => h.id === activeHouseholdId) ?? households[0];
  }

  return {
    user,
    activeHouseholdId: active.id,
    role: active.role,
    memberId: active.memberId,
    households,
    tokenHash,
  };
}

export async function registerUser(params: {
  email: string;
  password: string;
  name: string;
  date: string;
  guestOwner?: string;
  inviteCode?: string;
}): Promise<{ sessionToken: string; context: SessionContext }> {
  const email = params.email.trim().toLowerCase();
  const name = sanitizeDisplayName(params.name);
  const passwordHash = await hashPassword(params.password);

  const { rawToken } = await withWriteTx(async (tx) => {
    const [existing] = (
      await tx.execute({
        sql: "SELECT id FROM users WHERE email=? LIMIT 1",
        args: [email],
      })
    ).rows;
    if (existing) throw Error("email_taken");

    const userId = "usr_" + uid();
    await tx.execute({
      sql: "INSERT INTO users(id, email, name, password_hash, google_id, avatar_url, created_at) VALUES(?,?,?,?,NULL,NULL,?)",
      args: [userId, email, name, passwordHash, Date.now()],
    });

    let activeHouseholdId: string;
    if (params.inviteCode?.trim()) {
      const joined = await joinInviteInTx(
        tx,
        userId,
        name,
        params.inviteCode,
        params.date,
      );
      activeHouseholdId = joined.householdId;
    } else {
      activeHouseholdId = await createInitialHouseholdForUserInTx(
        tx,
        userId,
        name,
        params.date,
        params.guestOwner,
      );
    }

    return createSessionInTx(tx, userId, activeHouseholdId);
  });

  const context = await getSessionContext(rawToken);
  if (!context) throw Error("database");
  return { sessionToken: rawToken, context };
}

export async function loginUser(params: {
  email: string;
  password: string;
  date: string;
  inviteCode?: string;
}): Promise<{ sessionToken: string; context: SessionContext }> {
  const email = params.email.trim().toLowerCase();
  const client = await getClient();
  const [userRow] = (
    await client.execute({
      sql: "SELECT id, name, password_hash FROM users WHERE email=? LIMIT 1",
      args: [email],
    })
  ).rows;
  if (!userRow) throw Error("bad_credentials");
  const ok = await verifyPassword(
    params.password,
    userRow.password_hash ? String(userRow.password_hash) : null,
  );
  if (!ok) throw Error("bad_credentials");

  const userId = String(userRow.id);
  const userName = String(userRow.name);

  const { rawToken } = await withWriteTx(async (tx) => {
    let activeHouseholdId: string | null = null;
    if (params.inviteCode?.trim()) {
      const joined = await joinInviteInTx(
        tx,
        userId,
        userName,
        params.inviteCode,
        params.date,
      );
      activeHouseholdId = joined.householdId;
    }
    if (!activeHouseholdId) {
      const [first] = (
        await tx.execute({
          sql: "SELECT household_id FROM household_members WHERE user_id=? ORDER BY joined_at ASC LIMIT 1",
          args: [userId],
        })
      ).rows;
      activeHouseholdId = first
        ? String(first.household_id)
        : await createInitialHouseholdForUserInTx(
            tx,
            userId,
            userName,
            params.date,
          );
    }
    return createSessionInTx(tx, userId, activeHouseholdId);
  });

  const context = await getSessionContext(rawToken);
  if (!context) throw Error("database");
  return { sessionToken: rawToken, context };
}

export async function upsertGoogleUser(params: {
  googleId: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
  date: string;
  guestOwner?: string;
  inviteCode?: string;
}): Promise<{ sessionToken: string; context: SessionContext }> {
  const email = params.email.trim().toLowerCase();
  const name = sanitizeDisplayName(params.name || email.split("@")[0]);
  const avatarUrl = params.avatarUrl || null;

  const { rawToken } = await withWriteTx(async (tx) => {
    const [existing] = (
      await tx.execute({
        sql: "SELECT id, name, google_id FROM users WHERE google_id=? OR email=? LIMIT 1",
        args: [params.googleId, email],
      })
    ).rows;

    let userId: string;
    let effectiveName = name;
    if (existing) {
      userId = String(existing.id);
      effectiveName = String(existing.name);
      await tx.execute({
        sql: "UPDATE users SET google_id=?, avatar_url=COALESCE(?, avatar_url) WHERE id=?",
        args: [params.googleId, avatarUrl, userId],
      });
    } else {
      userId = "usr_" + uid();
      await tx.execute({
        sql: "INSERT INTO users(id, email, name, password_hash, google_id, avatar_url, created_at) VALUES(?,?,?,NULL,?,?,?)",
        args: [userId, email, name, params.googleId, avatarUrl, Date.now()],
      });
    }

    let activeHouseholdId: string | null = null;
    if (params.inviteCode?.trim()) {
      try {
        const joined = await joinInviteInTx(
          tx,
          userId,
          effectiveName,
          params.inviteCode,
          params.date,
        );
        activeHouseholdId = joined.householdId;
      } catch {
        // If invite expired/invalid during OAuth, still complete login into default household.
      }
    }

    if (!activeHouseholdId) {
      const [first] = (
        await tx.execute({
          sql: "SELECT household_id FROM household_members WHERE user_id=? ORDER BY joined_at ASC LIMIT 1",
          args: [userId],
        })
      ).rows;
      activeHouseholdId = first
        ? String(first.household_id)
        : await createInitialHouseholdForUserInTx(
            tx,
            userId,
            effectiveName,
            params.date,
            params.guestOwner,
          );
    }

    return createSessionInTx(tx, userId, activeHouseholdId);
  });

  const context = await getSessionContext(rawToken);
  if (!context) throw Error("database");
  return { sessionToken: rawToken, context };
}

export async function deleteSession(rawToken: string | undefined): Promise<void> {
  if (!rawToken || !/^[a-f0-9]{64}$/.test(rawToken)) return;
  const tokenHash = hashToken(rawToken);
  await withWriteTx(async (tx) => {
    await tx.execute({
      sql: "DELETE FROM sessions WHERE token_hash=?",
      args: [tokenHash],
    });
  });
}

export async function syncHouseholdName(
  householdId: string,
  nameEn: string,
  nameBn: string,
): Promise<void> {
  await withWriteTx(async (tx) => {
    await tx.execute({
      sql: "UPDATE households SET name_en=?, name_bn=? WHERE id=?",
      args: [nameEn, nameBn, householdId],
    });
  });
}

export async function createHousehold(params: {
  userId: string;
  userName: string;
  tokenHash: string;
  nameEn: string;
  nameBn: string;
  date: string;
  demo?: boolean;
}): Promise<string> {
  const nameEn = sanitizeDisplayName(params.nameEn);
  const nameBn = sanitizeDisplayName(params.nameBn || params.nameEn);
  return withWriteTx(async (tx) => {
    const householdId = "hh_" + uid();
    const now = Date.now();
    const base = initial(params.date, params.demo ?? false);
    base.en = nameEn;
    base.bn = nameBn;
    if (!params.demo) {
      const label = defaultMemberLabel(params.userName);
      base.members = [{ id: "me", en: label, bn: label, active: true }];
    }
    await saveBudgetInTx(tx, householdId, base);
    await tx.execute({
      sql: "INSERT INTO households(id, name_en, name_bn, created_by, created_at) VALUES(?,?,?,?,?)",
      args: [householdId, nameEn, nameBn, params.userId, now],
    });
    await tx.execute({
      sql: "INSERT INTO household_members(household_id, user_id, role, member_id, joined_at) VALUES(?,?,?,?,?)",
      args: [householdId, params.userId, "owner", base.members[0]?.id ?? null, now],
    });
    await tx.execute({
      sql: "UPDATE sessions SET active_household_id=? WHERE token_hash=?",
      args: [householdId, params.tokenHash],
    });
    return householdId;
  });
}

export async function switchActiveHousehold(
  userId: string,
  tokenHash: string,
  householdId: string,
): Promise<void> {
  await withWriteTx(async (tx) => {
    const [membership] = (
      await tx.execute({
        sql: "SELECT role FROM household_members WHERE household_id=? AND user_id=? LIMIT 1",
        args: [householdId, userId],
      })
    ).rows;
    if (!membership) throw Error("forbidden");
    await tx.execute({
      sql: "UPDATE sessions SET active_household_id=? WHERE token_hash=?",
      args: [householdId, tokenHash],
    });
  });
}

export async function createInvite(params: {
  userId: string;
  householdId: string;
  role: "parent" | "member";
  ttlDays?: number;
  maxUses?: number;
}): Promise<InviteSummary> {
  const ttlDays = Math.min(30, Math.max(1, params.ttlDays ?? 7));
  const maxUses = Math.min(50, Math.max(1, params.maxUses ?? 10));
  return withWriteTx(async (tx) => {
    const [membership] = (
      await tx.execute({
        sql: "SELECT role FROM household_members WHERE household_id=? AND user_id=? LIMIT 1",
        args: [params.householdId, params.userId],
      })
    ).rows;
    if (!membership) throw Error("forbidden");
    const actorRole = String(membership.role) as Role;
    if (!canInviteRole(actorRole, params.role)) throw Error("forbidden");

    let code = generateInviteCode();
    for (let i = 0; i < 5; i++) {
      const [clash] = (
        await tx.execute({
          sql: "SELECT code FROM invites WHERE code=? LIMIT 1",
          args: [code],
        })
      ).rows;
      if (!clash) break;
      code = generateInviteCode();
    }

    const now = Date.now();
    const expiresAt = now + ttlDays * 24 * 60 * 60 * 1000;
    await tx.execute({
      sql: "INSERT INTO invites(code, household_id, role, created_by, expires_at, max_uses, uses, revoked, created_at) VALUES(?,?,?,?,?,?,0,0,?)",
      args: [
        code,
        params.householdId,
        params.role,
        params.userId,
        expiresAt,
        maxUses,
        now,
      ],
    });
    return {
      code,
      role: params.role,
      expiresAt,
      maxUses,
      uses: 0,
      createdAt: now,
    };
  });
}

export async function revokeInvite(
  userId: string,
  householdId: string,
  code: string,
): Promise<void> {
  const normalized = normalizeInviteCode(code);
  await withWriteTx(async (tx) => {
    const [membership] = (
      await tx.execute({
        sql: "SELECT role FROM household_members WHERE household_id=? AND user_id=? LIMIT 1",
        args: [householdId, userId],
      })
    ).rows;
    if (!membership || !canManageInvites(String(membership.role) as Role))
      throw Error("forbidden");
    await tx.execute({
      sql: "UPDATE invites SET revoked=1 WHERE code=? AND household_id=?",
      args: [normalized, householdId],
    });
  });
}

export async function previewInvite(rawCode: string): Promise<{
  code: string;
  householdNameEn: string;
  householdNameBn: string;
  role: "parent" | "member";
  memberCount: number;
  expiresAt: number;
}> {
  const code = normalizeInviteCode(rawCode);
  if (!code) throw Error("invite_invalid");
  const client = await getClient();
  const [row] = (
    await client.execute({
      sql: `SELECT i.code, i.role, i.expires_at, i.max_uses, i.uses, i.revoked,
            h.name_en, h.name_bn,
            (SELECT COUNT(*) FROM household_members hm WHERE hm.household_id = h.id) AS member_count
            FROM invites i
            JOIN households h ON h.id = i.household_id
            WHERE i.code = ?
            LIMIT 1`,
      args: [code],
    })
  ).rows;
  if (!row) throw Error("invite_invalid");
  if (Number(row.revoked)) throw Error("invite_revoked");
  if (Number(row.expires_at) < Date.now()) throw Error("invite_expired");
  if (Number(row.uses) >= Number(row.max_uses)) throw Error("invite_used");
  return {
    code: String(row.code),
    householdNameEn: String(row.name_en),
    householdNameBn: String(row.name_bn),
    role: String(row.role) as "parent" | "member",
    memberCount: Number(row.member_count),
    expiresAt: Number(row.expires_at),
  };
}

export async function joinHouseholdByInvite(params: {
  userId: string;
  userName: string;
  tokenHash: string;
  code: string;
  date: string;
}): Promise<{ householdId: string; joined: boolean; version: number }> {
  return withWriteTx(async (tx) => {
    const result = await joinInviteInTx(
      tx,
      params.userId,
      params.userName,
      params.code,
      params.date,
    );
    await tx.execute({
      sql: "UPDATE sessions SET active_household_id=? WHERE token_hash=?",
      args: [result.householdId, params.tokenHash],
    });
    return result;
  });
}

export async function listWorkspaceDetails(
  userId: string,
  householdId: string,
): Promise<{
  role: Role;
  members: WorkspaceAccount[];
  invites: InviteSummary[];
}> {
  const client = await getClient();
  const [membership] = (
    await client.execute({
      sql: "SELECT role FROM household_members WHERE household_id=? AND user_id=? LIMIT 1",
      args: [householdId, userId],
    })
  ).rows;
  if (!membership) throw Error("forbidden");
  const role = String(membership.role) as Role;

  const memberRows = (
    await client.execute({
      sql: `SELECT hm.user_id, hm.role, hm.member_id, hm.joined_at,
            u.name, u.email, u.avatar_url
            FROM household_members hm
            JOIN users u ON u.id = hm.user_id
            WHERE hm.household_id = ?
            ORDER BY CASE hm.role WHEN 'owner' THEN 0 WHEN 'parent' THEN 1 ELSE 2 END, hm.joined_at ASC`,
      args: [householdId],
    })
  ).rows;

  const members: WorkspaceAccount[] = memberRows.map((r) => ({
    userId: String(r.user_id),
    name: String(r.name),
    email: String(r.email),
    avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
    role: String(r.role) as Role,
    memberId: r.member_id ? String(r.member_id) : null,
    joinedAt: Number(r.joined_at),
  }));

  let invites: InviteSummary[] = [];
  if (canManageInvites(role)) {
    const inviteRows = (
      await client.execute({
        sql: `SELECT code, role, expires_at, max_uses, uses, created_at
              FROM invites
              WHERE household_id = ? AND revoked = 0 AND expires_at > ? AND uses < max_uses
              ORDER BY created_at DESC`,
        args: [householdId, Date.now()],
      })
    ).rows;
    invites = inviteRows.map((r) => ({
      code: String(r.code),
      role: String(r.role) as "parent" | "member",
      expiresAt: Number(r.expires_at),
      maxUses: Number(r.max_uses),
      uses: Number(r.uses),
      createdAt: Number(r.created_at),
    }));
  }

  return { role, members, invites };
}

export async function updateWorkspaceMember(params: {
  actorUserId: string;
  householdId: string;
  targetUserId: string;
  role?: Role;
  memberId?: string | null;
}): Promise<void> {
  await withWriteTx(async (tx) => {
    const [actor] = (
      await tx.execute({
        sql: "SELECT role FROM household_members WHERE household_id=? AND user_id=? LIMIT 1",
        args: [params.householdId, params.actorUserId],
      })
    ).rows;
    if (!actor) throw Error("forbidden");
    const actorRole = String(actor.role) as Role;

    const [target] = (
      await tx.execute({
        sql: "SELECT role FROM household_members WHERE household_id=? AND user_id=? LIMIT 1",
        args: [params.householdId, params.targetUserId],
      })
    ).rows;
    if (!target) throw Error("invalid");

    if (params.role !== undefined) {
      if (!canManageMembers(actorRole)) throw Error("forbidden");
      const currentTargetRole = String(target.role) as Role;
      if (currentTargetRole === "owner" && params.role !== "owner") {
        const [owners] = (
          await tx.execute({
            sql: "SELECT COUNT(*) AS cnt FROM household_members WHERE household_id=? AND role='owner'",
            args: [params.householdId],
          })
        ).rows;
        if (Number(owners.cnt) <= 1) throw Error("last_owner");
      }
      await tx.execute({
        sql: "UPDATE household_members SET role=? WHERE household_id=? AND user_id=?",
        args: [params.role, params.householdId, params.targetUserId],
      });
    }

    if (params.memberId !== undefined) {
      const canLink =
        params.actorUserId === params.targetUserId || canManageMembers(actorRole);
      if (!canLink) throw Error("forbidden");
      await tx.execute({
        sql: "UPDATE household_members SET member_id=? WHERE household_id=? AND user_id=?",
        args: [params.memberId, params.householdId, params.targetUserId],
      });
    }
  });
}

export async function removeWorkspaceMember(params: {
  actorUserId: string;
  householdId: string;
  targetUserId: string;
}): Promise<void> {
  await withWriteTx(async (tx) => {
    const [actor] = (
      await tx.execute({
        sql: "SELECT role FROM household_members WHERE household_id=? AND user_id=? LIMIT 1",
        args: [params.householdId, params.actorUserId],
      })
    ).rows;
    if (!actor) throw Error("forbidden");
    const actorRole = String(actor.role) as Role;
    const isSelf = params.actorUserId === params.targetUserId;
    if (!isSelf && !canManageMembers(actorRole)) throw Error("forbidden");

    const [target] = (
      await tx.execute({
        sql: "SELECT role FROM household_members WHERE household_id=? AND user_id=? LIMIT 1",
        args: [params.householdId, params.targetUserId],
      })
    ).rows;
    if (!target) throw Error("invalid");

    if (String(target.role) === "owner") {
      const [owners] = (
        await tx.execute({
          sql: "SELECT COUNT(*) AS cnt FROM household_members WHERE household_id=? AND role='owner'",
          args: [params.householdId],
        })
      ).rows;
      if (Number(owners.cnt) <= 1) throw Error("last_owner");
    }

    await tx.execute({
      sql: "DELETE FROM household_members WHERE household_id=? AND user_id=?",
      args: [params.householdId, params.targetUserId],
    });
    await tx.execute({
      sql: "UPDATE sessions SET active_household_id=NULL WHERE user_id=? AND active_household_id=?",
      args: [params.targetUserId, params.householdId],
    });
  });
}
