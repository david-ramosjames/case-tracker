import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PerformanceDeliverable, PerformanceTarget } from "@/lib/performance/types";
import { countSignedInMonth } from "@/lib/performance/overview-data";
import { configuredGoal, eligibilityFor, scoreWeeks } from "./score-data";
import { decodeReview, encodeReview, reviewCount } from "./reviews";
import { pages } from "./paging";
import { signedCredits } from "./intake-facts";
import { trophyPeopleFromUsers } from "./staff";
import type { CaseRecord } from "@/lib/types";

const goal: PerformanceTarget = {
  id: "target", metricKey: "demand_sent", scope: "user", scopeUserId: "p", scopeRole: null,
  periodGrain: "week", targetValue: 4, effectiveFrom: "2026-01-05", effectiveTo: "2026-01-19", notes: null,
};

describe("Trophy Room sources", () => {
  it("excludes weeks outside Case Tracker employment dates and keeps partial weeks", () => {
    const eligible = eligibilityFor([{
      contactId: "p", employmentStartDate: "2026-01-08", employmentEndDate: "2026-01-14", updatedAt: "",
    }]);
    assert.equal(eligible("p", "2025-12-29"), false);
    assert.equal(eligible("p", "2026-01-05"), true);
    assert.equal(eligible("p", "2026-01-12"), true);
    assert.equal(eligible("p", "2026-01-19"), false);
    assert.equal(eligible("existing", "2026-01-19"), true);
  });

  it("reads past one database page without losing or duplicating older results", async () => {
    const rows = Array.from({ length: 1024 }, (_, i) => i);
    const result = await pages(async (from, to) => ({ data: rows.slice(from, to + 1), error: null }));
    assert.deepEqual(result, rows);
  });

  it("uses effective individual and role goals, without substituting workbook defaults", () => {
    const targets: PerformanceTarget[] = [
      { ...goal, effectiveFrom: "2026-01-19", effectiveTo: null, targetValue: 6 },
      goal,
      { ...goal, scope: "role", scopeRole: "paralegal", scopeUserId: null, targetValue: 3 },
    ];
    assert.equal(configuredGoal(targets, "p", "demand_sent", "2025-12-29"), undefined);
    assert.equal(configuredGoal(targets, "p", "demand_sent", "2026-01-12"), 4);
    assert.equal(configuredGoal(targets, "p", "demand_sent", "2026-01-19"), 6);
    assert.equal(configuredGoal(targets, "p2", "demand_sent", "2026-01-12"), 3);
    assert.equal(configuredGoal(targets, "p", "lawsuit_filed", "2026-01-12"), undefined);
  });

  it("uses completed work for live progress and never fabricates unreported past weeks", () => {
    const item = { deliverableType: "demand_sent", workflowStatus: "done", completedAt: "2026-01-13",
      assigneeUserId: "p", clientNameSnapshot: "Sample" } as PerformanceDeliverable;
    const cards = scoreWeeks({
      role: "paralegal", personId: "p", currentWeek: "2026-01-12", count: 3, seatedWeeks: new Set(),
      targets: [goal], deliverables: [item], historic: new Map([["2026-01-05", { demand_sent: 5 }]]),
    });
    assert.equal(cards[0].demand_sent, undefined);
    assert.equal(cards[1].demand_sent, 5);
    assert.equal(cards[1].overall, null);
    assert.equal(cards[2].demand_sent, 1);
    assert.equal(cards[2].targets?.demand_sent, 4);
    assert.equal(cards[2].targets?.lawsuit_filed, undefined);
  });

  it("requires an explicit staff role and unambiguous signer, and counts a case once per scope", () => {
    const staff = trophyPeopleFromUsers([
      { name: "Sam Smith", id: "one", role: "intake", email: "" },
      { name: "Sam Stone", id: "two", role: "legal_assistant", roles: ["intake"], email: "" },
      { name: "Former", id: "former", role: "intake", email: "", active: false },
    ]);
    assert.deepEqual(staff.map((p) => p.roles), [["intake"], ["legal_assistant", "intake"]]);
    const lead = { case_number: "3", intake_by: "Sam Smith" };
    const cases = [{ number: "3", signed: "2026-01-06" }];
    const result = signedCredits(staff, cases, [lead, lead]);
    assert.deepEqual(result.facts, [{ contactId: "one", signedCases: 1, weekStart: "2026-01-05" }]);
    assert.equal(signedCredits(staff, cases, [{ ...lead, intake_by: "Sam" }]).facts.length, 0);
    assert.equal(signedCredits(staff, cases, [lead, { ...lead, intake_by: "Sam Stone" }]).facts.length, 0);
    const file = { shared: { dateSigned: cases[0].signed, caseNumber: "3" }, tracker: { caseStage: "Lit" }, attorney: { name: "Sample" } } as CaseRecord;
    assert.equal(countSignedInMonth([file], 2026, 1), 1);
  });

  it("freezes confirmed review credit, counts a shared review once, and leaves old assignments unknown", () => {
    const snapshot = decodeReview(encodeReview({ platform: "Google", contactIds: ["a", "b", "b"], note: "Good work" }));
    const rows = [{ id: "one", ...snapshot }, { id: "one", ...snapshot }];
    assert.equal(reviewCount(rows), 1);
    assert.equal(reviewCount(rows, "a"), 1);
    assert.equal(reviewCount(rows, "b"), 1);
    assert.equal(reviewCount(rows, "new-assignee"), 0);
    assert.equal(snapshot.note, "Good work");
    assert.equal(reviewCount([{ id: "legacy", ...decodeReview("old note") }], "a"), undefined);
    assert.equal(reviewCount(undefined), undefined);
  });
});