import type { Action } from "./budget";

export type Role = "owner" | "parent" | "member";

const PARENT_ONLY_ACTIONS = new Set<Action["type"]>([
  "plan",
  "bill",
  "removeBill",
  "category",
  "removeCategory",
  "transfer",
  "member",
  "retire",
]);

export function canPerformBudgetAction(role: Role, action: Action): boolean {
  if (role === "owner") return true;
  if (action.type === "reset") return false;
  if (role === "parent") return true;
  // "member" can record, edit, and remove expenses; structural budget changes require parent/owner.
  return !PARENT_ONLY_ACTIONS.has(action.type);
}

export function canManageInvites(role: Role): boolean {
  return role === "owner" || role === "parent";
}

export function canInviteRole(actorRole: Role, targetRole: "parent" | "member"): boolean {
  if (actorRole === "owner") return true;
  if (actorRole === "parent") return targetRole === "member";
  return false;
}

export function canManageMembers(role: Role): boolean {
  return role === "owner";
}

export function canEditStructure(role: Role): boolean {
  return role === "owner" || role === "parent";
}
