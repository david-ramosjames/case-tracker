import { type SessionUser } from "@/lib/auth/types";
import { isActiveCase } from "@/lib/case-status";
import { listClientContactSummaries, listLatestClientSentiments, worstSentimentByCaseNumber } from "@/lib/client-contact/repository";
import { clientContactDates, contactNeedsFollowUp, contactSentimentLabel } from "@/lib/client-contact/types";
import { cleanCaseNumber } from "@/lib/csv/parse";
import { loadViewerCaseBundle } from "@/lib/data/viewer-data";
import { listOpenNeedsResponse } from "@/lib/needs-response/repository";
import { countSignedInMonth } from "@/lib/performance/overview-data";
import { computeFirmWeekActuals } from "@/lib/performance/team-rollup";
import { ATTORNEY_FEES_QUARTER_METRIC, resolveTargetValue } from "@/lib/performance/targets";
import { chicagoTodayYmd, weekStartMondayCt } from "@/lib/performance/weeks";
import type { CaseRecord } from "@/lib/types";
import type { Fact } from "./achievements";
import { canManageTrophyAwards } from "./access";
import { currentQuarter, listWeekStartsInclusive, quarterBounds, type WeekMetricBag } from "./compute";
import {
  listFiveStarReviewsSince, listHygieneSnapshotsSince, listIntakeWeekFactsSince,
  listQuoWeekFactsSince, listSpotlightsSince,
} from "./repository";
import { reviewCount } from "./reviews";
import { scoreData } from "./score-data";
import { trophyPeopleFromUsers, trophyStaff } from "./staff";
import { buildTrophyWall, reportingStart, type ClientCare, type TrophyPerson, type TrophyWall, type Week } from "./wall";
import { buildWeeklyWinners } from "./weekly-winners";

function feesDisbursedBetween(records: CaseRecord[], startYmd: string, endYmd: string) {
  let total = 0;
  for (const record of records) {
    for (const d of record.tracker.disbursements) {
      if (!d.disburseDate) continue;
      if (d.disburseDate < startYmd || d.disburseDate > endYmd) continue;
      total += d.attorneyFees ?? 0;
    }
    if (record.tracker.disbursements.length === 0 && record.tracker.result.checkDisbursedAt) {
      const disburse = record.tracker.result.disburseDate;
      if (disburse && disburse >= startYmd && disburse <= endYmd) {
        total += record.tracker.result.attorneyFees ?? 0;
      }
    }
  }
  return total;
}

async function clientCare(records: CaseRecord[], person: TrophyPerson): Promise<ClientCare | undefined> {
  if (!person.roles.some((role) => role !== "intake")) return;
  const cases = records.filter((r) => isActiveCase(r) && (
    (person.roles.includes("paralegal") && r.shared.paralegalId === person.id) ||
    (person.roles.includes("attorney") && r.shared.attorneyId === person.id) ||
    (person.roles.includes("legal_assistant") && r.shared.legalAssistantId === person.id)
  ));
  const numbers = [...new Set(cases.map((r) => cleanCaseNumber(r.shared.caseNumber)).filter(Boolean))];
  if (!numbers.length) return { assigned: 0 };
  const [summaries, readings, needs] = await Promise.all([
    listClientContactSummaries(numbers).catch(() => null),
    listLatestClientSentiments(numbers).catch(() => null),
    listOpenNeedsResponse().catch(() => null),
  ]);
  const sentiments = readings && worstSentimentByCaseNumber(readings.values());
  const dates = (number: string) => clientContactDates(summaries?.get(number) ?? null, { qualifying: true }).lastInteraction;
  return {
    assigned: numbers.length,
    contact: summaries ? numbers.filter((number) => contactNeedsFollowUp(dates(number))).length : undefined,
    sentiment: summaries && sentiments ? numbers.filter((number) =>
      contactSentimentLabel(dates(number), sentiments.get(number)?.sentiment ?? null) === "Negative"
    ).length : undefined,
    responses: needs?.filter((row) => numbers.includes(cleanCaseNumber(row.caseNumber))).length,
  };
}

function valuesFromCard(card?: WeekMetricBag) {
  if (!card) return {};
  return {
    overall: card.overall ?? undefined,
    demand_sent: card.demand_sent, lawsuit_filed: card.lawsuit_filed,
    lit_event_scheduled: card.lit_event_scheduled, discovery_responses: card.discovery_responses,
    lit_completed_combined: card.lit_completed_combined, settlement: card.settlement, disbursement: card.disbursement,
  };
}

