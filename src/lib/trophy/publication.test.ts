import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { definitionsFor } from "./catalog";
import { isMonday, trophyClock } from "./clock";
import { signedCredits } from "./intake-facts";
import { wallFromProgress } from "./load-wall";
import { completedDays, missingPhoneResults, phoneWeek, recoverPhoneResults, type DailyReport } from "./quo-facts";
import { advanceFrame, allowedCorrections, compileProgress, correctFrame, eventRows, type Frame } from "./snapshots";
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
  it("uses 1 PM Central all year, including the week after a clock change", () => {
    for (const [date, utc] of [["2026-03-09", 18], ["2026-11-02", 19]] as const) {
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
    assert.equal(clock("13:00").captureService, false);
  });

  it("keeps Monday open through lunch and only seals during the 1 PM minute Central", () => {
    for (const at of ["08:00", "12:00", "12:05", "12:55"]) {
      assert.ok(clock(at).scheduled && clock(at).reviewing);
      assert.ok(!clock(at).seal && !clock(at).publish);
    }
    assert.equal(clock("07:55").scheduled, false);
    assert.equal(clock("12:59").reviewing, true);
    assert.equal(clock("13:00").scheduled, true);
    assert.equal(clock("13:01").seal, false);
    assert.equal(clock("13:04").publish, false);
    for (const at of ["13:05", "13:10"]) {
      assert.ok(clock(at).scheduled && clock(at).publish && !clock(at).seal);
    }
    assert.equal(clock("13:15").scheduled, false);
    assert.equal(clock("20:30").scheduled, true);
    const delayed = (hour: string) => trophyClock(new Date("2026-12-28T" + hour + ":00-06:00"));
    assert.equal(delayed("15:59").reviewing, true);
    assert.equal(delayed("16:00").seal, true);
    assert.equal(delayed("16:00").reviewing, false);
    assert.equal(delayed("16:05").publish, true);
    const tuesday = trophyClock(new Date("2026-12-15T13:00:00-06:00"));
    assert.ok(tuesday.scheduled && !tuesday.seal && !tuesday.reviewing);
  });

  it("holds service at the morning check and accepts production corrections until 1 PM", () => {
    const first = advanceFrame(undefined, sample(prior, .9, 2, 2), clock("07:50"));
    assert.equal(first.staff.one.care, undefined);
    const review = advanceFrame(first, sample(prior, .9, 3, 1), clock("08:00"));
    assert.equal(review.stage, "review");
    const later = advanceFrame(review, sample(prior, 1.15, 4), clock("12:55"));
    assert.equal(later.staff.one.care?.responses, 1);
    const sealed = advanceFrame(later, sample(prior, 1.2, 5), clock("13:00"));
    assert.equal(sealed.stage, "sealed");
    assert.equal(sealed.staff.one.week.values.contact, 1);
    const held = advanceFrame(sealed, sample(prior, 3, 30), clock("13:04"));
    assert.deepEqual(held, sealed);
    const final = advanceFrame(held, sample(prior, 3, 30), clock("13:05"));
    assert.equal(final.stage, "final");
    assert.equal(final.staff.one.week.values.overall, 1.2);
    assert.equal(final.firm.values.settlement, 5);
    assert.deepEqual(advanceFrame(final, sample(prior, 9), clock("17:00")), final);
    assert.equal(advanceFrame(review, sample(prior), clock("13:06")).stage, "review");
  });

  it("separates live production by week, withholds score titles and keeps personal notes private", () => {
    const sealed = advanceFrame(undefined, sample(prior, 1.2, 20), clock("13:00"));
    const live = sample(current, .25, 25);
    const before = compileProgress([sealed, live], clock("13:04"));
    const account = before.personal.get("one")!;
    assert.equal(before.firm.winners.length, 0);
    const early = eventRows("one", account.personal);
    assert.ok(early.every(e => e.achievement.endsWith("-demand_sent")));
    assert.deepEqual(early.filter(e => e.achievement === "paralegal-run-demand_sent").map(e => e.period_start), [current, prior]);
    assert.deepEqual(eventRows("firm", before.firm.firm).filter(e => e.achievement === "firm-run-settlement")
      .map(e => e.period_start), [current, prior]);
    assert.equal(account.score, .25);
    assert.equal(account.lastWeekScore, 1.2);
    assert.equal(wallFromProgress(before.firm, account, person, [person], "", time("13:04")).lastWeekScore, 1.2);
    assert.equal(account.pending?.overall, 1.2);
    assert.equal(wallFromProgress(before.firm, account, person, [person], "", time("13:04")).review?.stage, "publishing");
    const final = advanceFrame(sealed, sample(prior), clock("13:05"));
    const result = compileProgress([final, live], clock("13:05"));
    assert.equal(result.firm.winners[0].rows[0].holder, "A");
    assert.equal(result.firm.winners[0].spotlight.note, undefined);
    assert.ok(JSON.stringify(result.personal.get("one")).includes("Private note"));
    assert.ok(!JSON.stringify(result.personal.get("two")).includes("Private note"));
    const awards = eventRows("one", result.personal.get("one")!.personal);
    assert.equal(awards.filter((e) => e.achievement === "paralegal-run-overall").length, 1);
    assert.deepEqual(result.firm.firm.find((s) => s.def.metric === "settlement" && s.def.kind === "record")
      ?.history.map(w => [w.start, w.value]), [[current, 25], [prior, 20]]);
    assert.equal(result.personal.get("one")?.pending, undefined);
    assert.equal(wallFromProgress(result.firm, result.personal.get("one"), person, [person], "", time("13:06")).lastWeekScore, 1.2);
  });

  it("recomputes affected titles on an explicit correction and preserves the prior snapshot", () => {
    const saved: Frame = { ...sample(prior), stage: "final" };
    const change = { week: prior, owner: "one", metric: "overall" as const, value: 1, reason: "Meeting correction" };
    const corrected = correctFrame(saved, change);
    assert.equal(saved.staff.one.week.values.overall, 1.2);
    assert.throws(() => correctFrame(sample(prior), change));
    const result = compileProgress([corrected, sample(current)], clock("14:00"));
    assert.equal(result.firm.winners[0].rows[0].holder, "B");
    assert.equal(result.personal.get("one")?.lastWeekScore, 1);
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
  it("gives the designated assistant the firm's disbursement total without changing attorney or firm awards", () => {
    const now = trophyClock(new Date("2027-01-04T14:00:00-06:00"));
    const weeks = ["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28", now.current];
    const frames = weeks.map((start, i) => {
      const frame = sample(start, 1, [4, 20, 15, 4.5, 3][i]);
      frame.spotlight = undefined;
      frame.stage = start === now.current ? "current" : "final";
      frame.staff.one = { person: { ...person, roles: ["legal_assistant"] },
        week: { start, values: {}, handlesDisbursements: i >= 2 } };
      frame.staff.two.person.roles = ["legal_assistant"];
      frame.staff.lawyer = { person: { id: "lawyer", name: "C", roles: ["attorney"] },
        week: { start, values: { disbursement: 2 } } };
      return frame;
    });
    const room = compileProgress(frames, now);
    const items = room.personal.get("one")!.personal.filter(s => s.def.metric === "disbursement");
    assert.equal(items.length, 3);
    assert.ok(items.every(s => s.criteria.includes("completed firm disbursement")));
    const run = items.find(s => s.def.kind === "streak")!;
    assert.equal(run.run, 2);
    assert.equal(run.current, 3);
    assert.equal(run.target, 4);
    const monthly = items.find(s => s.def.kind === "award")!;
    assert.deepEqual(monthly.history, []); // Only 19.5 credits since the assignment began.
    assert.equal(items.find(s => s.def.kind === "record")!.history[0].value, 15);
    assert.ok(!room.personal.get("two")!.personal.some(s => s.def.metric === "disbursement"));
    assert.equal(room.firm.individualRecords.find(r => r.metric === "disbursement")?.best?.holder, "C");
    assert.deepEqual(allowedCorrections(frames[2], "one"), []);

    const corrected = correctFrame(frames[3], { week: now.prior, owner: "firm", metric: "disbursement",
      value: 5, reason: "Final party weight" });
    const updated = compileProgress(frames.with(3, corrected), now);
    const upgraded = updated.personal.get("one")!.personal.find(s => s.def.id === monthly.def.id)!;
    assert.deepEqual(upgraded.history.map(win => win.milestone), [20]);
    assert.equal(frames[3].staff.one.week.values.disbursement, undefined);
    const unassigned = structuredClone(frames);
    for (const frame of unassigned) delete frame.staff.one.week.handlesDisbursements;
    const original = compileProgress(unassigned, now);
    assert.deepEqual(room.firm, original.firm);
    assert.deepEqual(room.personal.get("lawyer"), original.personal.get("lawyer"));
    assert.deepEqual(room.personal.get("two"), original.personal.get("two"));
  });

  it("credits disbursements during review and preserves prior awards after reassignment", () => {
    const now = trophyClock(new Date("2026-12-28T10:00:00-06:00"));
    const frames = ["2026-12-07", "2026-12-14", now.prior, now.current].map(start => {
      const frame = sample(start);
      frame.stage = start === now.current ? "current" : start === now.prior ? "review" : "final";
      frame.staff.one = { person: { ...person, roles: ["legal_assistant"] },
        week: { start, values: {}, handlesDisbursements: start >= now.prior } };
      return frame;
    });
    const row = compileProgress(frames, now).personal.get("one")!;
    assert.equal(row.pending?.disbursement, 5);
    assert.deepEqual(row.personal.find(s => s.def.id === "legal_assistant-run-disbursement")?.history.map(w => w.start),
      [now.current, now.prior]);
    frames[2].stage = "final";
    frames[3].staff.one.week.handlesDisbursements = false;
    const retired = compileProgress(frames, now).personal.get("one")!.personal.filter(s => s.def.metric === "disbursement");
    assert.equal(retired.length, 2);
    assert.ok(retired.every(s => s.progress === "Previous role" && s.history.length === 1));
  });

  it("keeps one signing streak, uses Intake's target for dual staff, and does not infer an Intake job", () => {
    const intake = definitionsFor(["intake"]);
    const legal = definitionsFor(["legal_assistant"]);
    assert.deepEqual(intake.map((d) => d.metric).sort(), legal.map((d) => d.metric).sort());
    const signed = definitionsFor(["intake", "legal_assistant"]).filter((d) => d.metric === "signed" && d.kind === "streak");
    assert.equal(signed.length, 1);
    assert.deepEqual(signed[0].thresholds, [5]);
    assert.equal(legal.find((d) => d.kind === "streak" && d.metric === "signed")?.thresholds?.[0], 5);
    assert.deepEqual(trophyPeopleFromUsers(directory).map((p) => p.id), ["1", "2"]);
    assert.deepEqual(trophyPeopleFromUsers(directory, new Set(["3"]))[2].roles, []);
    assert.ok(definitionsFor([], true).every((d) => d.metric === "signed"));
    assert.deepEqual(definitionsFor(["firm"], true), definitionsFor(["firm"]));
  });

  it("keeps one signing history across a role change and preserves previously earned titles", () => {
    const priorWeek = sample(prior);
    priorWeek.stage = "final";
    priorWeek.staff.one.person = { ...person, roles: ["legal_assistant"] };
    priorWeek.staff.one.week.values.signed = 5;
    priorWeek.staff.one.week.goals = { signed: 1 };
    const currentWeek = sample(current);
    currentWeek.staff.one.person = { ...person, roles: ["intake"] };
    currentWeek.staff.one.week.values.signed = 4;
    const before = sample("2026-11-30");
    before.stage = "final";
    const row = compileProgress([before, priorWeek, currentWeek], clock("14:00")).personal.get("one")!;
    const signing = row.personal.filter((s) => s.def.metric === "signed" && s.def.kind === "streak");
    assert.equal(signing.length, 1);
    assert.equal(signing[0].target, 5);
    assert.equal(signing[0].history[0].target, 5);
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
    const room = compileProgress([past, sample(current)], clock("14:00"));
    assert.deepEqual(room.firm.winners[0].rows.find((r) => r.key === "calls")?.holderIds, ["one", "two"]);
  });
});

describe("Quo Reporting final daily figures", () => {
  const contacts = directory.map((entry) => ({ ...entry, slackUserId: "S" + entry.id }));
  const people = trophyPeopleFromUsers(contacts);
  const row = { name: "Staff A", answered: 3, messages: 7, availableMissed: 5, onDuty: true };
  function reports() {
    return new Map<string, DailyReport>(completedDays(prior, current).map((report_day) => [
      report_day, { report_day, availability_complete: true, staff: [{ ...row }] },
    ]));
  }
  const read = (days: Map<string, DailyReport>, today = current) => phoneWeek(contacts, people, days, prior, today);

  it("adds the seven By User rows once and counts over-limit days, even after a resend", () => {
    const days = reports();
    const replacement = { ...row, answered: 10, messages: 2, availableMissed: 6,
      total: 51, outgoing: 41, prev: { answered: 100, messages: 100, availableMissed: 99 } };
    days.set(prior, { report_day: prior, availability_complete: true, staff: [
      replacement, { ...row, name: "Short label", slackUserId: "S2", onDuty: false, availableMissed: 0 },
      { ...row, name: "Staff C", answered: 500 },
    ] });
    days.get("2026-12-13")!.staff[0].availableMissed = 9;
    const result = read(days);
    assert.deepEqual(result.invalidDays, []);
    assert.deepEqual(result.rows.get("1"), { calls: 28, texts: 44, coverage: 2 });
    assert.deepEqual(result.rows.get("2"), { calls: 3, texts: 7, offDuty: true });
    assert.equal(result.rows.has("3"), false);
  });

  it("reuses a verified short label only in its own week and skips a confirmed off-duty week", () => {
    const days = reports();
    for (const day of days.values()) day.staff[0].name = "Short label";
    days.get("2026-12-13")!.staff[0].slackUserId = "S1";
    assert.equal(read(days, "2026-12-09").rows.size, 0);
    assert.deepEqual(read(days).rows.get("1"), { calls: 21, texts: 49, coverage: 0 });
    assert.deepEqual(read(days).rows.get("2"), { offDuty: true });
    days.get(prior)!.staff[0].slackUserId = "S2";
    assert.equal(read(days).rows.size, 0);
  });

  it("matches a unique Slack display name when the report has no account ID all week", () => {
    const days = reports();
    for (const day of days.values()) day.staff[0].name = "Short label";
    const staff = contacts.map((p, i) => ({ ...p, slackDisplayName: i === 0 ? " SHORT  LABEL " : null }));
    const compute = () => phoneWeek(staff, people, days, prior, current);
    assert.deepEqual(compute().rows.get("1"), { calls: 21, texts: 49, coverage: 0 });
    staff[1].slackDisplayName = "Short label";
    assert.equal(compute().rows.size, 0);
    staff[1].slackDisplayName = null;
    staff[0].slackUserId = "";
    assert.equal(compute().rows.size, 0);
    staff[0].slackUserId = "S2";
    assert.equal(compute().rows.size, 0);
    staff[0].slackUserId = "S1";
    days.get(prior)!.staff[0].slackUserId = "S2";
    assert.equal(compute().rows.size, 0);
    days.get(prior)!.staff[0].slackUserId = "unverified";
    assert.equal(compute().rows.size, 0);
    for (const day of days.values()) day.staff[0].name = "Staff";
    assert.equal(compute().rows.size, 0);
  });

  it("uses completed Chicago calendar days including both daylight saving weekends", () => {
    assert.equal(completedDays("2026-03-02", "2026-03-09").at(-1), "2026-03-08");
    assert.equal(completedDays("2026-10-26", "2026-11-02").at(-1), "2026-11-01");
    assert.deepEqual(completedDays(prior, "2026-12-09"), [prior, "2026-12-08"]);
    assert.equal(read(reports(), prior).rows.size, 0);
    assert.deepEqual(read(reports(), "2026-12-09").rows.get("1"), { calls: 6, texts: 14, coverage: 0 });
    assert.deepEqual(read(reports(), "2026-12-17").rows.get("1"), { calls: 21, texts: 49, coverage: 0 });
  });

  it("keeps both phone titles pending if Sunday's report is missing at the Monday cutoff", () => {
    const days = reports();
    days.delete("2026-12-13");
    const phone = read(days);
    assert.deepEqual(phone.missingDays, ["2026-12-13"]);
    assert.equal(phone.rows.size, 0);
    const fresh = sample(prior);
    fresh.staff = Object.fromEntries(people.map((p) => [p.id, {
      person: p, week: { start: prior, values: { ...phone.rows.get(p.id) } },
    }]));
    const sealed = advanceFrame(undefined, fresh, clock("13:00"));
    const published = advanceFrame(sealed, sample(prior), clock("13:05"));
    const room = compileProgress([published, sample(current)], clock("13:05"));
    const titles = room.firm.winners[0].rows.filter((r) => ["calls", "texts"].includes(r.key));
    assert.deepEqual(titles.map((r) => r.status), ["pending", "pending"]);
  });

  it("does not infer perfect coverage from missing availability or unverified duty", () => {
    const days = reports();
    days.get(prior)!.availability_complete = false;
    days.get(prior)!.staff[0].availableMissed = 0;
    assert.deepEqual(read(days).missingCoverage, [prior]);
    assert.deepEqual(read(days).rows.get("1"), { calls: 21, texts: 49 });
    days.get(prior)!.availability_complete = true;
    for (const day of days.values()) {
      day.staff[0].onDuty = false;
      day.staff[0].availableMissed = 0;
    }
    assert.deepEqual(read(days).rows.get("1"), { calls: 21, texts: 49 });
    days.get(prior)!.staff[0].onDuty = true;
    assert.deepEqual(read(days).rows.get("1"), { calls: 21, texts: 49, coverage: 0 });
  });

  it("repairs only absent phone results with the verified roster, retaining the saved week and actual duty", () => {
    const days = reports();
    const frame = sample(prior);
    frame.stage = "final";
    const assistant = { ...people[0] };
    const intake = { ...people[1], roles: [] };
    frame.staff = {
      "1": { person: assistant, week: frame.staff.one.week, care: frame.staff.one.care },
      "2": { person: intake, week: frame.staff.two.week },
    };
    for (const day of days.values()) {
      day.staff.push({ ...row, name: "Staff B", answered: 12, messages: 1, onDuty: false, availableMissed: 0 });
    }
    const original = structuredClone(frame);
    const restored = recoverPhoneResults(frame, contacts, days)!;
    assert.deepEqual(frame, original);
    assert.equal(missingPhoneResults(restored), false);
    assert.equal(recoverPhoneResults(restored, contacts, days), undefined);
    assert.deepEqual(restored.staff["1"].week.values, { ...frame.staff["1"].week.values, calls: 21, texts: 49, coverage: 0 });
    assert.deepEqual(restored.staff["2"].person.roles, ["intake"]);
    assert.equal(restored.staff["2"].week.offDuty, true);
    assert.equal(restored.staff["2"].week.values.coverage, undefined);
    assert.deepEqual(restored.staff["1"].care, original.staff["1"].care);
    assert.deepEqual(restored.firm, original.firm);
    assert.deepEqual(restored.spotlight, original.spotlight);
    const titles = compileProgress([restored, sample(current)], clock("14:00")).firm.winners[0].rows;
    assert.equal(titles.find(r => r.key === "calls")?.holderId, "2");
    assert.equal(titles.find(r => r.key === "texts")?.holderId, "1");
    assert.equal(recoverPhoneResults({ ...frame, stage: "review" }, contacts, days), undefined);
    days.get(prior)!.availability_complete = false;
    assert.equal(recoverPhoneResults(frame, contacts, days), undefined);
    days.get(prior)!.availability_complete = true;
    days.get(prior)!.staff[0].name = "Unknown";
    assert.equal(recoverPhoneResults(frame, contacts, days), undefined);
    days.delete(prior);
    assert.equal(recoverPhoneResults(frame, contacts, days), undefined);
  });

  it("honors the displayed missed count when a shared seat loses its duty flag during the merge", () => {
    const days = reports();
    days.get(prior)!.staff = [{ ...row, onDuty: false, availableMissed: 6 }];
    assert.deepEqual(read(days).rows.get("1"), { calls: 21, texts: 49, coverage: 1 });
  });

  it("rejects double credit, conflicting links, unmapped names and malformed daily counts", () => {
    for (const extra of [row, { ...row, slackUserId: "S2" }, { ...row, name: "Unknown" },
      { ...row, name: "Staff B", answered: -1 }, { ...row, name: "Staff B", messages: 2.5 }]) {
      const days = reports();
      days.get(prior)!.staff.push(extra);
      const result = read(days);
      assert.equal(result.invalidDays.includes(prior), true);
      assert.equal(result.rows.size, 0);
    }
  });
});
