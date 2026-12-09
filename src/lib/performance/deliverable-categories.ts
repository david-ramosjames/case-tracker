import { type PerformanceDeliverableType } from "@/lib/performance/types";

/** Top-level paralegal Identify Work categories. */
export const PARALEGAL_CATEGORIES = [
  { key: "demand_sent" as const, label: "Demand" },
  { key: "lawsuit_filed" as const, label: "Lawsuit" },
  { key: "lit_event_scheduled" as const, label: "Schedule Lit Event" },
  { key: "trial_scheduled" as const, label: "Set Trial" },
  { key: "discovery_responses" as const, label: "Discovery Responses" },
  { key: "aso" as const, label: "ASO" },
  { key: "other" as const, label: "Other" },
] as const;

export type ParalegalCategoryKey = (typeof PARALEGAL_CATEGORIES)[number]["key"];

/**
 * Top-level attorney Identify Work categories (includes Settlement).
 * Completed lit events come from DocketFlow / confirmations — not manual Identify create.
 */
export const ATTORNEY_IDENTIFY_CATEGORIES = [
  { key: "demand_sent" as const, label: "Demand" },
  { key: "lawsuit_filed" as const, label: "Lawsuit" },
  { key: "lit_event_scheduled" as const, label: "Schedule Lit Event" },
  { key: "trial_scheduled" as const, label: "Set Trial" },
  { key: "settlement" as const, label: "Settlement" },
  { key: "discovery_responses" as const, label: "Discovery Responses" },
  { key: "aso" as const, label: "ASO" },
  { key: "other" as const, label: "Other" },
] as const;

export type AttorneyIdentifyCategoryKey = (typeof ATTORNEY_IDENTIFY_CATEGORIES)[number]["key"];

/** Form categories that collect lit event Type / Sub-type fields (not Set Trial). */
export function isLitEventIdentifyCategory(category: string) {
  return category === "lit_event_scheduled";
}

/** Identify Work category that creates a trial setting. */
export function isSetTrialIdentifyCategory(category: string) {
  return category === "trial_scheduled";
}

/** Type field under Schedule Lit Event (Trial is its own Set Trial category). */
export const LIT_EVENT_KINDS = [
  { key: "deposition", label: "Deposition" },
  { key: "mediation", label: "Mediation" },
  { key: "hearing", label: "Hearing" },
] as const;

/** All hearing_type values we still recognize on stored rows, including trial. */
export const LIT_EVENT_KIND_LABELS = [
  ...LIT_EVENT_KINDS,
  { key: "trial" as const, label: "Trial" },
] as const;

export type LitEventKind = (typeof LIT_EVENT_KIND_LABELS)[number]["key"];

/** Sub-type when Type is Deposition (stored on documentLabel). */
export const DEPOSITION_PARTY_ROLES = ["Defendant", "Corp Rep", "Expert", "Plaintiff", "Other"] as const;

export type DepositionPartyRole = (typeof DEPOSITION_PARTY_ROLES)[number];

/** Map Identify Type → stored deliverable type for a completed (attended) lit event. */
export function completedLitEventDeliverableType(kind: LitEventKind): PerformanceDeliverableType {
  if (kind === "trial") return "hearing_trial";
  return kind;
}

/** @deprecated Prefer ATTORNEY_IDENTIFY_CATEGORIES — kept for older imports. */
export const ATTORNEY_OUTPUT_TYPES: Array<{
  key: PerformanceDeliverableType;
  label: string;
}> = ATTORNEY_IDENTIFY_CATEGORIES.filter((c) => c.key !== "trial_scheduled").map((c) => ({
  key: c.key as PerformanceDeliverableType,
  label: c.label,
}));

export function litEventKindLabel(kind: string | null | undefined) {
  return LIT_EVENT_KIND_LABELS.find((k) => k.key === kind)?.label ?? kind ?? null;
}

/**
 * Category / type pill colors (board + Weekly goal progress).
 * Schedule Lit yellow · Lawsuit purple · Discovery orange · Demand blue ·
 * ASO/Trial gray · Disbursement green · Settlement indigo · Completed Lit teal.
 */
export function performanceCategoryBubbleClass(
  type: PerformanceDeliverableType | string,
  opts?: { trialSet?: boolean },
): string {
  // Full static class strings so Tailwind's scanner always keeps these colors.
  if (opts?.trialSet || type === "trial_set") {
    return "border border-solid border-slate-600 bg-slate-300 text-slate-950";
  }
  switch (type) {
    case "lit_event_scheduled":
      return "border border-solid border-yellow-600 bg-yellow-200 text-yellow-950";
    case "lawsuit_filed":
      return "border border-solid border-purple-600 bg-purple-200 text-purple-950";
    case "discovery_responses":
      return "border border-solid border-orange-600 bg-orange-200 text-orange-950";
    case "demand_sent":
      return "border border-solid border-blue-600 bg-blue-200 text-blue-950";
    case "aso":
    case "hearing_trial":
      return "border border-solid border-slate-600 bg-slate-300 text-slate-950";
    case "disbursement":
      return "border border-solid border-green-600 bg-green-200 text-green-950";
    case "settlement":
      return "border border-solid border-indigo-600 bg-indigo-200 text-indigo-950";
    case "deposition":
    case "mediation":
    case "hearing":
      return "border border-solid border-teal-600 bg-teal-200 text-teal-950";
    case "disengagement":
      return "border border-solid border-slate-500 bg-slate-200 text-slate-900";
    case "other":
      return "border border-solid border-pink-500 bg-pink-100 text-pink-950";
    default:
      return "border border-solid border-slate-400 bg-slate-100 text-slate-800";
  }
}
