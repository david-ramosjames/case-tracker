import { getAttorneyCommissionStartMonth } from "@/lib/auth/access";
import {
  getCurrentCommissionYear,
  getRecordDisburseDate,
  isDateInCalendarYear,
  isDateInCommissionYear,
} from "@/lib/commission-year";
import { deriveCaseStatusFromTracker, isCaseFullyDisbursed } from "@/lib/case-status";
import {
  areAllDisbursementPartiesDisbursed,
  areAllDisbursementPartiesSettled,
  getCaseAttorneyFees,
  getDisbursementAttorneyFees,
  getDisbursementSettlementAmount,
  hasMultipleDisbursements,
} from "@/lib/disbursements";
import { getAttorneyOnlyGoals } from "@/lib/firm-goals";
import { coerceReductionsStatus } from "@/lib/case-options";
import { coerceDisbursementPlan } from "@/lib/results-workflow-ui";
import {
  type AttorneyGoal,
  type CaseDisbursement,
  type CaseRecord,
  type CaseStatus,
  type CheckStatus,
  type ClosingStatus,
  type DisbursementPlan,
  type ReductionsStatus,
  type ReleaseStatus,
} from "@/lib/types";

export type ResultsRowWorkflow = {
  releaseStatus: ReleaseStatus;
  reductionsStatus: ReductionsStatus;
  checkStatus: CheckStatus;
  closingStatus: ClosingStatus;
  disbursementPlan: DisbursementPlan;
  disbursementStatusNote: string | null;
  targetResolutionQuarter: string | null;
};

export function partyWorkflowInitialized(party: CaseDisbursement): boolean {
  return (
    party.releaseStatus != null ||
    party.reductionsStatus != null ||
    party.checkStatus != null ||
    party.closingStatus != null ||
    party.disbursementPlan != null ||
    party.disbursementStatusNote != null ||
    party.targetResolutionQuarter != null
  );
}

/** Workflow shown on a Results row. Multi-client rows keep their own saved statuses. */
export function resultsRowWorkflow(
  record: CaseRecord,
  party: CaseDisbursement | null,
): ResultsRowWorkflow {
  const result = record.tracker.result;
  const independent = Boolean(party && record.tracker.disbursements.length > 1 && partyWorkflowInitialized(party));
  if (!party || !independent) {
    return {
      releaseStatus: result.releaseStatus,
      reductionsStatus: coerceReductionsStatus(result.reductionsStatus),
      checkStatus: result.checkStatus,
      closingStatus: result.closingStatus,
      disbursementPlan: coerceDisbursementPlan(result.disbursementPlan),
      disbursementStatusNote: result.disbursementStatusNote,
      targetResolutionQuarter: record.tracker.targetResolutionQuarter,
    };
  }
  return {
    releaseStatus: (party.releaseStatus ?? result.releaseStatus) as ReleaseStatus,
    reductionsStatus: coerceReductionsStatus(party.reductionsStatus ?? result.reductionsStatus),
    checkStatus: (party.checkStatus ?? result.checkStatus) as CheckStatus,
    closingStatus: (party.closingStatus ?? result.closingStatus) as ClosingStatus,
    disbursementPlan: coerceDisbursementPlan(party.disbursementPlan ?? result.disbursementPlan),
    disbursementStatusNote: party.disbursementStatusNote ? party.disbursementStatusNote : null,
    targetResolutionQuarter: party.targetResolutionQuarter ? party.targetResolutionQuarter : null,
  };
}

export type ResultsPartyPeriodStatus = "disbursed_in_period" | "open_undisbursed" | "prior_period_excluded";

/** Plain-language rules shown on the Results page. */
export const RESULTS_TAB_VISIBILITY_RULES = [
  "Disbursement in the current calendar year or the attorney commission year.",
  "Open settlements waiting to disburse — any settlement date.",
  "Multi-claimant cases list each party on its own row (same as Cases disbursing).",
  "Parties with a disbursement date show as Closed on Open/Closed (still visible under Closed / All).",
  "Fully disbursed and closed cases stay visible when disbursed in period.",
] as const;

export const RESULTS_TAB_AMOUNT_RULES = [
  "Gross Settlement $ and RJL Fees = disbursed this period plus expected open amounts.",
  "Period = current calendar year or the attorney commission year (either qualifies).",
  "Case total hints show the full case across all parties and years.",
] as const;

export type ResultsPeriodContext = {
  calendarYear: number;
  commissionYear: number;
  startMonth: number;
  monthCount: number;
};

export type OutputPeriodContext = {
  mode: "calendar" | "commission";
  periodYear: number;
  startMonth: number;
  monthCount: number;
};

