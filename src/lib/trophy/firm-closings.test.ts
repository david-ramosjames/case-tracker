import assert from "node:assert/strict";
import { it } from "node:test";
import { rowToDeliverable } from "@/lib/performance/deliverables";
import { computeFirmWeekActuals } from "@/lib/performance/team-rollup";
import type { CaseRecord } from "@/lib/types";
import { COMPLETION_FIELDS } from "./score-data";

it("matches Done tasks to firm closings by case while preserving weighted and task-only credit", () => {
  const weekStart = "2026-12-14";
  const fields = new Set(COMPLETION_FIELDS.split(","));
  const task = (case_id: string, deliverable_type: string) => {
    const row = { id: case_id + deliverable_type, case_id, deliverable_type, workflow_status: "done",
      client_name_snapshot: "Example", completed_at: weekStart + "T18:00:00Z" };
    return rowToDeliverable(Object.fromEntries(Object.entries(row).filter(([key]) => fields.has(key))));
  };
  // Five settlements and nine disbursements, one of which earns half credit.
  const records = Array.from({ length: 9 }, (_, i) => ({
    shared: { id: String(i), clientName: "Example" }, attorney: { name: "Attorney" },
    tracker: { caseStage: "Settled", result: {}, disbursements: [{
      disburseDate: weekStart, settlementDate: i < 5 ? weekStart : null, weight: i === 8 ? 0.5 : 1,
    }] },
  } as CaseRecord));
  const deliverables = records.flatMap(({ shared }, i) => [
    task(shared.id, "disbursement"), ...(i < 5 ? [task(shared.id, "settlement")] : []),
  ]);
  const actuals = computeFirmWeekActuals({ weekStart, records, deliverables });
  assert.equal(actuals.settlement, 5);
  assert.equal(actuals.disbursement, 8.5);

  deliverables.push(task("extra", "settlement"), task("extra", "disbursement"));
  const withExtra = computeFirmWeekActuals({ weekStart, records, deliverables });
  assert.equal(withExtra.settlement, 6);
  assert.equal(withExtra.disbursement, 9.5);
});
