import type { CaseRecord, CaseStage, CaseStatus, SettlementResult, TrackerEntry } from "@/lib/types";

/** Active pipeline stages (UI labels: Onboarding, Treatment, Demand, Litigation, Settled). */
export const ACTIVE_CASE_STAGES = new Set<CaseStage>(["Onboarding", "Txt", "Dmd", "Lit", "Settled"]);

/** Closed pipeline stages (Disengaged, Terminated, Referred). Disbursed is handled via result.disbursedStatus. */
export const CLOSED_CASE_STAGES = new Set<CaseStage>(["Disengaged", "Terminated", "Referred"]);

export function isCaseFullyDisbursed(result: Pick<SettlementResult, "disbursedStatus" | "disburseDate">): boolean {
  return result.disbursedStatus === "Yes" && Boolean(result.disburseDate?.trim());
}

/** Clear case-level disburse closure unless the case is Settled and fully disbursed. */
export function applyOpenSettledTrackerFallback<T extends Pick<TrackerEntry, "caseStage" | "result" | "disbursements">>(
  tracker: T,
): T {
  if (CLOSED_CASE_STAGES.has(tracker.caseStage)) return tracker;
  if (tracker.caseStage === "Settled" && isCaseFullyDisbursed(tracker.result)) return tracker;

  return {
    ...tracker,
    result: {
      ...tracker.result,
      disbursedStatus: "No",
      disburseDate: null,
      checkDisbursedAt: null,
      resultQuarter: null,
    },
  };
}

/**
 * Overall case status (Active / Closed) is derived from tracker stage + disbursement — not edited manually.
 * A case closes when it is Settled and fully disbursed, or when moved to a closed pipeline stage.
 */
export function deriveCaseStatusFromTracker(
  stage: CaseStage,
  result: Pick<SettlementResult, "disbursedStatus" | "disburseDate">,
): CaseStatus {
  if (CLOSED_CASE_STAGES.has(stage)) return "Closed";
  if (stage === "Settled" && isCaseFullyDisbursed(result)) return "Closed";
  return "Active";
}

export function isClosedCase(record: Pick<CaseRecord, "shared">) {
  return record.shared.status === "Closed";
}

/** Active for pickers / identify — excludes closed stages even if shared.status is stale. */
export function isActiveCase(record: Pick<CaseRecord, "shared" | "tracker">) {
  if (CLOSED_CASE_STAGES.has(record.tracker.caseStage)) return false;
  return !isClosedCase(record);
}

/** Tracker uses attorney name "Referred" for matters sent out. */
export function isReferredAttorney(record: Pick<CaseRecord, "attorney">): boolean {
  return record.attorney.name.trim().toLowerCase() === "referred";
}

/** A firm case number means the matter was signed directly. */
export function hasDirectSignedCaseNumber(caseNumber: string | null | undefined): boolean {
  const value = (caseNumber ?? "").trim();
  if (!value) return false;
  return value.toLowerCase() !== "unlinked case";
}

/**
 * Signed-case metrics: one row per directly signed case.
 * A later referral still counts when the file has a case number and a signing date.
 * Matters referred without a direct sign have no case number, or only a placeholder
 * attorney "Referred" file with no signature date, and do not count.
 * Older retained matters may only have DocketFlow created_at — that still counts when present.
 */
export function countsTowardSignedCaseMetrics(
  record: Pick<CaseRecord, "shared" | "tracker" | "attorney">,
): boolean {
  if (!hasDirectSignedCaseNumber(record.shared.caseNumber)) return false;
  const signed = record.shared.dateSigned?.trim();
  if (!signed || !/^\d{4}-\d{2}-\d{2}/.test(signed)) return false;
  if (isReferredAttorney(record) && !record.shared.dateSignedFromSignature) return false;
  return true;
}

/** Active pipeline cases still need periodic attorney review and Slack reminders. */
export function caseRequiresOngoingUpdates(record: Pick<CaseRecord, "shared" | "tracker">) {
  // Closed stages never need update nags — even if shared.status is stale.
  if (CLOSED_CASE_STAGES.has(record.tracker.caseStage)) return false;
  return !isClosedCase(record);
}
