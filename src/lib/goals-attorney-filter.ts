import { hasContactRole } from "@/lib/contacts/roles";
import { type AppUser } from "@/lib/types";

function isGoalsAttorney(user: AppUser) {
  return hasContactRole(user, "attorney") && user.name.trim().toLowerCase() !== "referred";
}

/**
 * Goals dropdown: every listed attorney, plus anyone who still has a current
 * commission-year goal even after they were unlisted.
 */
export function goalsAttorneyFilterPeople(users: AppUser[], currentGoalAttorneyIds: Iterable<string>) {
  const withCurrentGoal = new Set(currentGoalAttorneyIds);
  return users
    .filter((user) => isGoalsAttorney(user) && (user.listed !== false || withCurrentGoal.has(user.id)))
    .sort((a, b) => a.name.localeCompare(b.name));
}
