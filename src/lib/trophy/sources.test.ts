import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PerformanceDeliverable, PerformanceTarget } from "@/lib/performance/types";
import { countSignedInMonth } from "@/lib/performance/overview-data";
import { rowToDeliverable } from "@/lib/performance/deliverables";
import { computeFirmWeekActuals } from "@/lib/performance/team-rollup";
import { COMPLETION_FIELDS, configuredGoal, eligibilityFor, scoreWeeks } from "./score-data";
import { decodeReview, encodeReview, reviewCount } from "./reviews";
import { pages } from "./paging";
import { signedCredits } from "./intake-facts";
import { disbursementAssistantId, trophyPeopleFromUsers, type StaffContact } from "./staff";
import type { CaseRecord } from "@/lib/types";

const goal: PerformanceTarget = {
  id: "target", metricKey: "demand_sent", scope: "user", scopeUserId: "p", scopeRole: null,
  periodGrain: "week", targetValue: 4, effectiveFrom: "2026-01-05", effectiveTo: "2026-01-19", notes: null,
};

describe("Trophy Room sources", () => {
  it("matches Ana’s closing duties by unique work email with either of her staff roles", () => {
    const assistant = { id: "a", name: "Gomez", role: "legal_assistant", email: " Ana@RamosJames.com " };
    const namesake = { ...assistant, id: "b", name: "Ana Gomez", email: "other@example.test" };
    const find = (users: StaffContact[], start = "2026-12-21") =>
      disbursementAssistantId(users, trophyPeopleFromUsers(users), start);
    assert.equal(find([namesake, assistant]), "a");
    assert.equal(find([namesake, { ...assistant, role: "paralegal" }]), "a");
    assert.equal(find([assistant], "2026-12-14"), undefined);
    assert.equal(find([assistant], "2027-01-04"), "a");
    assert.equal(find([namesake]), undefined);
    assert.equal(find([assistant, { ...assistant, id: "duplicate" }]), undefined);
    assert.equal(find([{ ...assistant, role: "intake" }]), undefined);
    assert.equal(find([{ ...assistant, active: false }]), undefined);
    assert.equal(find([{ ...assistant, roles: ["legal_assistant", "attorney"] }]), undefined);
  });

  it("counts a weighted sheet disbursement once even when its task is also done", () => {
    const record = { shared: { id: "covered", clientName: "Example" }, attorney: { name: "Attorney" }, tracker: { result: {},
      disbursements: [{ disburseDate: "2026-12-22", weight: 0.5 }] } } as CaseRecord;
    const selected = new Set(COMPLETION_FIELDS.split(","));
    const task = (case_id: string) => {
      const row = { id: case_id, case_id, deliverable_type: "disbursement", workflow_status: "done",
        completed_at: "2026-12-22T18:00:00Z", client_name_snapshot: "Example" };
      return rowToDeliverable(Object.fromEntries(Object.entries(row).filter(([key]) => selected.has(key))));
    };
    const results = computeFirmWeekActuals({ weekStart: "2026-12-21", records: [record],
      deliverables: [task("covered"), task("task-only")] });
    assert.equal(results.disbursement, 1.5);
  });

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

  it("uses only the saved Intake handler and counts a lead before it has a case number", () => {
    const directory = [
      { name: "Sam Smith", id: "one", role: "other", email: "", intakeAccess: true },
      { name: "Sam Stone", id: "two", role: "legal_assistant", roles: ["intake"], email: "" },
      { name: "Pat Lee", id: "three", role: "attorney", email: "" },
    ];
    const staff = trophyPeopleFromUsers(directory);
    assert.deepEqual(staff.find((p) => p.id === "two")?.roles, ["legal_assistant", "intake"]);
    const lead = { id: "l", intake_by: "Sam Smith", screen_by: "Sam Stone", date_signed: "2026-01-06" };
    const result = signedCredits(directory, [lead, lead]);
    assert.deepEqual(result.credits, [{ lead: "l", contact: "one", day: "2026-01-06", week: "2026-01-05" }]);
    assert.equal(signedCredits(directory, [{ ...lead, intake_by: "Sam" }]).unmatched, 1);
    assert.equal(signedCredits(directory, [{ ...lead, intake_by: "Pat Lee" }]).credits[0].contact, "three");
    assert.equal(signedCredits(directory, [{ ...lead, intake_by: null }]).credits.length, 0);
    const cases = [{ number: "3", signed: "2026-01-06" }];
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
