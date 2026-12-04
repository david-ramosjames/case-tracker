import { isCaseFullyDisbursed } from "@/lib/case-status";
import { countClientsInName } from "@/lib/performance/client-share";
import { type ClosingCaseRef, type PairClosingDetails } from "@/lib/performance/closings-types";
import { type PerformanceWeekPair } from "@/lib/performance/week-pair-types";
import { weekEndFromStart } from "@/lib/performance/weeks";
import { type CaseRecord } from "@/lib/types";

export type { ClosingCaseRef, PairClosingDetails } from "@/lib/performance/closings-types";

/** Synthetic Closings row for cases whose attorney is not on this week's seats. */
export const OTHER_CLOSING_PAIR_ID = "__closings_other__";

export type ClosingsOtherBucket = {
  settlement: number;
  disbursement: number;
  settlements: ClosingCaseRef[];
  disbursements: ClosingCaseRef[];
};

function emptyOther(): ClosingsOtherBucket {
  return { settlement: 0, disbursement: 0, settlements: [], disbursements: [] };
}

/**
 * Closings from Case Tracker financial dates.
 *
 * Prefer the week seat that matches current attorney + paralegal. When that exact
 * pair is not on the board, fall back to the attorney's non-vacant week seat.
 * If the attorney has no seat (inactive / off the board), credit an Other bucket
 * so firm activity still includes the closing.
 */
export function buildPairClosingsFromCases(input: {
  weekStart: string;
  weekPairs: PerformanceWeekPair[];
  records: CaseRecord[];
}): {
  byPairId: Record<string, { settlement: number; disbursement: number }>;
  details: PairClosingDetails[];
  other: ClosingsOtherBucket;
} {
  const weekEnd = weekEndFromStart(input.weekStart);
  const byPairId: Record<string, { settlement: number; disbursement: number }> = {};
  const detailsMap = new Map<string, PairClosingDetails>();
  const other = emptyOther();

  for (const pair of input.weekPairs) {
    byPairId[pair.id] = { settlement: 0, disbursement: 0 };
    detailsMap.set(pair.id, { pairId: pair.id, settlements: [], disbursements: [] });
  }

  function matchPair(
    attorneyId: string,
    paralegalId: string,
  ): { pair: PerformanceWeekPair; note: string } | null {
    const exact =
      input.weekPairs.find(
        (pair) =>
          !pair.isVacant &&
          pair.attorneyContactId === attorneyId &&
          pair.paralegalContactId === paralegalId,
      ) ?? null;
    if (exact) {
      return { pair: exact, note: "Attributed by current case assignment" };
    }

    const attorneySeats = input.weekPairs.filter(
      (pair) => !pair.isVacant && pair.attorneyContactId === attorneyId,
    );
    if (attorneySeats.length === 0) return null;

    const seat = attorneySeats[0]!;
    const seatParalegal = seat.paralegalLabel?.trim() || "week-seat paralegal";
    return {
      pair: seat,
      note: `Attributed to attorney week seat (${seatParalegal}; case paralegal differs)`,
    };
  }

  type Target = {
    addSettlement: (credit: number, row: ClosingCaseRef) => void;
    addDisbursement: (credit: number, row: ClosingCaseRef) => void;
    note: string;
  };

  function targetFor(record: CaseRecord): Target | null {
    const attorneyId = record.shared.attorneyId;
    if (!attorneyId) return null;
    const paralegalId = record.shared.paralegalId;
    const matched = paralegalId ? matchPair(attorneyId, paralegalId) : null;
    if (matched) {
      const bucket = byPairId[matched.pair.id];
      const details = detailsMap.get(matched.pair.id);
      if (!bucket || !details) return null;
      return {
        note: matched.note,
        addSettlement: (credit, row) => {
          bucket.settlement += credit;
          details.settlements.push(row);
        },
        addDisbursement: (credit, row) => {
          bucket.disbursement += credit;
          details.disbursements.push(row);
        },
      };
    }

    const attorneyLabel =
      record.attorney?.name?.trim() ||
      input.weekPairs.find((p) => p.attorneyContactId === attorneyId)?.attorneyLabel?.trim() ||
      "Inactive attorney";
    const note = `Other — ${attorneyLabel} not on this week's seats`;
    return {
      note,
      addSettlement: (credit, row) => {
        other.settlement += credit;
        other.settlements.push(row);
      },
      addDisbursement: (credit, row) => {
        other.disbursement += credit;
        other.disbursements.push(row);
      },
    };
  }

  for (const record of input.records) {
    const target = targetFor(record);
    if (!target) continue;

    const clientName = record.shared.clientName;
    const defaultCredit = countClientsInName(clientName);
    const { note } = target;

    const settlementDate =
      record.tracker.result.settlementDate ??
      record.tracker.disbursements.find((d) => d.settlementDate)?.settlementDate ??
      null;
    if (
      settlementDate &&
      settlementDate >= input.weekStart &&
      settlementDate <= weekEnd &&
      (record.tracker.caseStage === "Settled" || (record.tracker.result.attorneyFees ?? 0) > 0)
    ) {
      const partyRows = record.tracker.disbursements.filter(
        (d) => d.settlementDate === settlementDate && typeof d.weight === "number" && d.weight > 0,
      );
      if (partyRows.length > 0) {
        for (const party of partyRows) {
          const credit = party.weight;
          target.addSettlement(credit, {
            caseId: record.shared.id,
            caseNumber: record.shared.caseNumber,
            clientName: party.partyLabel?.trim() || clientName,
            date: settlementDate,
            credit,
            note,
          });
        }
      } else {
        target.addSettlement(defaultCredit, {
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          clientName,
          date: settlementDate,
          credit: defaultCredit,
          note,
        });
      }
    }

    let disburseHit = false;
    for (const d of record.tracker.disbursements) {
      if (!d.disburseDate) continue;
      if (d.disburseDate < input.weekStart || d.disburseDate > weekEnd) continue;
      const credit = typeof d.weight === "number" && d.weight > 0 ? d.weight : defaultCredit;
      target.addDisbursement(credit, {
        caseId: record.shared.id,
        caseNumber: record.shared.caseNumber,
        clientName: d.partyLabel || clientName,
        date: d.disburseDate,
        credit,
        note,
      });
      disburseHit = true;
    }
    if (
      !disburseHit &&
      record.tracker.disbursements.length === 0 &&
      isCaseFullyDisbursed(record.tracker.result) &&
      record.tracker.result.disburseDate
    ) {
      const day = record.tracker.result.disburseDate;
      if (day >= input.weekStart && day <= weekEnd) {
        target.addDisbursement(defaultCredit, {
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          clientName,
          date: day,
          credit: defaultCredit,
          note,
        });
      }
    }
  }

  return { byPairId, details: [...detailsMap.values()], other };
}
