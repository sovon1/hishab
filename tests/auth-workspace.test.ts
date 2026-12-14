import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { access } from "../lib/database";
import {
  createHousehold,
  createInvite,
  deleteSession,
  getSessionContext,
  hashPassword,
  joinHouseholdByInvite,
  listWorkspaceDetails,
  loginUser,
  previewInvite,
  registerUser,
  removeWorkspaceMember,
  revokeInvite,
  switchActiveHousehold,
  updateWorkspaceMember,
  upsertGoogleUser,
  verifyPassword,
} from "../lib/auth";
import { publishHousehold, subscribeHousehold } from "../lib/events";
import {
  canInviteRole,
  canManageInvites,
  canPerformBudgetAction,
} from "../lib/permissions";
import type { Action } from "../lib/budget";

const date = "2026-12-14";

function useFreshDb() {
  process.env.DATABASE_URL =
    "file:" +
    join(mkdtempSync(join(tmpdir(), "daybreak-auth-")), "test.db").replaceAll(
      "\\",
      "/",
    );
}

test("password hashing verifies valid passwords and rejects wrong ones", async () => {
  const hash = await hashPassword("secret-pass-123");
  assert.ok(hash.startsWith("scrypt$"));
  assert.equal(await verifyPassword("secret-pass-123", hash), true);
  assert.equal(await verifyPassword("wrong-pass", hash), false);
  assert.equal(await verifyPassword("anything", null), false);
});

test("role permission matrix enforces owner, parent, and member boundaries", () => {
  const expenseAction: Action = {
    type: "expense",
    edit: false,
    entry: {
      id: "e1",
      cat: "grocery",
      who: "amma",
      val: 200,
      note: "Bazar",
      date,
    },
  };
  const planAction: Action = {
    type: "plan",
    en: "Rahman",
    bn: "রহমান",
    income: 70000,
    savings: 10000,
  };
  const resetAction: Action = { type: "reset", demo: false };

  assert.equal(canPerformBudgetAction("owner", expenseAction), true);
  assert.equal(canPerformBudgetAction("owner", planAction), true);
  assert.equal(canPerformBudgetAction("owner", resetAction), true);

  assert.equal(canPerformBudgetAction("parent", expenseAction), true);
  assert.equal(canPerformBudgetAction("parent", planAction), true);
  assert.equal(canPerformBudgetAction("parent", resetAction), false);

  assert.equal(canPerformBudgetAction("member", expenseAction), true);
  assert.equal(canPerformBudgetAction("member", { type: "remove", id: "e1" }), true);
  assert.equal(canPerformBudgetAction("member", planAction), false);
  assert.equal(canPerformBudgetAction("member", resetAction), false);

  assert.equal(canManageInvites("owner"), true);
  assert.equal(canManageInvites("parent"), true);
  assert.equal(canManageInvites("member"), false);
  assert.equal(canInviteRole("owner", "parent"), true);
  assert.equal(canInviteRole("parent", "parent"), false);
  assert.equal(canInviteRole("parent", "member"), true);
});

test("registration adopts guest household, supports login/logout, and blocks duplicate emails", async () => {
  useFreshDb();

  // Guest creates a custom expense before registering
  const guestOwner = "guest-household-hash-1";
  const initialGuest = await access(guestOwner, date);
  await access(guestOwner, date, {
    version: initialGuest.version,
    date,
    action: {
      type: "expense",
      edit: false,
      entry: {
        id: "guest1",
        cat: "grocery",
        who: "amma",
        val: 450,
        note: "Fish",
        date,
      },
    },
  });

  const reg = await registerUser({
    name: "Amma",
    email: "Amma@Example.com",
    password: "password123",
    date,
    guestOwner,
  });

  assert.equal(reg.context.user.email, "amma@example.com");
  assert.equal(reg.context.activeHouseholdId, guestOwner);
  assert.equal(reg.context.role, "owner");

  // Adopted household still has the guest's recorded expense
  const loaded = await access(reg.context.activeHouseholdId, date);
  assert.ok(loaded.rows.some((r) => r.id === "guest1" && r.val === 450));

  // Duplicate email rejected
  await assert.rejects(
    registerUser({
      name: "Other",
      email: "amma@example.com",
      password: "password456",
      date,
    }),
    /email_taken/,
  );

  // Bad password rejected, valid login succeeds
  await assert.rejects(
    loginUser({ email: "amma@example.com", password: "wrong", date }),
    /bad_credentials/,
  );
  const loggedIn = await loginUser({
    email: "amma@example.com",
    password: "password123",
    date,
  });
  assert.equal(loggedIn.context.activeHouseholdId, guestOwner);

  // Logout invalidates session
  await deleteSession(loggedIn.sessionToken);
  assert.equal(await getSessionContext(loggedIn.sessionToken), null);
});

