import { CATALOG, ROLE_LABEL, type Definition, type Kind, type Role } from "./catalog";
import { figureForDefinition, type Figure } from "./showcase";

// Publication, trophy plaques and the guide share the same price schedule.
export const WEEKLY_POINTS = { 1: 100, 2: 500, 3: 1500 } as const;
export const PERIOD_WEIGHT = { week: 1, month: 5, quarter: 25 } as const;
export type GuideRole = Role | "closings" | "all";
type Level = { rule: string; points: number };
export type PointExample = {
  id: string;
  title: string;
  icon: Figure;
  who: string;
  levels: Level[];
  proposed?: boolean;
};

export function streakTotal(tier: 1 | 2, weeks: number) {
  return WEEKLY_POINTS[tier] * weeks;
}

function eligibleGroup(def: Definition) {
  if (def.closingOnly) return "Disbursements & reviews";
  if (def.metric === "signed") return "Credited signers";
  if (def.roles.length === 4) return "All roles";
  return def.roles.map(role => role === "firm" ? "Firm" : ROLE_LABEL[role]).join(" & ");
}

function weeklyGoal(def: Definition) {
  const target = def.thresholds?.[0];
  if (def.closingOnly) return def.metric === "reviews"
    ? "At least " + target + " five-star review dated after settlement, across all cases."
    : "The firm completes at least " + target + " disbursements.";
  switch (def.metric) {
    case "overall": return "Finish above 100% on the scorecard.";
    case "contact": return "No assigned client at 30 or more days without contact at Monday’s check.";
    case "sentiment": return "No assigned client with negative sentiment at Monday’s check.";
    case "coverage": return "Miss no more than 5 calls while available on each assigned day.";
    case "reviews": return "Earn at least one five-star review.";
    case "signed": return "Get Intake credit for " + target + " or more signed cases.";
    case "discovery_responses": return "Send at least " + target + " discovery responses.";
    case "lit_event_scheduled": return "Schedule at least " + target + " litigation events.";
    case "lit_completed_combined": return "Complete at least " + target + " litigation events.";
    case "settlement": return "Reach at least one settlement.";
    case "disbursement": return "Complete at least one disbursement.";
    default: return "Meet your weekly Case Tracker goal.";
  }
}

function titleRule(def: Definition) {
  switch (def.metric) {
    case "overall": return "Lead your group with a score above 100%.";
    case "lit_event_scheduled": return "Schedule the most events, at least 4.";
    case "calls": return "Answer the most calls. No minimum.";
    case "texts": return "Send the most texts. No minimum.";
    default: return "Lead your group for the week.";
  }
}

export function pointLevels(def: Definition): Level[] {
  if (def.roles.includes("firm")) return [];
  if (def.kind === "record") {
    const levels: Level[] = [{ rule: "New personal best", points: WEEKLY_POINTS[1] }];
    if (def.compareRole) levels.push({ rule: "New individual high in your group", points: WEEKLY_POINTS[3] });
    return levels;
  }
  if (def.kind === "champion") return [{ rule: titleRule(def), points: WEEKLY_POINTS[2] }];
  const priority = ["reviews", "signed", "contact", "sentiment"].includes(def.metric);
  if (def.kind === "streak") return [{ rule: weeklyGoal(def), points: WEEKLY_POINTS[priority ? 2 : 1] }];
  if (def.rule === "manual") return [{ rule: "Selected by leadership for the week.", points: WEEKLY_POINTS[1] }];
  if (def.rule === "perfect") return [{
    rule: "Above 100% in every eligible week of the " + def.period + ".",
    points: WEEKLY_POINTS[1] * PERIOD_WEIGHT[def.period],
  }];
  const exceptional = def.metric === "signed" && def.period === "week";
  const base = WEEKLY_POINTS[exceptional ? 3 : priority ? 2 : 1] * PERIOD_WEIGHT[def.period];
  const unit = def.closingOnly ? (def.metric === "reviews" ? " five-star reviews after settlement" : " firm disbursements") :
    exceptional ? " signed cases" : def.period === "week" ? " completed events" : "";
  return (def.thresholds ?? []).map((target, i) => ({
    rule: target + "+" + unit + " in a " + def.period,
    points: base * (i + 1),
  }));
}

export function pointExamples(kind: Kind, role: GuideRole): PointExample[] {
  const examples: PointExample[] = CATALOG.filter(def =>
    def.kind === kind && !def.roles.includes("firm") &&
    (role === "all" || (role === "closings" ? def.closingOnly : !def.closingOnly && (def.roles.includes(role) || def.metric === "signed")))
  ).map(def => ({
    id: def.id,
    title: def.metric === "lawsuit_filed" ? "Lawsuits filed" : def.title,
    who: eligibleGroup(def),
    icon: figureForDefinition(def),
    levels: pointLevels(def),
  }));

  // The completed-events title is a proposal only. Keep it out of the live award catalog.
  if (kind === "champion" && (role === "all" || role === "attorney")) examples.push({
    id: "proposed-completed-events", title: "Lit events completed", who: ROLE_LABEL.attorney,
    icon: 1, levels: [{ rule: "Complete the most events, at least 3.", points: WEEKLY_POINTS[2] }], proposed: true,
  });
  return examples;
}
