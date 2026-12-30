import { getProjectedFeeValue } from "@/lib/calculations";
import { matchesTargetPeriodFilter, toStandardTargetPeriodLabel } from "@/lib/case-options";
import { CLOSED_CASE_STAGES, countsTowardSignedCaseMetrics, isCaseFullyDisbursed } from "@/lib/case-status";
import { getDisbursementAttorneyFees } from "@/lib/disbursements";
import {
  computeJonQuarterlyFeeProjection,
  computeSignedCasePacing,
  type ExpectedDisbursementQuarterCase,
  type SettledUndisbursedCase,
} from "@/lib/performance/pacing";
import { sortOutstandingByAge, withDaysOutstanding } from "@/lib/performance/outstanding";
import { chicagoDateParts, chicagoTodayYmd, daysInMonth } from "@/lib/performance/weeks";
import { escapeCsvCell } from "@/lib/csv/case-export";
import { type CaseDisbursement, type CaseRecord } from "@/lib/types";

function expectedAttorneyFees(record: CaseRecord): number {
  return record.tracker.result.attorneyFees ?? record.tracker.actualFeeValue ?? 0;
}

function currentExpectedDisbursementQuarterLabel(date = new Date()) {
  const parts = chicagoDateParts(date);
  const quarter = Math.floor((parts.month - 1) / 3) + 1;
  return toStandardTargetPeriodLabel(`Q${quarter}-${String(parts.year % 100).padStart(2, "0")}`) ?? `Q${quarter}-${String(parts.year % 100).padStart(2, "0")}`;
}

/**
 * Unsettled active cases whose Expected disbursement quarter is the current calendar
 * quarter (Chicago). Settled / closed / fully disbursed cases are excluded — settled
 * outstanding is covered by the settled-undisbursed lists.
 */
export function collectExpectedDisbursementThisQuarter(
  records: CaseRecord[],
  usersById: Map<string, string>,
  asOf = new Date(),
): ExpectedDisbursementQuarterCase[] {
  const currentQuarter = currentExpectedDisbursementQuarterLabel(asOf);
  const rows: ExpectedDisbursementQuarterCase[] = [];

  for (const record of records) {
    if (!record.tracker.isActive) continue;
    if (record.tracker.caseStage === "Settled") continue;
    if (CLOSED_CASE_STAGES.has(record.tracker.caseStage)) continue;
    if (record.shared.status === "Closed") continue;
    if (isCaseFullyDisbursed(record.tracker.result)) continue;
    if (!matchesTargetPeriodFilter(currentQuarter, record.tracker.targetResolutionQuarter)) continue;

    const attorneyName = usersById.get(record.shared.attorneyId) ?? "—";
    const fees = getProjectedFeeValue(record) || 0;

    rows.push({
      caseId: record.shared.id,
      caseNumber: record.shared.caseNumber,
      clientName: record.shared.clientName,
      attorneyName,
      caseStage: record.tracker.caseStage,
      expectedAttorneyFees: fees,
      targetResolutionQuarter: record.tracker.targetResolutionQuarter ?? null,
      settlementDate: record.tracker.result.settlementDate,
    });
  }

  return rows.sort((a, b) => b.expectedAttorneyFees - a.expectedAttorneyFees);
}

function isPartyDisbursed(party: CaseDisbursement): boolean {
  return Boolean(party.disburseDate?.trim()) && !party.pendingRemaining;
}

/**
 * Outstanding aging is per individual/party, not case-level.
 * Requires Settled stage (sheet column G = Y / full settlement) — same gate as
 * stage sync. Party settlement dates alone do not qualify (e.g. 782 Treatment).
 * A co-party without their own settlement date does not get days.
 */
export function collectSettledUndisbursed(
  records: CaseRecord[],
  usersById: Map<string, string>,
  asOfYmd = chicagoTodayYmd(),
): SettledUndisbursedCase[] {
  const rows: Omit<SettledUndisbursedCase, "daysOutstanding">[] = [];
  for (const record of records) {
    // Column G Y → Settled. Without that, party H dates are not outstanding yet.
    if (record.tracker.caseStage !== "Settled") continue;

    const attorneyName = usersById.get(record.shared.attorneyId) ?? "—";

    if (record.tracker.disbursements.length > 0) {
      for (const party of record.tracker.disbursements) {
        if (!party.settlementDate) continue;
        if (isPartyDisbursed(party)) continue;
        rows.push({
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          clientName: party.partyLabel?.trim() || record.shared.clientName,
          attorneyName,
          expectedAttorneyFees: getDisbursementAttorneyFees(party, record),
          settlementDate: party.settlementDate,
          targetResolutionQuarter: record.tracker.targetResolutionQuarter ?? null,
          disbursementId: party.id,
        });
      }
      continue;
    }

    if (isCaseFullyDisbursed(record.tracker.result)) continue;
    const settlementDate = record.tracker.result.settlementDate;
    if (!settlementDate) continue;
    rows.push({
      caseId: record.shared.id,
      caseNumber: record.shared.caseNumber,
      clientName: record.shared.clientName,
      attorneyName,
      expectedAttorneyFees: expectedAttorneyFees(record),
      settlementDate,
      targetResolutionQuarter: record.tracker.targetResolutionQuarter ?? null,
      disbursementId: null,
    });
  }
  return withDaysOutstanding(rows, asOfYmd);
}

