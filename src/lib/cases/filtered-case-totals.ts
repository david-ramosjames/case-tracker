import { getCaseAttorneyScore } from "@/lib/attorney-score";
import { getProjectedFeeValue } from "@/lib/calculations";
import { deriveCaseStatusFromTracker } from "@/lib/case-status";
import { escapeCsvCell } from "@/lib/csv/case-export";
import { type CaseRecord } from "@/lib/types";

export type FilteredCaseTotals = {
  caseCount: number;
  minimumValue: number;
  minimumValueCount: number;
  expectedFees: number;
  expectedFeesCount: number;
  policyLimits: number;
  policyLimitsCount: number;
};

export function sumFilteredCaseValues(records: CaseRecord[]): FilteredCaseTotals {
  let minimumValue = 0;
  let minimumValueCount = 0;
  let expectedFees = 0;
  let expectedFeesCount = 0;
  let policyLimits = 0;
  let policyLimitsCount = 0;
  for (const record of records) {
    if (record.tracker.minimumValue != null) {
      minimumValue += record.tracker.minimumValue;
      minimumValueCount += 1;
    }
    const fees = getProjectedFeeValue(record);
    if (fees != null) {
      expectedFees += fees;
      expectedFeesCount += 1;
    }
    if (record.tracker.policyLimits != null) {
      policyLimits += record.tracker.policyLimits;
      policyLimitsCount += 1;
    }
  }
  return {
    caseCount: records.length,
    minimumValue,
    minimumValueCount,
    expectedFees,
    expectedFeesCount,
    policyLimits,
    policyLimitsCount,
  };
}

export function buildFilteredCaseTableCsv(records: CaseRecord[]): string {
  const header = [
    "Score",
    "Case #",
    "Client",
    "Attorney",
    "Paralegal",
    "LA",
    "Date signed",
    "DOL",
    "Status",
    "Stage",
    "Type",
    "Liability",
    "Exp. disburse Q",
    "Case size",
    "Minimum value",
    "Referral fee",
    "Expected fees",
    "Policy coverage",
    "Policy limits",
  ];
  const lines = [
    header.map((cell) => escapeCsvCell(cell)).join(","),
    ...records.map((record) =>
      [
        getCaseAttorneyScore(record).percent,
        record.shared.caseNumber,
        record.shared.clientName,
        record.attorney.name,
        record.paralegal.name,
        record.legalAssistant?.name ?? "",
        record.shared.dateSigned,
        record.shared.dateOfIncident ?? "",
        deriveCaseStatusFromTracker(record.tracker.caseStage, record.tracker.result),
        record.tracker.caseStage,
        record.shared.caseType,
        record.tracker.liability ?? "",
        record.tracker.targetResolutionQuarter ?? "",
        record.tracker.caseSize ?? "",
        record.tracker.minimumValue ?? "",
        record.tracker.referralFee ?? "",
        getProjectedFeeValue(record) ?? "",
        record.tracker.policyCoverage ?? "",
        record.tracker.policyLimits ?? "",
      ]
        .map((cell) => escapeCsvCell(cell))
        .join(","),
    ),
  ];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
