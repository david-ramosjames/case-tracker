import { getCases } from "@/lib/supabase/services";
import { getPerformanceAssumptions } from "@/lib/performance/assumptions";
import { buildJonFeeProjection, countSignedInMonth } from "@/lib/performance/overview-data";
import { computeFirmWeekActuals } from "@/lib/performance/team-rollup";
import { ATTORNEY_FEES_QUARTER_METRIC, resolveTargetValue } from "@/lib/performance/targets";
import { weekEndFromStart, weekStartMondayCt } from "@/lib/performance/weeks";
import type { CaseRecord } from "@/lib/types";
import { clientCare } from "./client-care";
import type { TrophyClock } from "./clock";
import { currentQuarter, listWeekStartsInclusive, quarterBounds, type WeekMetricBag } from "./compute";
import { readSignings } from "./intake-facts";
import { phoneWeek } from "./quo-facts";
import { dailyQuoReports, listFiveStarReviewsSince, listHygieneSnapshotsSince, listSpotlightsSince } from "./repository";
import { reviewCount } from "./reviews";
import { scoreData } from "./score-data";
import { advanceFrame, type Frame } from "./snapshots";
import { trophyPeopleFromUsers, trophyStaff } from "./staff";
import { reportingStart, type Week } from "./wall";

function fees(records: CaseRecord[], start: string, end: string) {
  let total = 0;
  for (const { tracker } of records) {
    const rows = tracker.disbursements.length ? tracker.disbursements :
      tracker.result.checkDisbursedAt ? [tracker.result] : [];
    for (const d of rows) {
      if (d.disburseDate && d.disburseDate >= start && d.disburseDate <= end) total += d.attorneyFees ?? 0;
    }
  }
  return Math.round(total * 100) / 100;
}

function scoreValues(card?: WeekMetricBag): Week["values"] {
  if (!card) return {};
  return {
    overall: card.overall ?? undefined, demand_sent: card.demand_sent, lawsuit_filed: card.lawsuit_filed,
    lit_event_scheduled: card.lit_event_scheduled, discovery_responses: card.discovery_responses,
    lit_completed_combined: card.lit_completed_combined, settlement: card.settlement, disbursement: card.disbursement,
  };
}

