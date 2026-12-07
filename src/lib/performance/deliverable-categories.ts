import { type PerformanceDeliverableType } from "@/lib/performance/types";

/** Top-level paralegal Identify Work categories. */
export const PARALEGAL_CATEGORIES = [
  { key: "demand_sent" as const, label: "Demand" },
  { key: "lawsuit_filed" as const, label: "Lawsuit" },
  { key: "lit_event_scheduled" as const, label: "Schedule Lit Event" },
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
  { key: "settlement" as const, label: "Settlement" },
  { key: "discovery_responses" as const, label: "Discovery Responses" },
  { key: "aso" as const, label: "ASO" },
  { key: "other" as const, label: "Other" },
] as const;

export type AttorneyIdentifyCategoryKey = (typeof ATTORNEY_IDENTIFY_CATEGORIES)[number]["key"];

/** Form categories that collect lit event Type / Sub-type fields. */
export function isLitEventIdentifyCategory(category: string) {
  return category === "lit_event_scheduled";
}

/** Type field under Schedule / Completed Lit Event. */
export const LIT_EVENT_KINDS = [
  { key: "deposition", label: "Deposition" },
  { key: "mediation", label: "Mediation" },
  { key: "hearing", label: "Hearing" },
  { key: "trial", label: "Trial" },
] as const;

export type LitEventKind = (typeof LIT_EVENT_KINDS)[number]["key"];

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
}> = ATTORNEY_IDENTIFY_CATEGORIES.map((c) => ({
  key: c.key as PerformanceDeliverableType,
  label: c.label,
}));

export function litEventKindLabel(kind: string | null | undefined) {
  return LIT_EVENT_KINDS.find((k) => k.key === kind)?.label ?? kind ?? null;
}

/**
 * Category / type pill colors (board + Weekly goal progress).
 * Schedule Lit yellow, Lawsuit purple, Discovery orange, Demand blue, ASO/Trial slate,
 * Disbursement green, Settlement rose, Completed Lit teal.
 */
export function performanceCategoryBubbleClass(
  type: PerformanceDeliverableType | string,
  opts?: { trialSet?: boolean },
): string {
  if (opts?.trialSet || type === "trial_set") {
    return "border-slate-500 bg-slate-200 text-slate-950";
  }
  switch (type) {
    case "lit_event_scheduled":
      return "border-yellow-500 bg-yellow-100 text-yellow-950";
    case "lawsuit_filed":
      return "border-purple-500 bg-purple-100 text-purple-950";
    case "discovery_responses":
      return "border-orange-500 bg-orange-100 text-orange-950";
    case "demand_sent":
      return "border-blue-500 bg-blue-100 text-blue-950";
    case "aso":
    case "hearing_trial":
      return "border-slate-400 bg-slate-200 text-slate-900";
    case "disbursement":
      return "border-green-500 bg-green-100 text-green-950";
    case "settlement":
      return "border-rose-400 bg-rose-100 text-rose-950";
    case "deposition":
    case "mediation":
    case "hearing":
      return "border-teal-500 bg-teal-100 text-teal-950";
    case "disengagement":
      return "border-slate-400 bg-slate-100 text-slate-800";
    default:
      return "border-slate-300 bg-white text-slate-700";
  }
}
