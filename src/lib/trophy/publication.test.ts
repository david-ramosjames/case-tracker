import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { definitionsFor } from "./catalog";
import { isMonday, trophyClock } from "./clock";
import { signedCredits } from "./intake-facts";
import { wallFromProgress } from "./load-wall";
import { availabilityReport, completedDays, coverageFor, mapAgents } from "./quo-facts";
import { advanceFrame, compileProgress, correctFrame, eventRows, type Frame } from "./snapshots";
import { trophyPeopleFromUsers } from "./staff";
import { trophyFixture } from "./fixtures";
import { collection, groupWeeks } from "./wall";

const time = (hour: string) => new Date("2026-12-14T" + hour + ":00-06:00");
const clock = (hour: string) => trophyClock(time(hour));
const prior = "2026-12-07";
const current = "2026-12-14";
const person = { id: "one", name: "A", roles: ["paralegal" as const] };
function sample(start: string, score = 1.2, count = 5, issues = 0): Frame {
  return {
    start, stage: "current", capturedAt: time("08:00").toISOString(),
    staff: {
      one: { person, week: { start, values: { overall: score, demand_sent: count }, goals: { demand_sent: 5 } },
        care: { assigned: 8, contact: issues, sentiment: issues, responses: issues } },
      two: { person: { ...person, id: "two", name: "B" }, week: { start, values: { overall: 1.1 } } },
    },
    firm: { start, values: { settlement: count, disbursement: count } },
    months: [{ start: "2026-12-01", value: 42 }],
    quarters: [{ start: "2026-10-01", value: 123, goal: 100 }],
    spotlight: { contactId: "one", name: "A", note: "Private note" },
  };
}
const directory = [
  { id: "1", name: "Staff A", email: "a@example.test", role: "legal_assistant" },
  { id: "2", name: "Staff B", email: "b@example.test", role: "other", intakeAccess: true },
  { id: "3", name: "Staff C", email: "c@example.test", role: "other" },
];

describe("Monday staff meeting", () => {
  it("uses noon Central all year, including the week after a clock change", () => {
    for (const [date, utc] of [["2026-03-09", 17], ["2026-11-02", 18]] as const) {
      const cutoff = Date.parse(date + "T" + utc + ":00:00Z");
      assert.ok(trophyClock(new Date(cutoff - 1)).reviewing);
      assert.ok(trophyClock(new Date(cutoff)).seal);
      assert.ok(!trophyClock(new Date(cutoff)).reviewing);
      assert.ok(!trophyClock(new Date(cutoff + 299999)).publish);
      assert.ok(trophyClock(new Date(cutoff + 300000)).publish);
    }
    assert.equal(isMonday("2026-12-14"), true);
    assert.equal(isMonday("2026-12-13"), false);
    assert.equal(isMonday("2026-02-30"), false);
    assert.equal(clock("07:59").captureService, false);
    assert.equal(clock("08:00").captureService, true);
    assert.equal(clock("12:00").captureService, false);
  });

  it("holds service at the morning check and accepts production corrections through noon", () => {
    const first = advanceFrame(undefined, sample(prior, .9, 2, 2), clock("07:50"));
    assert.equal(first.staff.one.care, undefined);
    const review = advanceFrame(first, sample(prior, .9, 3, 1), clock("08:00"));
    assert.equal(review.stage, "review");
    const later = advanceFrame(review, sample(prior, 1.15, 4), clock("11:55"));
    assert.equal(later.staff.one.care?.responses, 1);
    const sealed = advanceFrame(later, sample(prior, 1.2, 5), clock("12:00"));
    assert.equal(sealed.stage, "sealed");
    assert.equal(sealed.staff.one.week.values.contact, 1);
    const held = advanceFrame(sealed, sample(prior, 3, 30), clock("12:04"));
    assert.deepEqual(held, sealed);
    const final = advanceFrame(held, sample(prior, 3, 30), clock("12:05"));
    assert.equal(final.stage, "final");
    assert.equal(final.staff.one.week.values.overall, 1.2);
    assert.equal(final.firm.values.settlement, 5);
    assert.deepEqual(advanceFrame(final, sample(prior, 9), clock("17:00")), final);
    assert.equal(advanceFrame(review, sample(prior), clock("12:06")).stage, "review");
  });

  it("separates the new week, withholds every title and award, and keeps personal notes private", () => {
    const sealed = advanceFrame(undefined, sample(prior, 1.2, 20), clock("12:00"));
    const live = sample(current, .25, 25);
    const before = compileProgress([sealed, live], clock("12:04"));
    const account = before.personal.get("one")!;
    assert.equal(before.firm.winners.length, 0);
    assert.equal(eventRows("one", account.personal).length, 0);
    assert.equal(eventRows("firm", before.firm.firm).length, 0);
    assert.equal(account.score, .25);
    assert.equal(account.pending?.overall, 1.2);
    assert.equal(wallFromProgress(before.firm, account, person, [person], "", time("12:04")).review?.stage, "publishing");
    const final = advanceFrame(sealed, sample(prior), clock("12:05"));
    const result = compileProgress([final, live], clock("12:05"));
    assert.equal(result.firm.winners[0].rows[0].holder, "A");
    assert.equal(result.firm.winners[0].spotlight.note, undefined);
    assert.ok(JSON.stringify(result.personal.get("one")).includes("Private note"));
    assert.ok(!JSON.stringify(result.personal.get("two")).includes("Private note"));
    const awards = eventRows("one", result.personal.get("one")!.personal);
    assert.equal(awards.filter((e) => e.achievement === "paralegal-run-overall").length, 1);
    assert.equal(result.firm.firm.find((s) => s.def.metric === "settlement" && s.def.kind === "record")?.history[0].value, 20);
    assert.equal(result.personal.get("one")?.pending, undefined);
  });

  it("recomputes affected titles on an explicit correction and preserves the prior snapshot", () => {
    const saved: Frame = { ...sample(prior), stage: "final" };
    const change = { week: prior, owner: "one", metric: "overall" as const, value: 1, reason: "Meeting correction" };
    const corrected = correctFrame(saved, change);
    assert.equal(saved.staff.one.week.values.overall, 1.2);
    assert.throws(() => correctFrame(sample(prior), change));
    const result = compileProgress([corrected, sample(current)], clock("13:00"));
    assert.equal(result.firm.winners[0].rows[0].holder, "B");
    assert.equal(result.personal.get("one")?.personal.find((s) => s.def.id === "paralegal-run-overall")?.run, 0);
  });

  it("keeps the last reporting month provisional across a Monday rollover", () => {
    const weeks = ["05","12","19","26"].map((day) => ({ start: "2026-01-" + day, open: day === "26", value: 1.15 }));
    assert.equal(groupWeeks(weeks, "month", true, "2026-02-02")[0].open, true);
    const items = collection({ person, currentWeek: "2026-02-02", weeks: weeks.map((w) => ({
      start: w.start, provisional: w.open, values: { overall: w.value, demand_sent: 4 },
    })) });
    assert.equal(items.find((s) => s.def.title === "Perfect month")?.history.length, 0);
    assert.equal(items.find((s) => s.def.id === "paralegal-month-demand_sent")?.highest, 10);
    assert.equal(trophyFixture("intake", true).winners[0].weekStart, "2026-11-02");
  });
});

