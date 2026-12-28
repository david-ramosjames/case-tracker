import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSignedMonthCsv,
  collectExpectedDisbursementThisQuarter,
  collectSettledUndisbursed,
  listSignedCasesCountedInMonth,
  pendingSignedCases,
} from "./overview-data";
import { type CaseDisbursement, type CaseRecord } from "@/lib/types";

function party(partial: Partial<CaseDisbursement> & Pick<CaseDisbursement, "id" | "partyLabel">): CaseDisbursement {
  return {
    disburseDate: null,
    settlementDate: null,
    settlementAmount: null,
    attorneyFees: null,
    weight: 1,
    pendingRemaining: true,
    sheetRowKey: null,
    disburseDateLocked: false,
    settlementDateLocked: false,
    syncedAt: null,
    ...partial,
  };
}

function record(partial: {
  id?: string;
  caseNumber?: string;
  clientName?: string;
  attorneyId?: string;
  caseStage?: CaseRecord["tracker"]["caseStage"];
  settlementDate?: string | null;
  attorneyFees?: number | null;
  disbursedStatus?: CaseRecord["tracker"]["result"]["disbursedStatus"];
  disburseDate?: string | null;
  targetResolutionQuarter?: string | null;
  isActive?: boolean;
  estimatedFeeValue?: number | null;
  minimumValue?: number | null;
  disbursements?: CaseDisbursement[];
}): CaseRecord {
  return {
    shared: {
      id: partial.id ?? "case-1",
      caseNumber: partial.caseNumber ?? "1345",
      clientName: partial.clientName ?? "Krystal Garcia",
      attorneyId: partial.attorneyId ?? "atty-1",
    },
    tracker: {
      caseStage: partial.caseStage ?? "Settled",
      isActive: partial.isActive ?? true,
      targetResolutionQuarter: partial.targetResolutionQuarter ?? null,
      estimatedFeeValue: partial.estimatedFeeValue ?? null,
      minimumValue: partial.minimumValue ?? null,
      result: {
        settlementDate: partial.settlementDate ?? "2026-03-27",
        attorneyFees: partial.attorneyFees ?? 10_000,
        disbursedStatus: partial.disbursedStatus ?? "No",
        disburseDate: partial.disburseDate ?? null,
      },
      disbursements: partial.disbursements ?? [],
      actualFeeValue: null,
    },
  } as CaseRecord;
}

describe("collectSettledUndisbursed", () => {
  it("ages only parties with their own settlement date (skips unsettled co-party)", () => {
    const rows = collectSettledUndisbursed(
      [
        record({
          disbursements: [
            party({
              id: "krystal",
              partyLabel: "Krystal Garcia",
              settlementDate: "2026-03-27",
              attorneyFees: 10_000,
              pendingRemaining: true,
            }),
            party({
              id: "eric",
              partyLabel: "Eric Cano",
              settlementDate: null,
              pendingRemaining: true,
            }),
          ],
        }),
      ],
      new Map([["atty-1", "Jesus Zuniga"]]),
      "2026-11-15",
    );

    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.clientName, "Krystal Garcia");
    assert.equal(rows[0]?.settlementDate, "2026-03-27");
    assert.equal(rows[0]?.daysOutstanding, 233);
    assert.equal(rows[0]?.expectedAttorneyFees, 10_000);
  });

  it("excludes the case when only an unsettled co-party remains pending", () => {
    const rows = collectSettledUndisbursed(
      [
        record({
          settlementDate: "2026-03-27",
          disbursements: [
            party({
              id: "krystal",
              partyLabel: "Krystal Garcia",
              settlementDate: "2026-03-27",
              disburseDate: "2026-05-01",
              pendingRemaining: false,
              attorneyFees: 10_000,
            }),
            party({
              id: "eric",
              partyLabel: "Eric Cano",
              settlementDate: null,
              pendingRemaining: true,
            }),
          ],
        }),
      ],
      new Map([["atty-1", "Jesus Zuniga"]]),
      "2026-11-15",
    );

    assert.equal(rows.length, 0);
  });

  it("falls back to case-level when there are no party rows", () => {
    const rows = collectSettledUndisbursed(
      [
        record({
          disbursements: [],
          settlementDate: "2026-01-01",
          attorneyFees: 5_000,
          targetResolutionQuarter: "Q1-26",
        }),
      ],
      new Map([["atty-1", "Jesus Zuniga"]]),
      "2026-01-31",
    );
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.daysOutstanding, 30);
    assert.equal(rows[0]?.clientName, "Krystal Garcia");
    assert.equal(rows[0]?.targetResolutionQuarter, "Q1-26");
  });

  it("excludes parties when case is not Settled (column G not Y), e.g. 782", () => {
    const rows = collectSettledUndisbursed(
      [
        record({
          caseNumber: "782",
          clientName: "Nathaniel Vasquez",
          caseStage: "Onboarding",
          settlementDate: "2024-04-29",
          disbursements: [
            party({
              id: "bi",
              partyLabel: "Nathaniel Vasquez - BI",
              settlementDate: "2024-04-10",
              pendingRemaining: false,
              attorneyFees: 0,
            }),
            party({
              id: "uim",
              partyLabel: "Nathaniel Vasquez - UIM",
              settlementDate: "2024-04-29",
              pendingRemaining: false,
              attorneyFees: 0,
            }),
          ],
        }),
      ],
      new Map([["atty-1", "Jesus Zuniga"]]),
      "2026-11-15",
    );

    assert.equal(rows.length, 0);
  });
});