type PartySlice = {
  party: CaseDisbursement | null;
  legacy: boolean;
};

function listPartySlices(record: CaseRecord): PartySlice[] {
  if (record.tracker.disbursements.length > 0) {
    return record.tracker.disbursements.map((party) => ({ party, legacy: false }));
  }
  return [{ party: null, legacy: true }];
}

/** One Results-table line — matches Cases disbursing: each claimant/party is its own row. */
export type ResultsDisplayRow = {
  record: CaseRecord;
  party: CaseDisbursement | null;
  rowKey: string;
  clientName: string;
  settlementDate: string | null;
  disburseDate: string | null;
  settlementAmount: number;
  attorneyFees: number;
  feePercent: number | null;
  partyDisbursed: boolean;
};

/**
 * Expand Results-tab cases into one row per disbursement party (or a single legacy row).
 * Same shape as Cases disbursing: client name comes from the party label when present.
 */
export function buildResultsDisplayRows(records: CaseRecord[]): ResultsDisplayRow[] {
  const rows: ResultsDisplayRow[] = [];
  for (const record of records) {
    for (const slice of listPartySlices(record)) {
      const settlementAmount = getPartyGrossSettlement(slice.party, slice.legacy, record);
      const attorneyFees = getPartyRjlFees(slice.party, slice.legacy, record);
      const feePercent = settlementAmount > 0 ? attorneyFees / settlementAmount : null;
      rows.push({
        record,
        party: slice.party,
        rowKey: slice.party ? `${record.shared.id}:${slice.party.id}` : record.shared.id,
        clientName: slice.party?.partyLabel?.trim() || record.shared.clientName,
        settlementDate: getPartySettlementDate(slice.party, slice.legacy, record),
        disburseDate: getPartyDisburseDate(slice.party, slice.legacy, record),
        settlementAmount,
        attorneyFees,
        feePercent,
        partyDisbursed: slice.legacy
          ? isLegacyDisbursed(record)
          : Boolean(slice.party && isPartyDisbursed(slice.party)),
      });
    }
  }
  return rows;
}

/**
 * Open/Closed for a Results party row. Already-disbursed parties (disburse date set)
 * count as Closed even when the case still has open co-parties — so Open hides Breonna/Erika
 * on 1024 while Leon/Scarlet stay Open.
 */
export function resultsDisplayRowStatus(row: Pick<ResultsDisplayRow, "record" | "partyDisbursed">): CaseStatus {
  if (row.partyDisbursed) return "Closed";
  return deriveCaseStatusFromTracker(row.record.tracker.caseStage, row.record.tracker.result);
}

function isPartySettled(party: CaseDisbursement): boolean {
  return Boolean(party.settlementDate) || (party.settlementAmount ?? 0) > 0 || party.pendingRemaining;
}

function isPartyDisbursed(party: CaseDisbursement): boolean {
  return Boolean(party.disburseDate?.trim()) && !party.pendingRemaining;
}

function isLegacySettled(record: CaseRecord): boolean {
  const result = record.tracker.result;
  return Boolean(result.settlementDate) || (result.settlementAmount ?? 0) > 0;
}

function isLegacyDisbursed(record: CaseRecord): boolean {
  return Boolean(getRecordDisburseDate(record.tracker.result));
}

export function isDateInResultsPeriod(
  dateValue: string | null | undefined,
  context: ResultsPeriodContext,
): boolean {
  return (
    isDateInCalendarYear(dateValue, context.calendarYear) ||
    isDateInCommissionYear(dateValue, context.commissionYear, context.startMonth, context.monthCount)
  );
}

export function isDateInOutputPeriod(dateValue: string | null | undefined, context: OutputPeriodContext): boolean {
  if (context.mode === "calendar") {
    return isDateInCalendarYear(dateValue, context.periodYear);
  }
  return isDateInCommissionYear(dateValue, context.periodYear, context.startMonth, context.monthCount);
}

function findActiveAttorneyGoal(
  attorneyGoals: AttorneyGoal[],
  attorneyId: string,
  refDate = new Date(),
): AttorneyGoal | null {
  const startMonth = getAttorneyCommissionStartMonth(attorneyGoals, attorneyId);
  const currentYear = getCurrentCommissionYear(startMonth, refDate);
  const exact =
    attorneyGoals.find((item) => item.attorneyId === attorneyId && item.year === currentYear) ?? null;
  if (exact) return exact;

  return (
    attorneyGoals
      .filter((item) => item.attorneyId === attorneyId)
      .find((item) => {
        const start = new Date(item.year, item.commissionYearStartMonth - 1, 1);
        const months = item.commissionMonthCount ?? 12;
        const end = new Date(start.getFullYear(), start.getMonth() + months, 0, 23, 59, 59, 999);
        return refDate >= start && refDate <= end;
      }) ?? null
  );
}

