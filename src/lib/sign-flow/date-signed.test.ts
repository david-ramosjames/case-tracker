import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countsTowardSignedCaseMetrics } from "@/lib/case-status";
import {
  buildSignFlowDatesByCaseNumber,
  buildSignFlowDatesByPhoneUnlinked,
  resolveEffectiveDateSigned,
} from "@/lib/sign-flow/date-signed";
import { type CaseRecord } from "@/lib/types";

describe("resolveEffectiveDateSigned", () => {
  it("prefers Sign Flow signature over override and created_at", () => {
    assert.equal(
      resolveEffectiveDateSigned({
        signFlowDate: "2026-11-15",
        override: "2026-12-01",
        createdAt: "2026-12-02T18:00:00.000Z",
      }),
      "2026-11-15",
    );
  });

  it("falls back to override then DocketFlow created_at", () => {
    assert.equal(
      resolveEffectiveDateSigned({
        signFlowDate: null,
        override: "2026-11-20",
        createdAt: "2026-12-01T12:00:00.000Z",
      }),
      "2026-11-20",
    );
    assert.equal(
      resolveEffectiveDateSigned({
        signFlowDate: null,
        override: null,
        createdAt: "2026-12-01T12:00:00.000Z",
      }),
      "2026-12-01",
    );
  });
});

describe("Sign Flow lead matching", () => {
  it("takes earliest signature per case number across multiple contracts", () => {
    const byCase = buildSignFlowDatesByCaseNumber([
      { phone_e164: "+15551110001", date_signed: "2026-11-20", signed_at: null, case_number: "1805" },
      { phone_e164: "+15551110001", date_signed: "2026-11-14", signed_at: null, case_number: "1805" },
      { phone_e164: "+15551110002", date_signed: "2026-11-30", signed_at: null, case_number: "1824" },
    ]);
    assert.equal(byCase.get("1805"), "2026-11-14");
    assert.equal(byCase.get("1824"), "2026-11-30");
  });

  it("phone map ignores leads that already have a case number (avoid stamping old cases)", () => {
    const byPhone = buildSignFlowDatesByPhoneUnlinked([
      {
        phone_e164: "+16026376012",
        date_signed: "2026-11-14",
        signed_at: null,
        case_number: "1805",
      },
      {
        phone_e164: "+19998887777",
        date_signed: "2026-11-05",
        signed_at: null,
        case_number: null,
      },
    ]);
    assert.equal(byPhone.has("+16026376012"), false);
    assert.equal(byPhone.get("+19998887777"), "2026-11-05");
  });
});

describe("countsTowardSignedCaseMetrics", () => {
  function stub(input: {
    stage: CaseRecord["tracker"]["caseStage"];
    dateSigned: string | null;
    attorneyName?: string;
    caseNumber?: string;
    fromSignature?: boolean;
  }): CaseRecord {
    return {
      shared: {
        id: "1",
        caseNumber: input.caseNumber ?? "1800",
        clientName: "Test",
        attorneyId: "a",
        paralegalId: "p",
        legalAssistantId: null,
        status: input.stage === "Referred" ? "Closed" : "Active",
        caseType: "Auto",
        dateSigned: input.dateSigned ?? "",
        dateSignedFromSignature: input.fromSignature ?? false,
        dateOfIncident: null,
        preferredLanguage: "en",
        secondaryLanguage: null,
        usesEve: false,
        createdAt: "2026-11-01T00:00:00.000Z",
        updatedAt: "2026-11-01T00:00:00.000Z",
      },
      attorney: { name: input.attorneyName ?? "Kody Garza" },
      tracker: { caseStage: input.stage } as CaseRecord["tracker"],
    } as CaseRecord;
  }

  it("counts retained cases with a date signed (including DocketFlow fallback)", () => {
    assert.equal(countsTowardSignedCaseMetrics(stub({ stage: "Txt", dateSigned: "2026-11-06" })), true);
  });

  it("counts a directly signed case after it is referred out", () => {
    assert.equal(
      countsTowardSignedCaseMetrics(
        stub({ stage: "Referred", dateSigned: "2026-12-07", caseNumber: "1837", fromSignature: true }),
      ),
      true,
    );
  });

  it("counts a signed case whose attorney was later set to Referred", () => {
    assert.equal(
      countsTowardSignedCaseMetrics(
        stub({
          stage: "Txt",
          dateSigned: "2026-08-24",
          caseNumber: "1665",
          attorneyName: "Referred",
          fromSignature: true,
        }),
      ),
      true,
    );
  });

  it("excludes a referral placeholder that was never signed directly", () => {
    assert.equal(
      countsTowardSignedCaseMetrics(
        stub({ stage: "Txt", dateSigned: "2026-11-06", attorneyName: "Referred", caseNumber: "110626" }),
      ),
      false,
    );
  });

  it("excludes a matter with no case number", () => {
    assert.equal(
      countsTowardSignedCaseMetrics(stub({ stage: "Onboarding", dateSigned: "2026-12-07", caseNumber: "" })),
      false,
    );
  });
});