describe("collectExpectedDisbursementThisQuarter", () => {
  it("includes active cases planned for the current quarter and excludes others", () => {
    const asOf = new Date("2026-11-15T18:00:00Z");
    const rows = collectExpectedDisbursementThisQuarter(
      [
        record({
          id: "in-q",
          caseNumber: "100",
          caseStage: "Lit",
          targetResolutionQuarter: "Q4-26",
          estimatedFeeValue: 40_000,
          settlementDate: null,
          attorneyFees: null,
        }),
        record({
          id: "other-q",
          caseNumber: "101",
          caseStage: "Dmd",
          targetResolutionQuarter: "Q1-27",
          estimatedFeeValue: 20_000,
          settlementDate: null,
          attorneyFees: null,
        }),
        record({
          id: "inactive",
          caseNumber: "102",
          caseStage: "Settled",
          isActive: false,
          targetResolutionQuarter: "Q4-26",
          attorneyFees: 15_000,
        }),
        record({
          id: "disbursed",
          caseNumber: "103",
          caseStage: "Settled",
          targetResolutionQuarter: "Q4-26",
          attorneyFees: 12_000,
          disbursedStatus: "Yes",
          disburseDate: "2026-10-01",
        }),
        record({
          id: "disengaged",
          caseNumber: "104",
          caseStage: "Disengaged",
          targetResolutionQuarter: "Q4-26",
          estimatedFeeValue: 30_000,
          settlementDate: null,
          attorneyFees: null,
        }),
        record({
          id: "settled-outstanding",
          caseNumber: "105",
          caseStage: "Settled",
          targetResolutionQuarter: "Q4-26",
          attorneyFees: 25_000,
          settlementDate: "2026-09-22",
        }),
      ],
      new Map([["atty-1", "Jesus Zuniga"]]),
      asOf,
    );

    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.caseNumber, "100");
    assert.equal(rows[0]?.expectedAttorneyFees, 40_000);
    assert.equal(rows[0]?.targetResolutionQuarter, "Q4-26");
  });
});

