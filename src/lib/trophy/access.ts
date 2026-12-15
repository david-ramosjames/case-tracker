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
