import assert from "node:assert/strict";
import { it } from "node:test";
import { awardTiming, canReceiveSpotlight, CATALOG, definitionsFor } from "./catalog";
import { trophyClock } from "./clock";
import { compileProgress, type Frame } from "./snapshots";
import { publicationNotices } from "./slack";
import { trophyRecipient } from "./slack-recipient";
import { winKey } from "./showcase";
import type { Week } from "./wall";

const now = trophyClock(new Date("2026-12-30T11:00:00-06:00"));
const next = trophyClock(new Date("2027-01-04T09:00:00-06:00"));
const launch = "2026-12-21";
function frame(start: string, values: Week["values"], stage: Frame["stage"] = "final"): Frame {
  const week = { start, values, goals: { demand_sent: 2, lawsuit_filed: 1 } };
  return {
    start, stage, capturedAt: start, firm: week, months: [], quarters: [],
    staff: { a: { person: { id: "a", name: "A", roles: ["attorney", "paralegal", "intake"] }, week } },
    spotlight: { contactId: "a", name: "A" },
  };
}
const atGoal = { settlement: 5, disbursement: 5, reviews: 5, signed: 10, demand_sent: 2, lawsuit_filed: 1,
  discovery_responses: 2, lit_event_scheduled: 4, lit_completed_combined: 5 };
const past = ["2026-12-07", "2026-12-14", launch].map(start => frame(start, { ...atGoal, reviews: 0,
  settlement: 0, disbursement: 0, signed: 0, demand_sent: 3, lit_completed_combined: 0 }));
const live = frame(now.current, { ...atGoal, overall: 1.3, calls: 80, texts: 70, sentiment: 0, contact: 0, coverage: 0 }, "current");

it("excludes attorneys from Spotlight even when they also have Intake or paralegal access", () => {
  for (const role of ["paralegal", "legal_assistant", "intake"] as const) {
    assert.ok(canReceiveSpotlight([role]));
    assert.ok(definitionsFor([role]).some(d => d.metric === "spotlight"));
    assert.ok(!canReceiveSpotlight(["attorney", role]));
    assert.ok(!definitionsFor(["attorney", role]).some(d => d.metric === "spotlight"));
  }
  assert.ok(!canReceiveSpotlight(["paralegal"], true));
  const room = compileProgress([...past, live], now, launch);
  assert.equal(room.firm.winners[0].spotlight.status, "pending");
  assert.ok(!room.personal.get("a")!.personal.some(item => item.def.metric === "spotlight"));
  assert.ok(!room.credits.some(c => c.achievement.includes("spotlight")));
  assert.ok(!publicationNotices(room, now, true).some(n => n.win_key.includes("spotlight")));
});

it("changes only attorneys' monthly scheduling award and preserves the existing December claim and credit", () => {
  const key = "attorney-month-lit_event_scheduled";
  const calculate = (count: number) => {
    const room = compileProgress([...past, frame(now.current, { lit_event_scheduled: count - 12 }, "current")], now, launch);
    const items = room.personal.get("a")!.personal;
    return { item: items.find(s => s.def.id === key)!, items, paid: room.credits.filter(c => c.achievement === key) };
  };
  const entry = calculate(15);
  assert.equal(entry.item.target, 16);
  assert.equal(entry.item.history.length, 0);
  assert.equal(entry.paid.length, 0);
  assert.equal(entry.items.find(s => s.def.id === "paralegal-month-lit_event_scheduled")?.history[0].milestone, 15);
  assert.deepEqual(entry.items.find(s => s.def.id === "attorney-run-lit_event_scheduled")?.def.thresholds, [4]);
  assert.deepEqual(entry.items.find(s => s.def.id === "attorney-month-lit_completed_combined")?.def.thresholds, [15, 25]);
  const first = calculate(16);
  assert.equal(first.item.history[0].milestone, 16);
  assert.equal(first.item.target, 25);
  assert.equal(first.item.remaining, 9);
  assert.match(first.item.criteria, /16\+.*25/);
  assert.equal(winKey(first.item), key + "/2026-12-01/15");
  assert.deepEqual(first.paid.map(c => [c.points, c.step, c.win_key]), [[500, 15, winKey(first.item)]]);
  assert.equal(calculate(24).item.history[0].milestone, 16);
  const top = calculate(25);
  assert.equal(top.item.history[0].milestone, 25);
  assert.equal(winKey(top.item), key + "/2026-12-01/25");
  assert.deepEqual(top.paid.map(c => c.points), [500, 500]);
  const history = compileProgress([
    frame("2026-11-02", { lit_event_scheduled: 15 }),
    frame(next.current, { lit_event_scheduled: 16 }, "current"),
  ], next, launch);
  const scheduled = history.personal.get("a")!.personal.find(s => s.def.id === key)!;
  assert.deepEqual(scheduled.history.map(h => h.milestone), [16, 15]);
  assert.equal(winKey(scheduled), key + "/2027-01-01/16");
  assert.deepEqual(history.credits.filter(c => c.achievement === key).map(c => c.step), [16]);
});