describe("pendingSignedCases", () => {
  it("keeps a signed lead that has not been promoted to a case", () => {
    const pending = pendingSignedCases(
      [
        {
          id: "lead-open",
          name: "Dayan Boijseauneau",
          phone: "7373099610",
          caseId: null,
          caseNumber: null,
          signedOn: "2026-12-12",
        },
        {
          id: "lead-cased",
          name: "Adrian Castellon",
          phone: "8309682218",
          caseId: null,
          caseNumber: null,
          signedOn: "2026-12-01",
        },
      ],
      [
        {
          id: "case-1830",
          caseNumber: "1830",
          clientName: "Adrian Castellon",
          phones: ["8309682218"],
          dateSigned: "2026-12-02",
          createdAt: "2026-12-02",
        },
      ],
    );
    assert.deepEqual(
      pending.map((row) => row.name),
      ["Dayan Boijseauneau"],
    );
  });

  it("matches a shortened case name when the intake name has extra given names", () => {
    const pending = pendingSignedCases(
      [
        {
          id: "lead-1843",
          name: "Jesus Francisco Amaya Rodriguez individually and A/N/F Matthew Amaya Garcia",
          phone: "5122039444",
          caseId: null,
          caseNumber: null,
          signedOn: "2026-12-11",
        },
        {
          id: "lead-1847",
          name: "Adriana Xochitl Fernandez Marquez",
          phone: "5126969242",
          caseId: null,
          caseNumber: null,
          signedOn: "2026-12-13",
        },
      ],
      [
        {
          id: "case-1843",
          caseNumber: "1843",
          clientName: "Jesús Francisco Rodríguez",
          phones: ["5125765410"],
          dateSigned: "2026-12-11",
          createdAt: "2026-12-11",
        },
        {
          id: "case-1847",
          caseNumber: "1847",
          clientName: "Adriana Fernandez",
          phones: ["7372290131"],
          dateSigned: "2026-12-14",
          createdAt: "2026-12-14",
        },
        {
          id: "case-1842",
          caseNumber: "1842",
          clientName: "Daniel Rodriguez",
          phones: ["5122944019"],
          dateSigned: "2026-12-10",
          createdAt: "2026-12-10",
        },
      ],
    );
    assert.deepEqual(pending, []);
  });

  it("does not treat a shared surname as the same signed person", () => {
    const pending = pendingSignedCases(
      [
        {
          id: "lead-1843",
          name: "Jesus Francisco Amaya Rodriguez individually and A/N/F Matthew Amaya Garcia",
          phone: "5122039444",
          caseId: null,
          caseNumber: null,
          signedOn: "2026-12-11",
        },
      ],
      [
        {
          id: "case-1842",
          caseNumber: "1842",
          clientName: "Daniel Rodriguez",
          phones: ["5122944019"],
          dateSigned: "2026-12-10",
          createdAt: "2026-12-10",
        },
      ],
    );
    assert.equal(pending.length, 1);
  });
});

describe("listSignedCasesCountedInMonth", () => {
  function signedRecord(partial: {
    id: string;
    caseNumber: string;
    clientName: string;
    dateSigned: string;
    stage?: CaseRecord["tracker"]["caseStage"];
    attorneyName?: string;
    fromSignature?: boolean;
  }): CaseRecord {
    return {
      shared: {
        id: partial.id,
        caseNumber: partial.caseNumber,
        clientName: partial.clientName,
        dateSigned: partial.dateSigned,
        dateSignedFromSignature: partial.fromSignature ?? true,
        createdAt: `${partial.dateSigned}T00:00:00.000Z`,
      },
      attorney: { name: partial.attorneyName ?? "Kody Garza" },
      tracker: { caseStage: partial.stage ?? "Onboarding", clientPhone: null, quoContacts: [] },
    } as unknown as CaseRecord;
  }

  it("lists the same cases and unmatched leads that the overview counts", () => {
    const rows = listSignedCasesCountedInMonth(
      [
        signedRecord({
          id: "case-1830",
          caseNumber: "1830",
          clientName: "Adrian Castellon",
          dateSigned: "2026-12-02",
        }),
        signedRecord({
          id: "case-old",
          caseNumber: "1700",
          clientName: "Prior Month",
          dateSigned: "2026-11-20",
        }),
        signedRecord({
          id: "case-referred",
          caseNumber: "1837",
          clientName: "Maria Carmela Gonzalez Madragon",
          dateSigned: "2026-12-07",
          stage: "Referred",
        }),
      ],
      [
        {
          id: "lead-1830",
          name: "Adrian Castellon ANF Alexia Castellon",
          phone: "8309682218",
          caseId: null,
          caseNumber: null,
          signedOn: "2026-12-01",
        },
        {
          id: "lead-open",
          name: "Dayan Boijseauneau",
          phone: "7373099610",
          caseId: null,
          caseNumber: null,
          signedOn: "2026-12-12",
        },
      ],
      2026,
      12,
      "2026-12-20",
    );

    assert.deepEqual(
      rows.map((row) => [row.kind, row.caseNumber, row.name, row.signedOn]),
      [
        ["Case", "1830", "Adrian Castellon", "2026-12-01"],
        ["Case", "1837", "Maria Carmela Gonzalez Madragon", "2026-12-07"],
        ["Signed, no case yet", "", "Dayan Boijseauneau", "2026-12-12"],
      ],
    );
    assert.match(buildSignedMonthCsv(rows), /Adrian Castellon/);
  });
});
