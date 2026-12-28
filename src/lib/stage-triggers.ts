import { deriveForecastFeePercent, resolveSettledFeePercent } from "@/lib/calculations";
import { type CaseRecord, type CaseStage, type ExpectedLitigationStatus, type SettlementResult } from "@/lib/types";
import { daysSince, getCalculatedAttorneyFees } from "@/lib/utils";

export type PulseSignal = "disbursed" | "discovery_responses";

/** Days after date signed before auto-promoting Onboarding → Treatment (Txt). */
export const TREATMENT_AUTO_DAYS = 10;

/** Workflow order for pulse suggestions — do not suggest moving to an earlier stage. */
const CASE_STAGE_RANK: Record<CaseStage, number> = {
  Onboarding: 1,
  Txt: 2,
  Dmd: 3,
  Lit: 4,
  Settled: 5,
  Disengaged: 6,
  Referred: 7,
  Terminated: 8,
};

export function caseStageRank(stage: CaseStage) {
  return CASE_STAGE_RANK[stage];
}

export function isPulseStageRegression(currentStage: CaseStage, suggestedStage: CaseStage) {
  return caseStageRank(suggestedStage) < caseStageRank(currentStage);
}

const CONFIRMATION_REQUIRED_STAGES = new Set<CaseStage>([
  "Onboarding",
  "Txt",
  "Dmd",
  "Lit",
  "Settled",
  "Disengaged",
  "Terminated",
  "Referred",
]);

export function stageRequiresSlackConfirmation(stage: CaseStage) {
  return CONFIRMATION_REQUIRED_STAGES.has(stage);
}

export function deriveExpectedLitigationForStage(stage: CaseStage): ExpectedLitigationStatus {
  if (stage === "Lit") return "Lit";
  if (stage === "Dmd") return "Expect";
  return "Pre";
}