/** Caller classes that are not signed matters, matching Intake Manager exclusions. */
const NON_MATTER_CALLER_CLASSES = new Set([
  "spam",
  "vendor",
  "employment",
  "existing_client",
  "insurance",
  "other_law_office",
  "wrong_number",
  "return_call",
  "data_error",
]);

function intakeSignedDay(dateSigned: string | null, signedAt: string | null): string | null {
  const dated = dateSigned?.trim().slice(0, 10) ?? "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(dated)) return dated;
  if (!signedAt) return null;
  const parsed = new Date(signedAt);
  if (Number.isNaN(parsed.getTime())) return null;
  return chicagoTodayYmd(parsed);
}

export type IntakeSignedLead = {
  id: string;
  name: string;
  phone: string;
  caseId: string | null;
  caseNumber: string | null;
  signedOn: string;
};

export type SignedCaseMatchTarget = {
  id: string;
  caseNumber: string;
  clientName: string;
  phones: string[];
  dateSigned: string;
  createdAt: string;
};

export type PendingSignedCase = {
  id: string;
  name: string;
  signedOn: string;
};

function phoneTail(value: string | null | undefined): string {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : "";
}

function normalizePersonName(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function ymd(value: string | null | undefined): string {
  return (value ?? "").trim().slice(0, 10);
}

function daysBetween(a: string, b: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) return null;
  const ms = Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`);
  if (Number.isNaN(ms)) return null;
  return Math.round(ms / 86_400_000);
}

function caseIsNearSigning(target: SignedCaseMatchTarget, signedOn: string): boolean {
  const signedGap = daysBetween(ymd(target.dateSigned), signedOn);
  if (signedGap != null && Math.abs(signedGap) <= 21) return true;
  const createdGap = daysBetween(ymd(target.createdAt), signedOn);
  return createdGap != null && createdGap >= -3 && createdGap <= 21;
}

const NAME_STOP_WORDS = new Set(["and", "individually", "the", "of"]);

function nameTokens(value: string): string[] {
  return normalizePersonName(value)
    .split(" ")
    .filter((token) => token.length > 1 && !NAME_STOP_WORDS.has(token));
}

function tokensAppearInOrder(needles: string[], haystack: string[]): boolean {
  let index = 0;
  for (const token of haystack) {
    if (token === needles[index]) index += 1;
    if (index === needles.length) return true;
  }
  return false;
}

function namesMatch(leadName: string, caseName: string): boolean {
  const lead = normalizePersonName(leadName);
  const matter = normalizePersonName(caseName);
  if (!lead || !matter) return false;
  if (lead === matter) return true;
  if (matter.length >= 8 && lead.includes(matter)) return true;
  if (lead.length >= 8 && matter.includes(lead)) return true;
  const leadTokens = nameTokens(leadName);
  const matterTokens = nameTokens(caseName);
  if (matterTokens.length >= 2 && tokensAppearInOrder(matterTokens, leadTokens)) return true;
  if (leadTokens.length >= 2 && tokensAppearInOrder(leadTokens, matterTokens)) return true;
  return false;
}

function phonesOnCase(record: CaseRecord): string[] {
  const phones = new Set<string>();
  const add = (raw: string | null | undefined) => {
    const digits = (raw ?? "").replace(/\D/g, "");
    if (digits.length >= 10) phones.add(digits.slice(-10));
  };
  add(record.tracker.clientPhone);
  for (const contact of record.tracker.quoContacts ?? []) add(contact.phone);
  return [...phones];
}

export function signedCaseTargets(records: CaseRecord[]): SignedCaseMatchTarget[] {
  return records.map((record) => ({
    id: record.shared.id,
    caseNumber: record.shared.caseNumber,
    clientName: record.shared.clientName,
    phones: phonesOnCase(record),
    dateSigned: record.shared.dateSigned,
    createdAt: record.shared.createdAt,
  }));
}

function leadMatchesCase(lead: IntakeSignedLead, target: SignedCaseMatchTarget): boolean {
  if (lead.caseId && lead.caseId === target.id) return true;
  const leadCase = (lead.caseNumber ?? "").trim();
  if (leadCase && leadCase === target.caseNumber.trim()) return true;
  if (!caseIsNearSigning(target, lead.signedOn)) return false;
  const leadPhone = phoneTail(lead.phone);
  if (leadPhone && target.phones.some((phone) => phoneTail(phone) === leadPhone)) return true;
  return namesMatch(lead.name, target.clientName);
}

/** Signed intake leads that do not yet have a created case. */
export function pendingSignedCases(
  leads: IntakeSignedLead[],
  targets: SignedCaseMatchTarget[],
): PendingSignedCase[] {
  return leads
    .filter((lead) => {
      if ((lead.caseNumber ?? "").trim() || lead.caseId) {
        const linked = targets.some(
          (target) =>
            (lead.caseId && lead.caseId === target.id) ||
            ((lead.caseNumber ?? "").trim() !== "" &&
              (lead.caseNumber ?? "").trim() === target.caseNumber.trim()),
        );
        if (linked || (lead.caseNumber ?? "").trim()) return false;
      }
      return !targets.some((target) => leadMatchesCase(lead, target));
    })
    .map((lead) => ({ id: lead.id, name: lead.name, signedOn: lead.signedOn }));
}

function intakeSigningMatchForCase(
  target: SignedCaseMatchTarget,
  leads: IntakeSignedLead[],
): { day: string; name: string } | null {
  let best: { day: string; gap: number; name: string } | null = null;
  for (const lead of leads) {
    if (!leadMatchesCase(lead, target) && !(lead.caseId === target.id)) continue;
    const gap = daysBetween(target.dateSigned.slice(0, 10), lead.signedOn);
    const distance = gap == null ? 99 : Math.abs(gap);
    if (distance > 21) continue;
    if (!best || distance < best.gap || (distance === best.gap && lead.signedOn < best.day)) {
      best = { day: lead.signedOn, gap: distance, name: lead.name };
    }
  }
  return best ? { day: best.day, name: best.name } : null;
}

export type SignedMonthExportRow = {
  kind: "Case" | "Signed, no case yet";
  caseNumber: string;
  name: string;
  signedOn: string;
  caseDate: string;
  stage: string;
  intakeName: string;
};

/**
 * Cases and unmatched signed leads that make up the overview month-to-date count.
 * Intake signing date is used when a signed lead matches the case.
 */
export function listSignedCasesCountedInMonth(
  records: CaseRecord[],
  leads: IntakeSignedLead[],
  year: number,
  month1to12: number,
  throughYmd: string,
): SignedMonthExportRow[] {
  const start = `${year}-${String(month1to12).padStart(2, "0")}-01`;
  const targets = signedCaseTargets(records);
  const byId = new Map(targets.map((target) => [target.id, target]));
  const rows: SignedMonthExportRow[] = [];
  for (const record of records) {
    if (!countsTowardSignedCaseMetrics(record)) continue;
    if (!record.shared.dateSignedFromSignature) continue;
    const target = byId.get(record.shared.id);
    const matched = target ? intakeSigningMatchForCase(target, leads) : null;
    const signedOn = matched?.day ?? record.shared.dateSigned.slice(0, 10);
    if (signedOn < start || signedOn > throughYmd) continue;
    const [signedYear, signedMonth] = signedOn.split("-").map(Number);
    if (signedYear !== year || signedMonth !== month1to12) continue;
    rows.push({
      kind: "Case",
      caseNumber: record.shared.caseNumber,
      name: record.shared.clientName,
      signedOn,
      caseDate: record.shared.dateSigned.slice(0, 10),
      stage: record.tracker.caseStage,
      intakeName: matched?.name ?? "",
    });
  }
  for (const pending of pendingSignedCases(intakeSignedInMonth(leads, year, month1to12, throughYmd), targets)) {
    rows.push({
      kind: "Signed, no case yet",
      caseNumber: "",
      name: pending.name,
      signedOn: pending.signedOn,
      caseDate: "",
      stage: "",
      intakeName: pending.name,
    });
  }
  return rows.sort(
    (a, b) =>
      a.signedOn.localeCompare(b.signedOn) ||
      a.caseNumber.localeCompare(b.caseNumber, undefined, { numeric: true }) ||
      a.name.localeCompare(b.name),
  );
}

/**
 * Signed cases that already exist as cases, counted by signing date.
 * Intake signing date is used when a signed lead matches the case.
 */
export function countSignedCasesBySigningDate(
  records: CaseRecord[],
  leads: IntakeSignedLead[],
  year: number,
  month1to12: number,
  throughYmd: string,
): number {
  return listSignedCasesCountedInMonth(records, leads, year, month1to12, throughYmd).filter(
    (row) => row.kind === "Case",
  ).length;
}

export function buildSignedMonthCsv(rows: SignedMonthExportRow[]): string {
  const header = [
    "Kind",
    "Case number",
    "Client",
    "Counted date",
    "Case date",
    "Stage",
    "Intake name",
  ];
  const lines = [
    header.map((cell) => escapeCsvCell(cell)).join(","),
    ...rows.map((row) =>
      [row.kind, row.caseNumber, row.name, row.signedOn, row.caseDate, row.stage, row.intakeName]
        .map((cell) => escapeCsvCell(cell))
        .join(","),
    ),
  ];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

/** Signed Intake Manager leads. Case number is not required. */
export async function listIntakeSignedLeads(): Promise<IntakeSignedLead[]> {
  const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
  const { createSupabaseServerClient } = await import("@/lib/supabase/server");
  const client = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
  const rows: Array<{
    id: string;
    lead_name: string | null;
    phone: string | null;
    phone_e164: string | null;
    date_signed: string | null;
    signed_at: string | null;
    case_id: string | null;
    case_number: string | null;
    test: boolean | null;
    caller_class: string | null;
  }> = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await client
      .from("leads")
      .select(
        "id, lead_name, phone, phone_e164, date_signed, signed_at, case_id, case_number, test, caller_class",
      )
      .eq("signed_case", true)
      .order("id")
      .range(from, from + pageSize - 1);
    if (error) throw error;
    const page = data ?? [];
    rows.push(...page);
    if (page.length < pageSize) break;
  }

  const leads: IntakeSignedLead[] = [];
  for (const row of rows) {
    if (row.test) continue;
    if (NON_MATTER_CALLER_CLASSES.has((row.caller_class ?? "").trim().toLowerCase())) continue;
    const signedOn = intakeSignedDay(row.date_signed, row.signed_at);
    if (!signedOn) continue;
    leads.push({
      id: row.id,
      name: (row.lead_name ?? "").trim() || "Unnamed",
      phone: row.phone_e164 || row.phone || "",
      caseId: row.case_id,
      caseNumber: row.case_number,
      signedOn,
    });
  }
  return leads;
}

export function intakeSignedInMonth(
  leads: IntakeSignedLead[],
  year: number,
  month1to12: number,
  throughYmd: string,
): IntakeSignedLead[] {
  const start = `${year}-${String(month1to12).padStart(2, "0")}-01`;
  return leads.filter((lead) => lead.signedOn >= start && lead.signedOn <= throughYmd);
}

export function buildSignedPacingFromCount(signedMtd: number, monthlyGoal: number) {
  const parts = chicagoDateParts();
  return buildSignedPacingForMonth({
    signedMtd,
    monthlyGoal,
    year: parts.year,
    month1to12: parts.month,
    todayYmd: chicagoTodayYmd(),
  });
}

/** Current month paces to today. A finished month uses the actual total. A future month has no pace yet. */
export function buildSignedPacingForMonth(input: {
  signedMtd: number;
  monthlyGoal: number;
  year: number;
  month1to12: number;
  todayYmd: string;
}) {
  const dim = daysInMonth(input.year, input.month1to12);
  const start = `${input.year}-${String(input.month1to12).padStart(2, "0")}-01`;
  const end = `${input.year}-${String(input.month1to12).padStart(2, "0")}-${String(dim).padStart(2, "0")}`;
  if (input.todayYmd > end) {
    const projectedMonthEnd = input.signedMtd;
    return {
      signedMtd: input.signedMtd,
      daysElapsed: dim,
      daysInMonth: dim,
      monthlyGoal: input.monthlyGoal,
      projectedMonthEnd,
      projectedAttainment: input.monthlyGoal > 0 ? projectedMonthEnd / input.monthlyGoal : null,
      variance: projectedMonthEnd - input.monthlyGoal,
    };
  }
  if (input.todayYmd < start) {
    return {
      signedMtd: 0,
      daysElapsed: 0,
      daysInMonth: dim,
      monthlyGoal: input.monthlyGoal,
      projectedMonthEnd: null,
      projectedAttainment: null,
      variance: null,
    };
  }
  return computeSignedCasePacing({
    signedMtd: input.signedMtd,
    year: input.year,
    month1to12: input.month1to12,
    dayOfMonth: Number(input.todayYmd.slice(8, 10)),
    monthlyGoal: input.monthlyGoal,
  });
}

export function countSignedInMonth(records: CaseRecord[], year: number, month1to12: number) {
  let count = 0;
  for (const record of records) {
    if (!countsTowardSignedCaseMetrics(record)) continue;
    const signed = record.shared.dateSigned;
    if (!signed) continue;
    const [y, m] = signed.split("-").map(Number);
    if (y === year && m === month1to12) count += 1;
  }
  return count;
}

export function buildSignedPacingForToday(records: CaseRecord[], monthlyGoal: number) {
  const parts = chicagoDateParts();
  const signedMtd = countSignedInMonth(records, parts.year, parts.month);
  return computeSignedCasePacing({
    signedMtd,
    year: parts.year,
    month1to12: parts.month,
    dayOfMonth: parts.day,
    monthlyGoal,
  });
}

function calendarQuarterBounds(date = new Date()) {
  const parts = chicagoDateParts(date);
  const q = Math.floor((parts.month - 1) / 3) + 1;
  return quarterBoundsFor(parts.year, q);
}

export function quarterBoundsFor(year: number, quarter1to4: number) {
  const quarter = Math.max(1, Math.min(4, quarter1to4));
  const startMonth = (quarter - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  const endDay = new Date(Date.UTC(year, endMonth, 0)).getUTCDate();
  return {
    quarter,
    year,
    startYmd: `${year}-${String(startMonth).padStart(2, "0")}-01`,
    endYmd: `${year}-${String(endMonth).padStart(2, "0")}-${String(endDay).padStart(2, "0")}`,
  };
}

/** Noon UTC stays on the same Chicago calendar day for a YYYY-MM-DD. */
function chicagoNoon(ymd: string) {
  return new Date(`${ymd}T18:00:00.000Z`);
}

function feesDisbursedInCalendarQuarter(records: CaseRecord[], startYmd: string, endYmd: string) {
  let total = 0;
  for (const record of records) {
    for (const d of record.tracker.disbursements) {
      if (!d.disburseDate) continue;
      if (d.disburseDate < startYmd || d.disburseDate > endYmd) continue;
      total += d.attorneyFees ?? 0;
    }
    if (record.tracker.disbursements.length === 0 && record.tracker.result.checkDisbursedAt) {
      const disburse = record.tracker.result.disburseDate;
      if (disburse && disburse >= startYmd && disburse <= endYmd) {
        total += record.tracker.result.attorneyFees ?? 0;
      }
    }
  }
  return total;
}

export function buildJonFeeProjection(input: {
  records: CaseRecord[];
  usersById: Map<string, string>;
  lagDays: number;
  /** Firm Performance quarterly attorney-fees goal (from Settings). */
  quarterlyGoal: number;
  year?: number;
  quarter?: number;
  todayYmd?: string;
}) {
  const today = input.todayYmd ?? chicagoTodayYmd();
  const bounds =
    input.year && input.quarter ? quarterBoundsFor(input.year, input.quarter) : calendarQuarterBounds();
  const closed = today > bounds.endYmd;
  const asOf = today >= bounds.startYmd && today <= bounds.endYmd ? new Date() : chicagoNoon(bounds.startYmd);
  const settled = collectSettledUndisbursed(input.records, input.usersById, today);
  const expectedThisQuarter = collectExpectedDisbursementThisQuarter(input.records, input.usersById, asOf);
  const feesDisbursed = feesDisbursedInCalendarQuarter(input.records, bounds.startYmd, bounds.endYmd);
  const unsettledExpectedFees = closed
    ? 0
    : expectedThisQuarter.reduce((sum, row) => sum + row.expectedAttorneyFees, 0);

  const currentQuarter = currentExpectedDisbursementQuarterLabel(asOf);
  const projection = computeJonQuarterlyFeeProjection({
    feesDisbursedInQuarter: feesDisbursed,
    settledUndisbursed: closed ? [] : settled,
    unsettledExpectedFees,
    quarterlyGoal: input.quarterlyGoal,
    quarterEndYmd: bounds.endYmd,
    lagDays: input.lagDays,
    currentQuarterLabel: currentQuarter,
  });

  return {
    bounds,
    closed,
    projection,
    settledUndisbursed: sortOutstandingByAge(settled),
    oldest: sortOutstandingByAge(settled),
    expectedThisQuarter,
  };
}
