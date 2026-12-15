import { isAdminRole } from "@/lib/auth/access";
import { type UserRole } from "@/lib/types";

/** Admins + managers can assign Bud Light / 5-star awards for a week. */
export function canManageTrophyAwards(role: UserRole | null | undefined) {
  return isAdminRole(role) || role === "manager" || role === "paralegal_manager";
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