export function resolveResultsPeriodContext(
  record: CaseRecord,
  goals: AttorneyGoal[],
  refDate = new Date(),
): ResultsPeriodContext {
  const attorneyGoals = getAttorneyOnlyGoals(goals);
  const startMonth = getAttorneyCommissionStartMonth(attorneyGoals, record.shared.attorneyId);
  const goal = findActiveAttorneyGoal(attorneyGoals, record.shared.attorneyId, refDate);

  return {
    calendarYear: refDate.getFullYear(),
    commissionYear: goal?.year ?? getCurrentCommissionYear(startMonth, refDate),
    startMonth: goal?.commissionYearStartMonth ?? startMonth,
    monthCount: goal?.commissionMonthCount ?? 12,
  };
}

export function resolveOutputPeriodContextForRecord(
  record: CaseRecord,
  mode: OutputPeriodContext["mode"],
  periodYear: number,
  goalsByAttorney: Map<string, AttorneyGoal>,
  attorneyGoals: AttorneyGoal[],
): OutputPeriodContext {
  const goal = goalsByAttorney.get(record.shared.attorneyId);
  const startMonth =
    goal?.commissionYearStartMonth ??
    getAttorneyCommissionStartMonth(attorneyGoals, record.shared.attorneyId);

  return { mode, periodYear, startMonth, monthCount: goal?.commissionMonthCount ?? 12 };
}

function getPartyGrossSettlement(party: CaseDisbursement | null, legacy: boolean, record: CaseRecord) {
  if (party) return getDisbursementSettlementAmount(party, record);
  return record.tracker.result.settlementAmount ?? 0;
}

function getPartyRjlFees(party: CaseDisbursement | null, legacy: boolean, record: CaseRecord) {
  if (party) return getDisbursementAttorneyFees(party, record);
  return getCaseAttorneyFees(record);
}

function getPartyDisburseDate(party: CaseDisbursement | null, legacy: boolean, record: CaseRecord) {
  if (party) return party.disburseDate;
  return getRecordDisburseDate(record.tracker.result);
}

function getPartySettlementDate(party: CaseDisbursement | null, legacy: boolean, record: CaseRecord) {
  if (party) return party.settlementDate;
  return record.tracker.result.settlementDate;
}

export function getPartyResultsPeriodStatus(
  slice: PartySlice,
  record: CaseRecord,
  context: ResultsPeriodContext,
): ResultsPartyPeriodStatus {
  const { party, legacy } = slice;

  if (legacy) {
    const disburseDate = getRecordDisburseDate(record.tracker.result);
    if (disburseDate) {
      return isDateInResultsPeriod(disburseDate, context)
        ? "disbursed_in_period"
        : "prior_period_excluded";
    }
    return isLegacySettled(record) ? "open_undisbursed" : "prior_period_excluded";
  }

  if (!party) return "prior_period_excluded";

  if (isPartyDisbursed(party)) {
    return isDateInResultsPeriod(party.disburseDate, context)
      ? "disbursed_in_period"
      : "prior_period_excluded";
  }

  return isPartySettled(party) ? "open_undisbursed" : "prior_period_excluded";
}

export function getPartyOutputPeriodStatus(
  slice: PartySlice,
  record: CaseRecord,
  context: OutputPeriodContext,
): ResultsPartyPeriodStatus {
  const { party, legacy } = slice;

  if (legacy) {
    const disburseDate = getRecordDisburseDate(record.tracker.result);
    if (disburseDate) {
      return isDateInOutputPeriod(disburseDate, context)
        ? "disbursed_in_period"
        : "prior_period_excluded";
    }
    return isLegacySettled(record) ? "open_undisbursed" : "prior_period_excluded";
  }

  if (!party) return "prior_period_excluded";

  if (isPartyDisbursed(party)) {
    return isDateInOutputPeriod(party.disburseDate, context)
      ? "disbursed_in_period"
      : "prior_period_excluded";
  }

  return isPartySettled(party) ? "open_undisbursed" : "prior_period_excluded";
}