it("uses completed counts immediately, keeps rankings and end-of-week checks out of open results", () => {
  const room = compileProgress([...past, live], now, launch);
  const items = room.personal.get("a")!.personal;
  const current = room.credits.filter(c => c.week_start === now.current);
  const ids = current.map(c => c.achievement);
  for (const metric of Object.keys(atGoal)) assert.ok(ids.some(id => id.endsWith("-run-" + metric)), metric);
  for (const def of CATALOG.filter(d => ["spotlight", "close"].includes(awardTiming(d)))) {
    assert.ok(!ids.includes(def.id), def.id);
    assert.ok(!items.find(s => s.def.id === def.id)?.history.some(w => w.start === now.current), def.id);
  }
  assert.ok(ids.includes("legal_assistant-week-signed") && ids.includes("attorney-week-lit_completed_combined"));
  assert.ok(ids.includes("paralegal-month-demand_sent"));
  assert.equal(room.firm.winners[0].weekStart, now.prior);
  const notices = publicationNotices(room, now, false);
  assert.ok(notices.some(n => n.win_key === "legal_assistant-week-signed/2026-12-28/10"));
  assert.ok(notices.some(n => n.owner_key === "firm" && n.win_key === "firm-week-reviews/2026-12-28/5"));
  assert.ok(!room.credits.some(c => c.owner_key === "firm"));
  assert.deepEqual(compileProgress([...past, live], now, launch).credits, room.credits);
});

it("upgrades a running month only once and reconciles corrected work without breaking an open streak", () => {
  const earn = (n: number) => compileProgress([...past, frame(now.current, { demand_sent: n }, "current")], now, launch);
  const get = (n: number) => earn(n).credits.filter(c => c.achievement === "paralegal-month-demand_sent");
  assert.deepEqual(get(0), []);
  assert.deepEqual(get(1).map(c => [c.step, c.points]), [[10, 500]]);
  assert.deepEqual(get(6).map(c => [c.step, c.points]), [[10, 500], [15, 500]]);
  const run = (n: number) => earn(n).personal.get("a")!.personal.find(s => s.def.id === "paralegal-run-demand_sent")!;
  assert.equal(run(2).run, 4);
  assert.equal(run(0).run, 3);
  assert.ok(!earn(0).credits.some(c => c.week_start === now.current));
});

it("keeps a single record key as work comes in and only settles the group premium on Monday", () => {
  const first = frame(launch, { settlement: 2 });
  const mark = (n: number, stage: Frame["stage"] = "current") => {
    const open = stage === "current";
    const frames = [first, frame(now.current, { settlement: n }, stage)];
    if (!open) frames.push(frame(next.current, {}, "current"));
    const room = compileProgress(frames, open ? now : next, launch);
    const record = room.personal.get("a")!.personal.find(s => s.def.id === "attorney-best-settlement")!;
    return [winKey(record), room.credits.find(c => c.achievement === record.def.id && c.week_start === now.current)?.points];
  };
  assert.equal(mark(2)[1], undefined);
  const key = "attorney-best-settlement/2026-12-28/0";
  assert.deepEqual(mark(3), [key, 100]);
  assert.deepEqual(mark(4), [key, 100]);
  assert.deepEqual(mark(4, "review"), [key, 100]);
  assert.deepEqual(mark(4, "sealed"), [key, 100]);
  assert.deepEqual(mark(4, "final"), [key, 1500]);
});

it("does not bridge a missing Monday review week or lose a fifth-week milestone at publication", () => {
  const earlier = ["2026-11-30", "2026-12-07", "2026-12-14", launch].map(start => frame(start, { reviews: 1 }));
  const run = (n: number, stage: Frame["stage"]) => {
    const room = compileProgress([...earlier, frame(now.current, { reviews: n }, stage),
      frame(next.current, { reviews: 1 }, "current")], next, launch);
    return room.personal.get("a")!.personal.find(s => s.def.id === "paralegal-run-reviews")!;
  };
  assert.equal(run(0, "review").run, 1);
  assert.equal(run(1, "review").run, 6);
  assert.equal(winKey(run(1, "review")), "paralegal-run-reviews/2026-12-28/5");
  assert.equal(winKey(run(1, "final")), winKey(run(1, "review")));
});

it("uses one regular weekly credit for a settlement restart through corrections and Monday publication", () => {
  const previous = [frame("2026-12-14", { settlement: 1 }), frame(launch, { settlement: 0 })];
  function settlement(count: number, stage: Frame["stage"]) {
    const source = [...previous, frame(now.current, { settlement: count }, stage)];
    if (stage !== "current") source.push(frame(next.current, { settlement: 0 }, "current"));
    const room = compileProgress(source, stage === "current" ? now : next, launch);
    const id = "attorney-run-settlement";
    const item = room.personal.get("a")!.personal.find(s => s.def.id === id)!;
    return { key: winKey(item), credits: room.credits.filter(c => c.achievement === id).map(c => [c.win_key, c.points]) };
  }
  const key = "attorney-run-settlement/2026-12-28/0";
  for (const stage of ["current", "review", "sealed", "final"] as const) {
    assert.deepEqual(settlement(1, stage), { key, credits: [[key, 100]] });
  }
  assert.deepEqual(settlement(0, "current"), { key: "attorney-run-settlement/2026-12-14/0", credits: [] });
  assert.deepEqual(settlement(2, "current"), { key, credits: [[key, 100]] });
});

it("never guesses a mention from a name or reuses a coworker's ID", async () => {
  const a = { id: "a", name: "A", role: "attorney", email: "a@ramosjames.com" };
  const b = { ...a, id: "b", email: "b@ramosjames.com", slackUserId: "U12345678" };
  const noLookup = async (): Promise<string> => { throw new Error("Unexpected email lookup"); };
  assert.equal(await trophyRecipient([a, b], "b", noLookup), b.slackUserId);
  assert.equal(await trophyRecipient([a, b], "a", async () => b.slackUserId), undefined);
  assert.equal(await trophyRecipient([a, { ...b, email: a.email }], "a", noLookup), undefined);
  assert.equal(await trophyRecipient([{ ...a, email: "a@example.com" }], "a", noLookup), undefined);
  assert.equal(await trophyRecipient([a, b], "a", async email => email === a.email ? "U87654321" : null), "U87654321");
});