test("shared family invite flow, shared budget sync, roles, and last-owner guard", async () => {
  useFreshDb();

  const amma = await registerUser({
    name: "Amma",
    email: "amma@family.test",
    password: "password123",
    date,
  });

  // Amma creates an invite for Abba as parent
  const invite = await createInvite({
    userId: amma.context.user.id,
    householdId: amma.context.activeHouseholdId,
    role: "parent",
  });
  const preview = await previewInvite(invite.code);
  assert.equal(preview.role, "parent");
  assert.equal(preview.code, invite.code);

  // Abba registers directly using the invite code
  const abba = await registerUser({
    name: "Abba",
    email: "abba@family.test",
    password: "password123",
    date,
    inviteCode: invite.code,
  });

  assert.equal(
    abba.context.activeHouseholdId,
    amma.context.activeHouseholdId,
  );
  assert.equal(abba.context.role, "parent");
  assert.equal(abba.context.memberId, "abba");

  // Parent cannot invite another parent, but can invite a member
  await assert.rejects(
    createInvite({
      userId: abba.context.user.id,
      householdId: abba.context.activeHouseholdId,
      role: "parent",
    }),
    /forbidden/,
  );
  const memberInvite = await createInvite({
    userId: abba.context.user.id,
    householdId: abba.context.activeHouseholdId,
    role: "member",
  });

  // Sovon registers separately, then joins via invite code
  const sovon = await registerUser({
    name: "Sovon",
    email: "sovon@family.test",
    password: "password123",
    date,
  });
  await joinHouseholdByInvite({
    userId: sovon.context.user.id,
    userName: sovon.context.user.name,
    tokenHash: sovon.context.tokenHash,
    code: memberInvite.code,
    date,
  });

  // Revoked invite cannot be used anymore
  await revokeInvite(
    amma.context.user.id,
    amma.context.activeHouseholdId,
    memberInvite.code,
  );
  await assert.rejects(previewInvite(memberInvite.code), /invite_revoked/);

  // Amma records an expense -> Abba reads the exact same household and sees it immediately
  const before = await access(amma.context.activeHouseholdId, date);
  const updated = await access(amma.context.activeHouseholdId, date, {
    version: before.version,
    date,
    action: {
      type: "expense",
      edit: false,
      entry: {
        id: "shared1",
        cat: "grocery",
        who: "amma",
        val: 620,
        note: "Vegetables",
        date,
      },
    },
  });
  const abbaView = await access(abba.context.activeHouseholdId, date);
  assert.equal(abbaView.version, updated.version);
  assert.ok(abbaView.rows.some((r) => r.id === "shared1" && r.val === 620));

  // Workspace details list all 3 members with roles
  const details = await listWorkspaceDetails(
    amma.context.user.id,
    amma.context.activeHouseholdId,
  );
  assert.equal(details.members.length, 3);

  // Cannot demote or remove the last owner
  await assert.rejects(
    updateWorkspaceMember({
      actorUserId: amma.context.user.id,
      householdId: amma.context.activeHouseholdId,
      targetUserId: amma.context.user.id,
      role: "parent",
    }),
    /last_owner/,
  );
  await assert.rejects(
    removeWorkspaceMember({
      actorUserId: amma.context.user.id,
      householdId: amma.context.activeHouseholdId,
      targetUserId: amma.context.user.id,
    }),
    /last_owner/,
  );

  // Owner promotes Abba to owner, then removes Sovon
  await updateWorkspaceMember({
    actorUserId: amma.context.user.id,
    householdId: amma.context.activeHouseholdId,
    targetUserId: abba.context.user.id,
    role: "owner",
  });
  await removeWorkspaceMember({
    actorUserId: amma.context.user.id,
    householdId: amma.context.activeHouseholdId,
    targetUserId: sovon.context.user.id,
  });
  const afterRemoval = await listWorkspaceDetails(
    amma.context.user.id,
    amma.context.activeHouseholdId,
  );
  assert.equal(afterRemoval.members.length, 2);

  // Multi-household creation and switching
  const secondId = await createHousehold({
    userId: amma.context.user.id,
    userName: amma.context.user.name,
    tokenHash: amma.context.tokenHash,
    nameEn: "Dhaka Flat",
    nameBn: "ঢাকা বাসা",
    date,
  });
  const ctxAfterCreate = await getSessionContext(amma.sessionToken);
  assert.equal(ctxAfterCreate?.activeHouseholdId, secondId);
  assert.equal(ctxAfterCreate?.households.length, 2);

  await switchActiveHousehold(
    amma.context.user.id,
    amma.context.tokenHash,
    amma.context.activeHouseholdId,
  );
  const ctxSwitchedBack = await getSessionContext(amma.sessionToken);
  assert.equal(ctxSwitchedBack?.activeHouseholdId, amma.context.activeHouseholdId);
});