function stripSlackMarkdown(text: string) {
  return text
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_([^_]+)_/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

/** Detect pulse-specific signals before stage mapping (e.g. Disbursed → Settled + result). */
export function detectPulseSignal(raw: string): PulseSignal | null {
  const normalized = stripSlackMarkdown(raw).toLowerCase();
  if (normalized.includes("disbursed")) return "disbursed";
  // Discovery / Disclosure — weekly performance deliverable, not a stage change.
  // Match Pulse labels ("Discovery responses — completed", "Litigation · Disclosure — completed")
  // and Slack excerpts ("P's Resp to D's ROGS & RFP", "p's initial disclosures eserved",
  // "Served Pltfs' First Supplemental Disclosures", "Ch. 18 Affidavits").
  if (
    /\bdiscovery\b/.test(normalized) ||
    /\bdisclosures?\b/.test(normalized) ||
    /\binterrogator/.test(normalized) ||
    /(^|[^a-z])ids([^a-z]|$)/.test(normalized) ||
    /\brfps?\b/.test(normalized) ||
    /\brogs?\b/.test(normalized) ||
    /\bch\.?\s*18\b/.test(normalized) ||
    /\bchapter\s*18\b/.test(normalized) ||
    /\bresponses?\s+(served|e-?served|eserved|filed|sent|answered|submitted)\b/.test(normalized) ||
    /\b(served|e-?served|eserved|filed|sent|answered|submitted)\b.{0,40}\b(responses?|discovery|rogs?|rfps?|disclosures?)\b/.test(
      normalized,
    ) ||
    /\b(responses?|discovery|rogs?|rfps?|disclosures?)\b.{0,40}\b(served|e-?served|eserved|filed|sent|answered|submitted)\b/.test(
      normalized,
    )
  ) {
    return "discovery_responses";
  }
  return null;
}

/** Parse a stage label from daily-pulse text — returns null when unrecognized. */
export function parsePulseStageLabel(raw: string): CaseStage | null {
  const normalized = stripSlackMarkdown(raw).toLowerCase();
  if (!normalized) return null;
  // Discovery / Disclosure completions are weekly-goal credits, never a stage move —
  // even when Pulse prefixes them with "Litigation · Disclosure — completed".
  if (detectPulseSignal(raw) === "discovery_responses") return null;
  if (/\bdisclosures?\b/.test(normalized) || /\bdiscovery\s+requests?\b/.test(normalized)) return null;
  if (normalized.includes("disengaged") || normalized.includes("terminated")) return "Disengaged";
  if (normalized.includes("referred")) return "Referred";
  if (detectPulseSignal(raw) === "disbursed" || normalized.includes("settled") || normalized.includes("settlement")) {
    return "Settled";
  }
  if (normalized.includes("litigation") || normalized === "lit") return "Lit";
  if (normalized.includes("demand") || normalized === "dmd") return "Dmd";
  if (normalized.includes("treatment") || normalized === "txt") return "Txt";
  if (normalized.includes("onboarding") || normalized.includes("intake")) return "Onboarding";
  return null;
}

/** Lenient stage label parsing for Slack thread replies. */
export function normalizePulseStageLabel(raw: string): CaseStage {
  return parsePulseStageLabel(raw) ?? "Onboarding";
}

/** Settled / Disbursed pulse lines are applied by the RJL Cases Disbursing sheet sync — skip fan-out. */
export function isPulseStageOwnedByDisbursingSheet(item: {
  suggestedStage: CaseStage | null;
  pulseSignal?: PulseSignal | null;
}) {
  return item.suggestedStage === "Settled" || item.pulseSignal === "disbursed";
}

function completedDemandCredit(item: {
  suggestedStage: CaseStage | null;
  pulseLabel?: string | null;
  reason?: string | null;
  excerpt?: string | null;
}) {
  if (item.suggestedStage !== "Dmd") return false;
  const hay = [item.pulseLabel, item.reason, item.excerpt].filter(Boolean).join(" ");
  return /\bdemands?\b/i.test(hay) && /\b(sent|e-?mailed|mailed|faxed|delivered|submitted)\b/i.test(hay);
}

export function shouldSkipPulseSuggestion(
  record: CaseRecord,
  item: {
    suggestedStage: CaseStage | null;
    pulseSignal?: PulseSignal | null;
    pulseLabel?: string | null;
    reason?: string | null;
    excerpt?: string | null;
  },
) {
  if (isPulseStageOwnedByDisbursingSheet(item)) {
    return "sheet_sync_owned";
  }

  if (item.pulseSignal === "disbursed") {
    if (record.tracker.caseStage === "Settled" && record.tracker.result.disbursedStatus === "Yes") {
      return "already_applied";
    }
    return null;
  }

  // Discovery is a deliverable signal — never skip for stage already-at / regression.
  if (item.pulseSignal === "discovery_responses" || item.suggestedStage == null) {
    return null;
  }

  if (record.tracker.caseStage === item.suggestedStage) return "already_at_stage";

  // A sent demand still counts after the case has moved on. Stage only decides
  // whether confirming the demand should also move the case.
  if (isPulseStageRegression(record.tracker.caseStage, item.suggestedStage)) {
    if (completedDemandCredit(item)) return null;
    return "stage_regression";
  }

  if (
    !record.tracker.isActive &&
    item.suggestedStage !== "Disengaged" &&
    item.suggestedStage !== "Terminated" &&
    item.suggestedStage !== "Referred"
  ) {
    return "inactive_tracker";
  }

  return null;
}

export function recordsEligibleForTreatmentPromotion(records: CaseRecord[], minDays = TREATMENT_AUTO_DAYS) {
  return records.filter((record) => {
    if (!record.tracker.isActive) return false;
    if (record.tracker.caseStage !== "Onboarding") return false;
    if (!record.shared.dateSigned) return false;
    return daysSince(record.shared.dateSigned) >= minDays;
  });
}

export function buildStagePatchFromConfirmation(
  record: CaseRecord,
  stage: CaseStage,
  options?: { markDisbursed?: boolean },
) {
  const patch: {
    caseStage: CaseStage;
    expectedLitigation?: ExpectedLitigationStatus;
    estimatedFeeValue?: number;
    result?: SettlementResult;
  } = {
    caseStage: stage,
  };

  if (stage === "Lit") {
    patch.expectedLitigation = "Lit";
  }

  const priorStage = record.tracker.caseStage;
  const forecastRate =
    stage === "Settled"
      ? resolveSettledFeePercent({
          feePercent: record.tracker.result.feePercent,
          priorCaseStage: priorStage,
          expectedLitigation: record.tracker.expectedLitigation,
          referralFee: record.tracker.referralFee,
        })
      : deriveForecastFeePercent({ caseStage: stage, referralFee: record.tracker.referralFee });

  if (record.tracker.minimumValue != null) {
    patch.estimatedFeeValue = Math.round(record.tracker.minimumValue * forecastRate);
  }

  if (stage === "Settled") {
    patch.result = {
      ...record.tracker.result,
      feePercent: forecastRate,
      attorneyFees:
        getCalculatedAttorneyFees(record.tracker.result.settlementAmount, forecastRate) ??
        record.tracker.result.attorneyFees,
    };
  }

  if (options?.markDisbursed) {
    const now = new Date().toISOString();
    patch.result = {
      ...record.tracker.result,
      disbursedStatus: "Yes",
      checkDisbursedAt: record.tracker.result.checkDisbursedAt ?? now,
    };
  }

  return patch;
}
