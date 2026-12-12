import { findContactForSession } from "@/lib/auth/access";
import { type SessionUser } from "@/lib/auth/types";
import { isActiveCase } from "@/lib/case-status";
import {
  listClientContactSummaries,
  listLatestClientSentiments,
  worstSentimentByCaseNumber,
} from "@/lib/client-contact/repository";
import { loadViewerCaseBundle } from "@/lib/data/viewer-data";
import { listOpenNeedsResponse } from "@/lib/needs-response/repository";
import { listCommitmentsSince } from "@/lib/performance/deliverables";
import { firmMetricsByWeek, listFirmWeekMetricsInRange } from "@/lib/performance/firm-week-metrics";
import { historicActualsByWeekForPerson } from "@/lib/performance/person-historic-actuals";
import {
  ATTORNEY_FEES_QUARTER_METRIC,
  calendarQuarterStartYmd,
  listPerformanceTargets,
} from "@/lib/performance/targets";
import { resolveTargetValue } from "@/lib/performance/target-resolve";
import { listRecentWeekStarts } from "@/lib/performance/team-rollup";
import { listWeekPairMetricsForPairs, listWeekPairsInRange } from "@/lib/performance/week-pairs";
import { chicagoDateParts, shiftWeekStart, weekStartMondayCt } from "@/lib/performance/weeks";
import { type CaseRecord } from "@/lib/types";
import { currentQuarter, quarterBounds } from "@/lib/trophy/compute";
import { ensureHygieneSnapshots, hygieneStreakFromSnapshots } from "@/lib/trophy/hygiene-streaks";
import {
  listFiveStarReviewsSince,
  listIntakeWeekFactsSince,
  listQuoWeekFactsSince,
  listSpotlightsSince,
} from "@/lib/trophy/repository";
import {
  bagsFromScorecardInputs,
  buildTrophyWall,
  casesForPerson,
  computeHygiene,
  countSignedInWeek,
  signedCasesByMonth,
  trophyPeopleFromUsers,
  type TrophyWall,
} from "@/lib/trophy/wall";
import { cleanCaseNumber } from "@/lib/csv/parse";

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

function buildFeesByQuarter(
  records: CaseRecord[],
  targets: Awaited<ReturnType<typeof listPerformanceTargets>>,
) {
  const parts = chicagoDateParts();
  const out: Array<{ key: string; label: string; fees: number; goal: number }> = [];
  let year = parts.year;
  let quarter = currentQuarter(parts.year, parts.month);
  for (let i = 0; i < 6; i += 1) {
    const bounds = quarterBounds(year, quarter);
    const goal = resolveTargetValue({
      targets,
      metricKey: ATTORNEY_FEES_QUARTER_METRIC,
      onDate: calendarQuarterStartYmd(year, quarter),
      periodGrain: "quarter",
    });
    out.push({
      key: `${year}-Q${quarter}`,
      label: `Q${quarter} ${year}`,
      fees: feesDisbursedBetween(records, bounds.start, bounds.end),
      goal,
    });
    quarter -= 1;
    if (quarter <= 0) {
      quarter = 4;
      year -= 1;
    }
  }
  return out;
}