test("Google OAuth upsert links existing email accounts and creates new ones", async () => {
  useFreshDb();

  const created = await upsertGoogleUser({
    googleId: "google-sub-1",
    email: "raisa@example.com",
    name: "Raisa",
    avatarUrl: "https://example.com/raisa.png",
    date,
  });
  assert.equal(created.context.user.email, "raisa@example.com");
  assert.equal(created.context.role, "owner");

  const again = await upsertGoogleUser({
    googleId: "google-sub-1",
    email: "raisa@example.com",
    name: "Raisa",
    avatarUrl: "https://example.com/raisa.png",
    date,
  });
  assert.equal(again.context.user.id, created.context.user.id);
  assert.equal(
    again.context.activeHouseholdId,
    created.context.activeHouseholdId,
  );
});

test("household event bus delivers live sync notifications to subscribers", () => {
  const received: number[] = [];
  const unsub = subscribeHousehold("hh_live_1", (ev) => {
    received.push(ev.version);
  });
  publishHousehold({
    householdId: "hh_live_1",
    version: 7,
    actorName: "Amma",
    kind: "budget",
    at: Date.now(),
  });
  unsub();
  publishHousehold({
    householdId: "hh_live_1",
    version: 8,
    actorName: "Abba",
    kind: "budget",
    at: Date.now(),
  });
  assert.deepEqual(received, [7]);
});

import { NextRequest } from "next/server";
import {
  ANDROID_APP_ORIGIN,
  corsHeadersFor,
  extractSessionToken,
  verifyMutationRequest,
} from "../lib/http";

test("Android WebView CORS and Bearer token auth work while blocking other cross-site origins", () => {
  const token = "a".repeat(64);
  const androidReq = new NextRequest("https://hishab-weld.vercel.app/api/household", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: ANDROID_APP_ORIGIN,
      "sec-fetch-site": "cross-site",
      authorization: `Bearer ${token}`,
      host: "hishab-weld.vercel.app",
    },
  });
  assert.equal(verifyMutationRequest(androidReq), null);
  assert.equal(extractSessionToken(androidReq), token);
  assert.equal(
    corsHeadersFor(androidReq)["Access-Control-Allow-Origin"],
    ANDROID_APP_ORIGIN,
  );

  const evilReq = new NextRequest("https://hishab-weld.vercel.app/api/household", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://evil.example",
      "sec-fetch-site": "cross-site",
      host: "hishab-weld.vercel.app",
    },
  });
  assert.equal(verifyMutationRequest(evilReq)?.status, 403);
  assert.deepEqual(corsHeadersFor(evilReq), {});
});
