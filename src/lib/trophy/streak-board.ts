import { type AwardDef, type AwardRuntimeState } from "@/lib/trophy/catalog";
import { streakSpec } from "@/lib/trophy/streak-progress";

export const STREAK_HISTORY_WEEKS = 25;

export type StreakBoardRow = {
  goal: string;
  thisWeek: string;
  currentRun: string;
  best: string;
  action: string;
  active: boolean;
};

export function streakGoalText(award: AwardDef) {
  const spec = streakSpec(award.id);
  if (spec) return spec.goalLabel.replace(/ this week$/i, "");
  if (award.id === "team-streak-lit-12") return "Complete more than 12 litigation events";
  if (award.id === "team-streak-settlements-4") return "Close at least 4 settlements";
  if (award.id === "team-streak-disbursements-4") return "Complete at least 4 disbursements";
  if (award.id === "team-streak-5star") return "Earn at least 1 five-star review";
  if (award.id === "team-streak-fees") return "Beat the attorney-fees goal";
  return award.title.replace(/^Streak of\s+/i, "");
}

function runCount(state: AwardRuntimeState) {
  if (state.value != null && state.value !== "" && Number.isFinite(Number(state.value))) {
    return Number(state.value);
  }
  const match = state.detail.match(/(\d+)\s*-?\s*(?:week|quarter)/i);
  return match ? Number(match[1]) : 0;
}

export function streakBoardRow(award: AwardDef, state: AwardRuntimeState): StreakBoardRow {
  const count = runCount(state);
  const unit = state.unit ?? (award.id === "team-streak-fees" ? "quarter" : "week");
  const unitWord =
    unit === "quarter" ? (count === 1 ? "quarter" : "quarters") : count === 1 ? "week" : "weeks";
  const bestN = state.best ?? count;
  const bestUnit =
    unit === "quarter"
      ? bestN === 1
        ? "quarter"
        : "quarters"
      : bestN === 1
        ? "week"
        : "weeks";

  let thisWeek = state.thisPeriod;
  if (!thisWeek) {
    if (/unavailable/i.test(state.detail)) thisWeek = "Progress unavailable this week";
    else if (/Clear so far/i.test(state.detail)) thisWeek = "Clear so far this week";
    else if (state.current != null && state.target != null) {
      thisWeek = `${state.current} of ${state.target} this week`;
    } else if (/Awarded at week close/i.test(state.detail)) thisWeek = "Awarded at week close";
    else thisWeek = count === 0 ? "0 this week" : "Awarded at week close";
  }

  let action = state.action;
  if (!action) {
    if (/unavailable/i.test(state.detail)) action = "Progress unavailable this week";
    else if (/Clear so far/i.test(state.detail)) action = "Clear so far this week";
    else if (/goal met/i.test(state.detail)) action = "This week’s goal met";
    else {
      const more = state.detail.match(/(\d+) more to (keep it going|start)/i);
      action = more
        ? `${more[1]} more to ${more[2]}`
        : count > 0
          ? "Keep it going"
          : "1 more to start";
    }
  }

  return {
    goal: state.goal ?? streakGoalText(award),
    thisWeek,
    currentRun: `${count} ${unitWord}`,
    best:
      unit === "quarter"
        ? `Best ${bestN} ${bestUnit}`
        : `Best ${bestN} ${bestUnit} in the last ${STREAK_HISTORY_WEEKS} weeks`,
    action,
    active: count > 0,
  };
}
