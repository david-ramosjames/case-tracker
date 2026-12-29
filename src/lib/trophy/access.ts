import { isAdminRole } from "@/lib/auth/access";
import { type UserRole } from "@/lib/types";

export function canControlTrophySlack(user: { email: string; role: UserRole | null } | null) {
  return !!user && user.email.trim().toLowerCase() === "david@ramosjames.com" && canManageTrophyAwards(user.role);
}

/** Admins + managers can assign Bud Light / 5-star awards for a week. */
export function canManageTrophyAwards(role: UserRole | null | undefined) {
  return isAdminRole(role) || role === "manager" || role === "paralegal_manager";
}

/** Cross-week submission history is reserved for administrators. */
export function canViewSubmissionHistory(role: UserRole | null | undefined) {
  return isAdminRole(role);
}

/** Managers can enter results, but only administrators can rehearse a reveal. */
export function canPreviewTrophyReveals(role: UserRole | null | undefined) {
  return isAdminRole(role);
}

/** Award entry access alone never grants access to someone else's collection. */
export function canBrowseTrophyRooms(role: UserRole | null | undefined) {
  return isAdminRole(role);
}

export function trophyOwnerId(
  role: UserRole | null | undefined, ownId: string | undefined,
  requested: string | null | undefined, listed: { id: string }[],
) {
  if (canBrowseTrophyRooms(role) && requested && listed.some(person => person.id === requested)) return requested;
  return ownId;
}