function sumResultsPartyAmounts(
  record: CaseRecord,
  context: ResultsPeriodContext,
  includeOpen: boolean,
) {
  let settlementAmount = 0;
  let attorneyFees = 0;

  for (const slice of listPartySlices(record)) {
    const status = getPartyResultsPeriodStatus(slice, record, context);
    const counts =
      status === "disbursed_in_period" || (includeOpen && status === "open_undisbursed");
    if (!counts) continue;

    settlementAmount += getPartyGrossSettlement(slice.party, slice.legacy, record);
    attorneyFees += getPartyRjlFees(slice.party, slice.legacy, record);
  }

  return { settlementAmount, attorneyFees };
}

function sumOutputPartyAmounts(
  record: CaseRecord,
  context: OutputPeriodContext,
  includeOpen: boolean,
) {
  let settlementAmount = 0;
  let attorneyFees = 0;

  for (const slice of listPartySlices(record)) {
    const status = getPartyOutputPeriodStatus(slice, record, context);
    const counts =
      status === "disbursed_in_period" || (includeOpen && status === "open_undisbursed");
    if (!counts) continue;

    settlementAmount += getPartyGrossSettlement(slice.party, slice.legacy, record);
    attorneyFees += getPartyRjlFees(slice.party, slice.legacy, record);
  }

  return { settlementAmount, attorneyFees };
}

export function getResultsPeriodAmounts(record: CaseRecord, goals: AttorneyGoal[], refDate = new Date()) {
  const context = resolveResultsPeriodContext(record, goals, refDate);
  const amounts = sumResultsPartyAmounts(record, context, true);
  const feePercent =
    amounts.settlementAmount > 0 ? amounts.attorneyFees / amounts.settlementAmount : null;
  return { ...amounts, feePercent, context };
}

export function getCaseTotalAmounts(record: CaseRecord) {
  let settlementAmount = 0;
  let attorneyFees = 0;

  for (const slice of listPartySlices(record)) {
    settlementAmount += getPartyGrossSettlement(slice.party, slice.legacy, record);
    attorneyFees += getPartyRjlFees(slice.party, slice.legacy, record);
  }

  return { settlementAmount, attorneyFees };
}

function hasResultsSettlementOrDisbursementActivity(record: CaseRecord) {
  const { tracker } = record;
  const result = tracker.result;

  if (tracker.disbursements.length > 0) return true;
  if (result.settlementDate || result.disburseDate) return true;
  if ((result.settlementAmount ?? 0) > 0 || (result.attorneyFees ?? 0) > 0) return true;

  return false;
}

export function recordQualifiesForResultsTab(record: CaseRecord, goals: AttorneyGoal[], refDate = new Date()) {
  if (!hasResultsSettlementOrDisbursementActivity(record)) return false;

  const context = resolveResultsPeriodContext(record, goals, refDate);

  for (const slice of listPartySlices(record)) {
    const status = getPartyResultsPeriodStatus(slice, record, context);
    if (status === "disbursed_in_period" || status === "open_undisbursed") {
      return true;
    }
  }

  return false;
}

export function getOutputDisbursedAmounts(
  record: CaseRecord,
  context: OutputPeriodContext,
) {
  return sumOutputPartyAmounts(record, context, false);
}

export function getOutputSettledAmounts(
  record: CaseRecord,
  context: OutputPeriodContext,
) {
  return sumOutputPartyAmounts(record, context, true);
}

export function recordHasMultipleDisbursementParties(record: CaseRecord) {
  return hasMultipleDisbursements(record.tracker);
}

/** Settled stage (sheet column G = Y). Accept DB label "Settlement" defensively. */
function isSettledCaseStage(stage: string | null | undefined) {
  const value = (stage ?? "").trim().toLowerCase();
  return value === "settled" || value === "settlement" || value === "set";
}

/**
 * Fully settled = every party/claim has a settlement date.
 * Settled stage alone is not enough (e.g. 1345: one client settled, co-client still open).
 * A settlement date without Settled stage is also not enough (e.g. 899 / column G = N).
 * Open disbursement does not make an all-parties-settled case partial.
 */
export function recordIsFullySettled(record: CaseRecord) {
  const tracker = record.tracker;

  if (tracker.disbursements.length > 0) {
    if (!areAllDisbursementPartiesSettled(tracker)) return false;
    // All parties settled — require Settled stage (column G) unless already fully disbursed.
    return isSettledCaseStage(tracker.caseStage) || areAllDisbursementPartiesDisbursed(tracker);
  }

  if (!isSettledCaseStage(tracker.caseStage) && !isCaseFullyDisbursed(tracker.result)) {
    return false;
  }
  const result = tracker.result;
  return Boolean(result.settlementDate) || (result.settlementAmount ?? 0) > 0 || isCaseFullyDisbursed(result);
}