export async function loadTrophyWall(input: {
  sessionUser: SessionUser;
  personId?: string | null;
}): Promise<TrophyWall> {
  const currentWeekStart = weekStartMondayCt();
  const lastWeekStart = shiftWeekStart(currentWeekStart, -1);
  const historySince = shiftWeekStart(currentWeekStart, -25);
  const weekStarts = listRecentWeekStarts(currentWeekStart, 26);

  const { allRecords, users, viewer, sessionUser } = await loadViewerCaseBundle();
  const records = allRecords;
  const people = trophyPeopleFromUsers(users);
  const intakeFactsEarly = await listIntakeWeekFactsSince(historySince).catch(() => []);
  const knownPeople = new Set(people.map((row) => row.id));
  for (const fact of intakeFactsEarly) {
    const existing = people.find((row) => row.id === fact.contactId);
    if (existing) {
      if (!existing.roles.includes("intake")) existing.roles.push("intake");
      continue;
    }
    if (knownPeople.has(fact.contactId)) continue;
    const user = users.find((row) => row.id === fact.contactId);
    if (!user || user.active === false) continue;
    people.push({
      id: user.id,
      name: user.name,
      roles: ["intake"],
      primaryRole: "intake",
    });
    knownPeople.add(user.id);
  }
  people.sort((a, b) => a.name.localeCompare(b.name));
  const contact = findContactForSession(users, input.sessionUser);
  const preferred =
    (contact ? people.find((person) => person.id === contact.id) : null) ?? people[0] ?? null;

  let person = preferred;
  if (input.personId) {
    person = people.find((row) => row.id === input.personId) ?? person;
  }
  const viewerContactId = contact?.id ?? sessionUser.id;

  if (!person) {
    return {
      viewerId: viewerContactId,
      person: {
        id: viewerContactId,
        name: input.sessionUser.name,
        roles: ["paralegal"],
        primaryRole: "paralegal",
      },
      people: [],
      collectionWins: [],
      weeklyWinners: [],
      personWins: [],
      currentWeekStart,
      lastWeekStart,
      lastWeekLabel: lastWeekStart,
      states: {},
      guidance: ["No active staff contacts found for the trophy room."],
    };
  }

  const scorePeople = people.filter(
    (row) => row.roles.includes("paralegal") || row.roles.includes("attorney"),
  );

  const [pairs, targets, firmMetricRows, needs, commitments] = await Promise.all([
    listWeekPairsInRange(historySince, lastWeekStart).catch(() => []),
    listPerformanceTargets().catch(() => []),
    listFirmWeekMetricsInRange(historySince, currentWeekStart).catch(() => []),
    listOpenNeedsResponse().catch(() => []),
    listCommitmentsSince(historySince).catch(() => []),
  ]);
  const metrics = await listWeekPairMetricsForPairs(pairs.map((pair) => pair.id)).catch(() => []);
  const firmByWeek = firmMetricsByWeek(firmMetricRows);

  const bagsByPerson = new Map<string, ReturnType<typeof bagsFromScorecardInputs>>();
  for (const scorePerson of scorePeople) {
    const role = scorePerson.roles.includes("paralegal") ? "paralegal" : "attorney";
    const historic = historicActualsByWeekForPerson({
      role,
      personId: scorePerson.id,
      pairs,
      metrics,
    });
    bagsByPerson.set(
      scorePerson.id,
      bagsFromScorecardInputs({
        role,
        personId: scorePerson.id,
        weekStarts,
        historic,
        deliverables: [],
        commitments,
        targets,
        currentWeekStart,
        lastWeekStart,
      }),
    );
  }

  const activeRecords = records.filter(isActiveCase);
  const allCaseNumbers = [
    ...new Set(activeRecords.map((record) => cleanCaseNumber(record.shared.caseNumber)).filter(Boolean)),
  ];

  // Intake sync runs on the nightly cron — don't block every trophy click on reporting.
  const [summaries, sentimentReadings, spotlights, fiveStars, quoFacts, intakeFacts] = await Promise.all([
    listClientContactSummaries(allCaseNumbers).catch(() => new Map()),
    listLatestClientSentiments(allCaseNumbers).catch(() => new Map()),
    listSpotlightsSince(historySince).catch(() => []),
    listFiveStarReviewsSince(historySince).catch(() => []),
    listQuoWeekFactsSince(historySince).catch(() => []),
    Promise.resolve(intakeFactsEarly),
  ]);
  const sentimentByCase = worstSentimentByCaseNumber(sentimentReadings.values());

  const summariesByPerson = new Map<string, typeof summaries>();
  const sentimentsByPerson = new Map<string, typeof sentimentByCase>();
  for (const scorePerson of people) {
    const personCases = casesForPerson(activeRecords, scorePerson);
    const caseNumbers = new Set(personCases.map((record) => cleanCaseNumber(record.shared.caseNumber)));
    const personSummaries = new Map(
      [...summaries.entries()].filter(([caseNumber]) => caseNumbers.has(cleanCaseNumber(caseNumber))),
    );
    const personSentiments = new Map(
      [...sentimentByCase.entries()].filter(([caseNumber]) => caseNumbers.has(cleanCaseNumber(caseNumber))),
    );
    summariesByPerson.set(scorePerson.id, personSummaries);
    sentimentsByPerson.set(scorePerson.id, personSentiments);
  }

  const hygieneSnapshots = await ensureHygieneSnapshots({
    people,
    records: activeRecords,
    summariesByPerson,
    sentimentsByPerson,
    needs,
  });

  // Soft-add intake role when this person has intake_by signed credit.
  if (intakeFacts.some((row) => row.contactId === person.id) && !person.roles.includes("intake")) {
    person = {
      ...person,
      roles: [...person.roles, "intake"],
    };
  }

  const personCases = casesForPerson(activeRecords, person);
  const hygiene = computeHygiene({
    records: personCases,
    summaries: summariesByPerson.get(person.id) ?? new Map(),
    sentiments: sentimentsByPerson.get(person.id) ?? new Map(),
    needs,
  });

  const peopleById = new Map(people.map((row) => [row.id, row]));
  const spotlightsByWeek = new Map(
    spotlights.map((row) => [
      row.weekStart,
      { contactId: row.contactId, name: peopleById.get(row.contactId)?.name ?? "Staff" },
    ]),
  );

  const fiveStarByWeek = new Map<string, Array<{ contactIds: string[]; caseNumber: string }>>();
  for (const review of fiveStars) {
    const record =
      activeRecords.find((row) => cleanCaseNumber(row.shared.caseNumber) === cleanCaseNumber(review.caseNumber)) ??
      records.find((row) => cleanCaseNumber(row.shared.caseNumber) === cleanCaseNumber(review.caseNumber));
    const contactIds = [
      record?.shared.attorneyId,
      record?.shared.paralegalId,
      record?.shared.legalAssistantId,
    ].filter((id): id is string => Boolean(id));
    const list = fiveStarByWeek.get(review.weekStart) ?? [];
    list.push({ contactIds, caseNumber: review.caseNumber });
    fiveStarByWeek.set(review.weekStart, list);
  }

  void viewer;

  return buildTrophyWall({
    viewerId: viewerContactId,
    person,
    people,
    currentWeekStart,
    bagsByPerson,
    firmByWeek,
    feesByQuarter: buildFeesByQuarter(records, targets),
    signedByMonth: signedCasesByMonth(records),
    hygiene,
    casesSignedLastWeek: countSignedInWeek(records, person.id, lastWeekStart),
    extras: {
      spotlightsByWeek,
      fiveStarByWeek,
      quoFacts,
      intakeFacts,
      hygieneStreaks: {
        noOver30: hygieneStreakFromSnapshots(hygieneSnapshots, person.id, currentWeekStart, "noOver30"),
        noNegative: hygieneStreakFromSnapshots(
          hygieneSnapshots,
          person.id,
          currentWeekStart,
          "noNegativeSentiment",
        ),
        noNeedsResponse: hygieneStreakFromSnapshots(
          hygieneSnapshots,
          person.id,
          currentWeekStart,
          "noNeedsResponse",
        ),
      },
      peopleById,
    },
  });
}