export async function loadTrophyWall(input: { sessionUser: SessionUser; personId?: string | null }): Promise<TrophyWall> {
  const currentWeek = weekStartMondayCt();
  const today = chicagoTodayYmd();
  // Replay the whole available reporting history. Do not retire a sticker just
  // because another year, month or week rolled over.
  const since = "0001-01-01";
  const { allRecords, users } = await loadViewerCaseBundle();
  const records = [...new Map(allRecords.map((r) => [r.shared.id, r])).values()];
  const staff = await trophyStaff(users);
  const people = trophyPeopleFromUsers(staff);
  const user = input.sessionUser;
  const viewerId = staff.find((u) => u.email && u.email.toLowerCase() === user.email.toLowerCase())?.id ?? user.id;
  const selectable = canManageTrophyAwards(user.role) ? people : people.filter((p) => p.id === viewerId);
  const person = selectable.find((p) => p.id === input.personId) ?? selectable.find((p) => p.id === viewerId) ??
    selectable[0] ?? { id: viewerId, name: user.name, roles: [] };
  const [{ bagsByPerson, targets, done, firstWeek, eligible }, spotlights, reviews, quo, intake, snapshots, care] = await Promise.all([
    scoreData(people, currentWeek),
    listSpotlightsSince(since).catch(() => []),
    listFiveStarReviewsSince(since).catch(() => null),
    listQuoWeekFactsSince(since).catch(() => []),
    listIntakeWeekFactsSince(since).catch(() => []),
    listHygieneSnapshotsSince(since).catch(() => []),
    clientCare(records, person),
  ]);
  const firstResult = [firstWeek, ...[spotlights, reviews ?? [], quo, intake, snapshots]
    .flatMap((feed) => feed.map((row) => row.weekStart))]
    .reduce((first, start) => start < first ? start : first);
  const starts = listWeekStartsInclusive(firstResult, currentWeek);
  const winners = buildWeeklyWinners({
    people, eligible, bagsByPerson, quoFacts: quo, currentWeekStart: currentWeek, weekStarts: starts.slice(0, -1).reverse(),
    spotlightsByWeek: new Map(spotlights.map((s) => [s.weekStart, {
      contactId: s.contactId, name: staff.find((p) => p.id === s.contactId)?.name ?? "Staff",
      note: s.contactId === person.id ? s.note : null,
    }])),
  });
  const reviewsByWeek = new Map(starts.map((start) => [start, reviews?.filter((r) => r.weekStart === start)]));
  const workByWeek = new Map<string, NonNullable<typeof done>>();
  if (done) {
    const dayToWeek = new Map<string, string>();
    for (const item of done) {
      const day = item.completedAt?.slice(0, 10);
      if (!day) continue;
      if (!dayToWeek.has(day)) dayToWeek.set(day, weekStartMondayCt(new Date(day + "T12:00:00Z")));
      const key = dayToWeek.get(day)!;
      const batch = workByWeek.get(key) ?? [];
      batch.push(item);
      workByWeek.set(key, batch);
    }
  }
  const firmWeeks: Week[] = starts.map((start) => {
    const result = done && computeFirmWeekActuals({ records, weekStart: start, deliverables: workByWeek.get(start) ?? [] });
    return { start, values: {
      ...result,
      lit_completed_combined: result ? result.deposition + result.mediation + result.hearing : undefined,
      reviews: reviewCount(reviewsByWeek.get(start)),
    } };
  });
  const phoneFacts = new Map(quo.map((f) => [f.contactId + ":" + f.weekStart, f]));
  const signedFacts = new Map(intake.map((f) => [f.contactId + ":" + f.weekStart, f]));
  const snapshotFacts = new Map(snapshots.filter((f) => f.contactId === person.id).map((f) => [f.weekStart, f]));
  const weeksByPerson = new Map<string, Week[]>();
  for (const peer of people) {
    const cards = bagsByPerson.get(peer.id) ?? [];
    const isViewer = peer.id === person.id;
    const weeks = starts.map((start): Week => {
      const open = start === currentWeek;
      const card = cards.find((c) => c.weekStart === start);
      const attorney = peer.roles.includes("attorney") && peer.roles.includes("paralegal")
        ? cards.find((c) => c.role === "attorney" && c.weekStart === start) : undefined;
      const phone = phoneFacts.get(peer.id + ":" + start);
      const signed = signedFacts.get(peer.id + ":" + start);
      const snapshot = isViewer && care?.assigned ? snapshotFacts.get(start) : undefined;
      return {
        start, eligible: eligible(peer.id, start), goals: card?.targets, attorney: attorney && valuesFromCard(attorney),
        values: {
          ...valuesFromCard(card),
          calls: phone?.callsAnswered, texts: phone?.textsSent,
          // The local cron counts all missed calls. Only the reporting feed
          // supplies the availability-qualified measure in the trophy schema.
          coverage: phone?.source === "quo-reporting" ? phone.daysAvailableMissedOver5 : undefined,
          signed: signed?.signedCases,
          reviews: isViewer ? reviewCount(reviewsByWeek.get(start), peer.id) : undefined,
          contact: open && isViewer ? care?.contact : snapshot?.over30Count,
          sentiment: open && isViewer ? care?.sentiment : snapshot?.negativeCount,
        },
      };
    });
    weeksByPerson.set(peer.id, weeks);
  }

  const signedMonths: Fact[] = [];
  const quarters: Fact[] = [];
  const oldestCaseDate = records.flatMap((r) => [
    r.shared.dateSigned, r.tracker.result.disburseDate,
    ...r.tracker.disbursements.map((d) => d.disburseDate),
  ]).reduce<string>((first, date) =>
    date && /^(19|20)\d\d-\d\d-\d\d/.test(date) && date < first ? date.slice(0, 10) : first, firstResult);
  const calendar = new Set([ ...listWeekStartsInclusive(reportingStart(oldestCaseDate, "quarter"), today), today ]
    .map((date) => reportingStart(date, "month")));
  for (const start of calendar) {
    const year = Number(start.slice(0, 4));
    const month = Number(start.slice(5, 7));
    signedMonths.push({ start, open: start === reportingStart(today, "month"), value: countSignedInMonth(records, year, month) });
    if (start !== reportingStart(start, "quarter")) continue;
    const bounds = quarterBounds(year, currentQuarter(year, month));
    const goal = targets && resolveTargetValue({
      targets, metricKey: ATTORNEY_FEES_QUARTER_METRIC, onDate: start, periodGrain: "quarter",
    });
    quarters.push({
      start, open: start === reportingStart(today, "quarter"), goal: goal && goal > 0 ? goal : undefined,
      value: Math.round(feesDisbursedBetween(records, bounds.start, bounds.end) * 100) / 100,
    });
  }
  return buildTrophyWall({
    viewerId, person, selectable, people, currentWeek, weeksByPerson, firmWeeks,
    quarters, signedMonths, winners, care,
  });
}