// Only the first import or an explicit repair reads historical source data.
// All subsequent refreshes work on the current week and, on Monday, the review week.
export async function collectFrames(stored: Frame[], clock: TrophyClock, now: Date, recover?: string) {
  const old = new Map(stored.map((f) => [f.start, f]));
  const initial = !stored.length;
  const prior = old.get(clock.prior);
  const needPrior = (clock.reviewing || clock.seal) && prior?.stage !== "sealed" && prior?.stage !== "final";
  const since = initial ? "0001-01-01" : recover ?? (needPrior ? clock.prior : clock.current);
  const directory = await trophyStaff();
  const [recordsRaw, scoring, signings, stars, spots, daily, legacy, assumptions] = await Promise.all([
    getCases({ includeQuo: false, includeSignFlow: false }),
    scoreData(trophyPeopleFromUsers(directory), clock.current, since),
    readSignings(directory, since, clock.today),
    listFiveStarReviewsSince(since, clock.current), listSpotlightsSince(since, clock.current),
    dailyQuoReports(since, clock.today),
    initial ? listHygieneSnapshotsSince(since) : [],
    getPerformanceAssumptions().catch(() => null),
  ]);
  const records = [...new Map(recordsRaw.map((r) => [r.shared.id, r])).values()];
  if (!directory.length || (!records.length && stored.length)) throw new Error("Firm data is unavailable.");
  const { bagsByPerson, eligible, targets, done, firstWeek } = scoring;
  const signers = new Set(signings.credits.map((c) => c.contact));
  for (const frame of stored) {
    for (const row of Object.values(frame.staff)) if (row.week.values.signed) signers.add(row.person.id);
  }
  const people = trophyPeopleFromUsers(directory, signers);
  const reports = daily ?? new Map();
  const changes: Frame[] = [];
  const weeks = [clock.current];
  if (initial) {
    const oldest = [firstWeek, clock.prior, ...signings.credits.map((c) => c.week),
      ...[...reports.keys()].map((day) => weekStartMondayCt(new Date(day + "T12:00:00Z"))),
      ...[stars, spots, legacy].flatMap((feed) => feed.map((r) => r.weekStart)),
      ...records.flatMap((r) => [r.shared.dateSigned, r.tracker.result.disburseDate, ...r.tracker.disbursements.map((d) => d.disburseDate)])
        .filter((s): s is string => !!s && /^(19|20)\d\d-\d\d-\d\d/.test(s))
        .map((s) => weekStartMondayCt(new Date(s.slice(0, 10) + "T12:00:00Z")))].sort()[0];
    weeks.splice(0, 1, ...listWeekStartsInclusive(oldest, clock.current));
  } else if (needPrior) weeks.push(clock.prior);
  if (recover && !weeks.includes(recover)) weeks.push(recover);
  for (const frame of stored) {
    if (frame.stage === "sealed" && (frame.start < clock.prior || clock.publish)) {
      changes.push({ ...frame, stage: "final" });
    }
  }
  const work = new Map<string, typeof done>();
  for (const item of done) {
    const day = item.completedAt?.slice(0, 10);
    if (!day) continue;
    const key = weekStartMondayCt(new Date(day + "T12:00:00Z"));
    const items = work.get(key) ?? [];
    items.push(item);
    work.set(key, items);
  }
  const checks = await clientCare(records, people, now);
  const diagnostics = {
    unmatched: signings.unmatched, missingQuoTable: daily === null,
    missingDays: [] as string[], missingCoverage: [] as string[], invalidPhoneDays: [] as string[],
  };
  for (const start of weeks) {
    const current = start === clock.current;
    const historic = start < clock.prior;
    const end = current ? clock.today : weekEndFromStart(start);
    const phone = phoneWeek(directory, people, reports, start, clock.today);
    if (daily && (!historic || start === recover)) {
      diagnostics.missingDays.push(...phone.missingDays);
      diagnostics.missingCoverage.push(...phone.missingCoverage);
      diagnostics.invalidPhoneDays.push(...phone.invalidDays);
    }
    const result = computeFirmWeekActuals({ records, weekStart: start, deliverables: work.get(start) ?? [] });
    const reviews = stars.filter((s) => s.weekStart === start);
    const firm: Week = { start, values: {
      demand_sent: result.demand_sent, lawsuit_filed: result.lawsuit_filed,
      discovery_responses: result.discovery_responses, lit_event_scheduled: result.lit_event_scheduled,
      settlement: result.settlement, disbursement: result.disbursement, signed: result.new_case,
      lit_completed_combined: result.deposition + result.mediation + result.hearing, reviews: reviewCount(reviews),
    } };
    const spot = spots.find((s) => s.weekStart === start);
    const frame: Frame = {
      start, stage: "current", capturedAt: now.toISOString(), staff: {}, firm,
      spotlight: spot ? { contactId: spot.contactId, name: directory.find((p) => p.id === spot.contactId)?.name ?? "Staff", note: spot.note } : undefined,
      // Month and quarter totals are calendar-based, including a split reporting week.
      months: [...new Set([start, end].map((day) => reportingStart(day, "month")))].map((month) => ({
        start: month, value: countSignedInMonth(records.filter((r) => (r.shared.dateSigned ?? "").slice(0, 10) <= end),
          Number(month.slice(0, 4)), Number(month.slice(5, 7))),
      })),
      quarters: [...new Set([start, end].map((day) => reportingStart(day, "quarter")))].map((quarter) => {
        const goal = resolveTargetValue({ targets, metricKey: ATTORNEY_FEES_QUARTER_METRIC, onDate: quarter, periodGrain: "quarter" });
        const year = Number(quarter.slice(0, 4));
        const limit = quarterBounds(year, currentQuarter(year, Number(quarter.slice(5, 7)))).end;
        // Only the open quarter has a forecast. Never credit projected fees as earned.
        const fact = { start: quarter, goal: goal > 0 ? goal : undefined, value: fees(records, quarter, end < limit ? end : limit) };
        if (!current || quarter !== reportingStart(clock.today, "quarter") || !fact.goal || !assumptions) return fact;
        const { bounds, projection } = buildJonFeeProjection({
          records, usersById: new Map(directory.map(p => [p.id, p.name])),
          lagDays: assumptions.settlementToDisburseLagDays, quarterlyGoal: fact.goal,
        });
        return bounds.startYmd === quarter && projection.attainment != null
          ? { ...fact, projectedRatio: projection.attainment } : fact;
      }),
    };
    for (const person of people) {
      const id = person.id;
      const cards = bagsByPerson.get(id)?.filter((c) => c.weekStart === start) ?? [];
      const card = cards.find((c) => c.role === "paralegal") ?? cards[0];
      const second = cards.length > 1 ? cards.find((c) => c.role === "attorney") : undefined;
      const care = current || (clock.captureService && start === clock.prior) ? checks.get(id) : undefined;
      const before = legacy.find((r) => r.weekStart === start && r.contactId === id);
      const activity = phone.rows.get(id);
      const leads = signings.credits.filter((c) => c.contact === id && c.week === start).map((c) => c.lead);
      const week: Week = {
        start, eligible: eligible(id, start),
        goals: { ...card?.targets, signed: person.roles.includes("intake") ? 5 : 1 },
        attorney: second && scoreValues(second),
        offDuty: activity?.offDuty, noClients: care?.assigned === 0,
        values: { ...scoreValues(card), signed: leads.length, reviews: reviewCount(reviews, id),
          calls: activity?.calls, texts: activity?.texts, coverage: activity?.coverage,
          contact: care?.contact ?? before?.over30Count, sentiment: care?.sentiment ?? before?.negativeCount },
      };
      frame.staff[id] = { person, week, care, leads: leads.length ? leads : undefined };
    }
    changes.push(advanceFrame(old.get(start), frame, clock, initial || recover === start));
  }
  return { changes, diagnostics };
}