describe("Overlapping duties", () => {
  it("keeps one signing streak, uses Intake's target for dual staff, and does not infer an Intake job", () => {
    const intake = definitionsFor(["intake"]);
    const legal = definitionsFor(["legal_assistant"]);
    assert.deepEqual(intake.map((d) => d.metric).sort(), legal.map((d) => d.metric).sort());
    const signed = definitionsFor(["intake", "legal_assistant"]).filter((d) => d.metric === "signed" && d.kind === "streak");
    assert.equal(signed.length, 1);
    assert.deepEqual(signed[0].thresholds, [5]);
    assert.equal(legal.find((d) => d.kind === "streak" && d.metric === "signed")?.thresholds?.[0], 1);
    assert.deepEqual(trophyPeopleFromUsers(directory).map((p) => p.id), ["1", "2"]);
    assert.deepEqual(trophyPeopleFromUsers(directory, new Set(["3"]))[2].roles, []);
    assert.ok(definitionsFor([], true).every((d) => d.metric === "signed"));
    assert.deepEqual(definitionsFor(["firm"], true), definitionsFor(["firm"]));
  });

  it("keeps one signing history across a role change and preserves previously earned titles", () => {
    const priorWeek = sample(prior);
    priorWeek.stage = "final";
    priorWeek.staff.one.person = { ...person, roles: ["legal_assistant"] };
    priorWeek.staff.one.week.values.signed = 1;
    const currentWeek = sample(current);
    currentWeek.staff.one.person = { ...person, roles: ["intake"] };
    currentWeek.staff.one.week.values.signed = 4;
    const before = sample("2026-11-30");
    before.stage = "final";
    const row = compileProgress([before, priorWeek, currentWeek], clock("13:00")).personal.get("one")!;
    const signing = row.personal.filter((s) => s.def.metric === "signed" && s.def.kind === "streak");
    assert.equal(signing.length, 1);
    assert.equal(signing[0].target, 5);
    assert.equal(signing[0].history[0].target, 1);
    assert.equal(signing[0].run, 1);
    assert.ok(row.personal.some((s) => s.def.id === "score-paralegal" && !s.active && s.history.length === 1));
  });

  it("uses a unique saved handler, Chicago signing day and the Intake Manager work filters", () => {
    const lead = { id: "1", intake_by: " staff   b ", date_signed: null, signed_at: "2026-12-14T04:00:00Z" };
    const { credits } = signedCredits(directory, [lead, lead, { ...lead, id: "2", test: true },
      { ...lead, id: "3", caller_class: "spam" }, { ...lead, id: "4", phone: "+1 202 555 0100" }], ["2025550100"]);
    assert.deepEqual(credits, [{ lead: "1", contact: "2", day: "2026-12-13", week: prior }]);
    assert.equal(signedCredits([...directory, { ...directory[1], id: "other" }], [lead]).unmatched, 1);
    assert.equal(signedCredits(directory, [{ ...lead, case_id: "c" }, { ...lead, id: "2", case_id: "c", intake_by: "Staff A" }]).unmatched, 1);
  });

  it("shares phone titles between Intake and legal assistants without a duplicate entry", () => {
    const past = sample(prior);
    past.stage = "final";
    past.staff.one.person = { ...person, roles: ["intake"] };
    past.staff.one.week.values.calls = 7;
    past.staff.two.person.roles = ["intake", "legal_assistant"];
    past.staff.two.week.values.calls = 7;
    const room = compileProgress([past, sample(current)], clock("13:00"));
    assert.deepEqual(room.firm.winners[0].rows.find((r) => r.key === "calls")?.holderIds, ["one", "two"]);
  });

  it("requests the same completed day and bearer-authenticated report as the Quo email", async (t) => {
    const env = { ...process.env };
    const start = new Date("2026-12-07T06:00:00.000Z");
    const end = new Date("2026-12-08T06:00:00.000Z");
    try {
      process.env.QUO_ROUTER_URL = "https://local.invalid/";
      process.env.QUO_ROUTER_FIRM_ID = "example";
      process.env.QUO_ROUTER_REPORT_TOKEN = "mock";
      const fetch = t.mock.method(globalThis, "fetch", async (request: URL, init: RequestInit) => {
        assert.equal(request.pathname, "/api/reports/example/availability-misses");
        assert.equal(request.searchParams.get("createdAfter"), start.toISOString());
        assert.equal(request.searchParams.get("createdBefore"), end.toISOString());
        assert.deepEqual(init.headers, { Authorization: "Bearer mock" });
        return Response.json({ firmId: "example", eventCount: 7,
          byUser: [{ slackUserId: "A", onDuty: true, count: 6 }], events: [{ callId: "discard" }] });
      });
      const day = await availabilityReport(start, end);
      assert.deepEqual(coverageFor([day], "A"), { coverage: 1 });
      assert.equal(Object.hasOwn(day!, "events"), false);
      fetch.mock.mockImplementation(async () => new Response(null, { status: 503 }));
      assert.equal(await availabilityReport(start, end), null);
      delete process.env.QUO_ROUTER_REPORT_TOKEN;
      assert.equal(await availabilityReport(start, end), null);
      assert.equal(fetch.mock.callCount(), 2);
    } finally {
      for (const name of ["QUO_ROUTER_URL", "QUO_ROUTER_FIRM_ID", "QUO_ROUTER_REPORT_TOKEN"]) {
        if (env[name] == null) delete process.env[name];
        else process.env[name] = env[name];
      }
    }
  });

  it("scores daily coverage only for assigned days with verified reports", () => {
    const day = (count: number, onDuty = true) => ({ eventCount: 9, byUser: [{ slackUserId: "A", count, onDuty }] });
    assert.deepEqual(coverageFor([day(5), day(5), day(12, false)], "A"), { coverage: 0 });
    assert.deepEqual(coverageFor([day(6), day(2)], "A"), { coverage: 1 });
    assert.deepEqual(coverageFor([day(0), null], "A"), {});
    assert.deepEqual(coverageFor([day(0)], "B"), { offDuty: true });
    assert.deepEqual(coverageFor([day(0)], null), {});
    assert.deepEqual(coverageFor([], "A"), {});
    assert.deepEqual(coverageFor([{ eventCount: 0, byUser: [] }], "A"), {});
    const spring = completedDays("2026-03-02", "2026-03-09");
    assert.equal(spring.length, 7);
    assert.equal(+spring[6].end - +spring[6].start, 23 * 3600000);
    assert.equal(completedDays(prior, "2026-12-09").length, 2);
    const fall = completedDays("2026-10-26", "2026-11-02");
    assert.equal(+fall[6].end - +fall[6].start, 25 * 3600000);
    assert.deepEqual([...mapAgents([{ id: "q", email: "A@example.test" },
      { id: "r", email: "a@example.test", name: "Staff B" }], directory)], [["q", "1"]]);
  });
});