export type OutputAuditRow = {
  caseNumber: string;
  clientName: string;
  attorneyName: string;
  periodMode: string;
  periodLabel: string;
  partyLabel: string;
  periodStatus: ResultsPartyPeriodStatus;
  settlementDate: string;
  disburseDate: string;
  grossSettlementInPeriod: number;
  rjlFeesInPeriod: number;
  countsTowardDisbursed: boolean;
  countsTowardSettled: boolean;
  caseTotalGrossSettlement: number;
  caseTotalRjlFees: number;
  multiDisbursement: boolean;
  financialBackfillLocked: boolean;
};

function formatAuditDate(value: string | null) {
  if (!value?.trim()) return "";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toISOString().slice(0, 10);
}

export function buildOutputAuditRows(
  records: CaseRecord[],
  options: {
    mode: OutputPeriodContext["mode"];
    periodYear: number;
    periodLabel: string;
    goalsByAttorney: Map<string, AttorneyGoal>;
    attorneyGoals: AttorneyGoal[];
  },
): OutputAuditRow[] {
  const rows: OutputAuditRow[] = [];
  const caseTotals = new Map<string, ReturnType<typeof getCaseTotalAmounts>>();

  for (const record of records) {
    const context = resolveOutputPeriodContextForRecord(
      record,
      options.mode,
      options.periodYear,
      options.goalsByAttorney,
      options.attorneyGoals,
    );
    const totals = getCaseTotalAmounts(record);
    caseTotals.set(record.shared.id, totals);

    for (const slice of listPartySlices(record)) {
      const status = getPartyOutputPeriodStatus(slice, record, context);
      if (status === "prior_period_excluded") continue;

      const gross = getPartyGrossSettlement(slice.party, slice.legacy, record);
      const fees = getPartyRjlFees(slice.party, slice.legacy, record);
      const partyLabel = slice.party?.partyLabel?.trim() || (slice.legacy ? "Case-level" : "Party");

      rows.push({
        caseNumber: record.shared.caseNumber,
        clientName: record.shared.clientName,
        attorneyName: record.attorney.name,
        periodMode: options.mode,
        periodLabel: options.periodLabel,
        partyLabel,
        periodStatus: status,
        settlementDate: formatAuditDate(getPartySettlementDate(slice.party, slice.legacy, record)),
        disburseDate: formatAuditDate(getPartyDisburseDate(slice.party, slice.legacy, record)),
        grossSettlementInPeriod: gross,
        rjlFeesInPeriod: fees,
        countsTowardDisbursed: status === "disbursed_in_period",
        countsTowardSettled: true,
        caseTotalGrossSettlement: totals.settlementAmount,
        caseTotalRjlFees: totals.attorneyFees,
        multiDisbursement: recordHasMultipleDisbursementParties(record),
        financialBackfillLocked: Boolean(record.tracker.result.financialBackfillLocked),
      });
    }
  }

  return rows.sort((left, right) => {
    const caseCmp = left.caseNumber.localeCompare(right.caseNumber);
    if (caseCmp !== 0) return caseCmp;
    return left.partyLabel.localeCompare(right.partyLabel);
  });
}

function escapeCsvCell(value: string | number | boolean) {
  const text = String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildOutputAuditCsv(rows: OutputAuditRow[]) {
  const headers = [
    "Case Number",
    "Client Name",
    "Attorney",
    "Period Mode",
    "Period",
    "Party",
    "Status",
    "Settlement Date",
    "Disburse Date",
    "Gross Settlement In Period",
    "RJL Fees In Period",
    "Counts Toward Disbursed",
    "Counts Toward Settled",
    "Case Total Gross Settlement",
    "Case Total RJL Fees",
    "Multi Disbursement",
    "Financial Backfill Locked",
  ];

  const lines = [
    headers.join(","),
    ...rows.map((row) =>
      [
        row.caseNumber,
        row.clientName,
        row.attorneyName,
        row.periodMode,
        row.periodLabel,
        row.partyLabel,
        row.periodStatus,
        row.settlementDate,
        row.disburseDate,
        row.grossSettlementInPeriod,
        row.rjlFeesInPeriod,
        row.countsTowardDisbursed ? "Yes" : "No",
        row.countsTowardSettled ? "Yes" : "No",
        row.caseTotalGrossSettlement,
        row.caseTotalRjlFees,
        row.multiDisbursement ? "Yes" : "No",
        row.financialBackfillLocked ? "Yes" : "No",
      ]
        .map(escapeCsvCell)
        .join(","),
    ),
  ];

  return lines.join("\r\n");
}

export function downloadOutputAuditCsv(csv: string, filename: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
