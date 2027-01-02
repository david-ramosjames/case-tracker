import { type AttorneyGoal } from "@/lib/types";

export function goalsCommissionYearsWithGoals(goals: AttorneyGoal[], attorneyId: string) {
  return [...new Set(goals.filter((goal) => goal.attorneyId === attorneyId).map((goal) => goal.year))].sort(
    (a, b) => b - a,
  );
}

/** Current commission year, plus every year that already has a goal for this attorney. */
export function goalsCommissionYearOptions(goals: AttorneyGoal[], attorneyId: string, currentYear: number) {
  return [...new Set([currentYear, ...goalsCommissionYearsWithGoals(goals, attorneyId)])].sort((a, b) => b - a);
}

export function resolveGoalsCommissionYear(input: {
  requestedYear?: string;
  yearsWithGoals: number[];
  currentYear: number;
}) {
  const requested = Number(input.requestedYear);
  const options = new Set([input.currentYear, ...input.yearsWithGoals]);
  if (Number.isInteger(requested) && options.has(requested)) return requested;
  if (input.yearsWithGoals.includes(input.currentYear)) return input.currentYear;
  return input.yearsWithGoals[0] ?? input.currentYear;
}
