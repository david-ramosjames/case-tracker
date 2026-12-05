import {
  clientContactDates,
  contactNeedsFollowUp,
  contactSentimentLabel,
  type ClientContactSummary,
} from "@/lib/client-contact/types";
import { type ClientSentimentReading } from "@/lib/client-contact/repository";
import { type NeedsResponseRow } from "@/lib/needs-response/types";
import { shiftWeekStart, weekEndFromStart, weekStartMondayCt } from "@/lib/performance/weeks";
import { isActiveCase } from "@/lib/case-status";
import { type CaseRecord } from "@/lib/types";
import {
  listHygieneSnapshotsSince,
  upsertHygieneSnapshots,
  type TrophyHygieneSnapshot,
} from "@/lib/trophy/repository";
import { casesForPerson, computeHygiene, type TrophyPerson } from "@/lib/trophy/wall";

function reconstructContactCleanAtWeekEnd(
  summaries: Map<string, ClientContactSummary>,
  caseNumbers: string[],
  weekEnd: string,
) {
  let over30 = 0;
  for (const caseNumber of caseNumbers) {
    const dates = clientContactDates(summaries.get(caseNumber) ?? null, { qualifying: true });
    const last = dates.lastInteraction?.slice(0, 10) ?? null;
    if (!last) {
      over30 += 1;
      continue;
    }
    // Contact happened after this week ended — we can't prove the prior state.
    if (last > weekEnd) return { known: false, clean: false, over30: 0 };
    if (contactNeedsFollowUp(last, Date.parse(`${weekEnd}T23:59:59`))) over30 += 1;
  }
  return { known: true, clean: over30 === 0, over30 };
}

function reconstructSentimentCleanAtWeek(
  sentiments: Map<string, ClientSentimentReading>,
  summaries: Map<string, ClientContactSummary>,
  caseNumbers: string[],
  weekStart: string,
  weekEnd: string,
) {
  let negative = 0;
  for (const caseNumber of caseNumbers) {
    const reading = sentiments.get(caseNumber);
    if (!reading) continue;
    const scoredDay = reading.scoredAt.slice(0, 10);
    const windowStart = reading.windowStart?.slice(0, 10) ?? null;
    const windowEnd = reading.windowEnd?.slice(0, 10) ?? null;
    const overlaps =
      (windowStart && windowEnd && windowStart <= weekEnd && windowEnd >= weekStart) ||
      (scoredDay >= weekStart && scoredDay <= weekEnd);
    if (!overlaps) continue;
    const dates = clientContactDates(summaries.get(caseNumber) ?? null, { qualifying: true });
    const label = contactSentimentLabel(dates.lastInteraction, reading.sentiment);
    if (label === "Negative") negative += 1;
  }
  return { clean: negative === 0, negative };
}

/**
 * Ensure last closed week has hygiene snapshots (bootstrap from live board +
 * reconstructable history), then return all snapshots for streak math.
 */
export async function ensureHygieneSnapshots(input: {
  people: TrophyPerson[];
  records: CaseRecord[];
  summariesByPerson: Map<string, Map<string, ClientContactSummary>>;
  sentimentsByPerson: Map<string, Map<string, ClientSentimentReading>>;
  needs: NeedsResponseRow[];
  weeksBack?: number;
}) {
  const current = weekStartMondayCt();
  const lastWeek = shiftWeekStart(current, -1);
  const weeksBack = input.weeksBack ?? 16;
  const since = shiftWeekStart(current, -(weeksBack - 1));
  let existing: TrophyHygieneSnapshot[] = [];
  try {
    existing = await listHygieneSnapshotsSince(since);
  } catch {
    existing = [];
  }
  const have = new Set(existing.map((row) => `${row.weekStart}:${row.contactId}`));
  const toWrite: TrophyHygieneSnapshot[] = [];

  for (const person of input.people) {
    const personRecords = casesForPerson(input.records.filter(isActiveCase), person);
    const caseNumbers = personRecords.map((record) => record.shared.caseNumber).filter(Boolean);
    const summaries = input.summariesByPerson.get(person.id) ?? new Map();
    const sentiments = input.sentimentsByPerson.get(person.id) ?? new Map();

    // Live board → last closed week bootstrap when missing.
    if (!have.has(`${lastWeek}:${person.id}`)) {
      const live = computeHygiene({
        records: personRecords,
        summaries,
        sentiments,
        needs: input.needs,
      });
      toWrite.push({
        weekStart: lastWeek,
        contactId: person.id,
        noOver30: !live.over30,
        noNegativeSentiment: !live.negative,
        noNeedsResponse: !live.needsResponse,
        over30Count: live.over30Count,
        negativeCount: live.negativeCount,
        needsResponseCount: live.needsCount,
      });
    }

    // Older weeks: reconstruct what we can from current contact dates / sentiment windows.
    for (let i = 2; i < weeksBack; i += 1) {
      const weekStart = shiftWeekStart(current, -i);
      if (have.has(`${weekStart}:${person.id}`)) continue;
      const weekEnd = weekEndFromStart(weekStart);
      const contact = reconstructContactCleanAtWeekEnd(summaries, caseNumbers, weekEnd);
      const sentiment = reconstructSentimentCleanAtWeek(
        sentiments,
        summaries,
        caseNumbers,
        weekStart,
        weekEnd,
      );
      if (!contact.known) continue;
      toWrite.push({
        weekStart,
        contactId: person.id,
        noOver30: contact.clean,
        noNegativeSentiment: sentiment.clean,
        noNeedsResponse: true, // needs-response history is not reconstructed
        over30Count: contact.over30,
        negativeCount: sentiment.negative,
        needsResponseCount: 0,
      });
    }
  }

  if (toWrite.length) {
    try {
      await upsertHygieneSnapshots(toWrite);
      existing = [...existing, ...toWrite];
    } catch (error) {
      console.warn("[trophy] hygiene snapshot upsert skipped", error instanceof Error ? error.message : error);
    }
  }

  return existing;
}

export function hygieneStreakFromSnapshots(
  snapshots: TrophyHygieneSnapshot[],
  contactId: string,
  currentWeekStart: string,
  field: "noOver30" | "noNegativeSentiment" | "noNeedsResponse",
) {
  const byWeek = new Map(
    snapshots.filter((row) => row.contactId === contactId).map((row) => [row.weekStart, row]),
  );
  let streak = 0;
  for (let i = 1; ; i += 1) {
    const weekStart = shiftWeekStart(currentWeekStart, -i);
    const row = byWeek.get(weekStart);
    if (!row || !row[field]) break;
    streak += 1;
  }
  return streak;
}
