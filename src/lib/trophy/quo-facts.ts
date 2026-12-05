import { Client } from "pg";
import { loadCaseContactMaps, type ContactCase } from "@/lib/client-contact/case-phones";
import { isActiveCase } from "@/lib/case-status";
import { cleanCaseNumber } from "@/lib/csv/parse";
import { shiftWeekStart, weekEndFromStart, weekStartMondayCt } from "@/lib/performance/weeks";
import { normalizePhoneForComparison } from "@/lib/quo/phone";
import { upsertQuoWeekFacts, type TrophyQuoWeekFact } from "@/lib/trophy/repository";
import { type CaseRecord } from "@/lib/types";

type LedgerCall = {
  direction: string | null;
  status: string | null;
  created_at: Date | string | null;
  participants: {
    to?: string | null;
    from?: string | null;
    external?: unknown;
    workspace?: unknown;
  } | null;
  payload_json: {
    data?: {
      object?: {
        from?: string;
        to?: string | string[];
        participants?: string[];
        contactIds?: string[];
      };
    };
  } | null;
};

type LedgerMessage = {
  direction: string | null;
  status: string | null;
  created_at: Date | string | null;
  payload_json: {
    data?: {
      object?: {
        from?: string;
        to?: string | string[];
        contactIds?: string[];
        direction?: string;
      };
    };
  } | null;
};

type FactBag = {
  callsAnswered: number;
  textsSent: number;
  missedByDay: Map<string, number>;
};

function isUuid(value: string | null | undefined) {
  return Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value));
}

function iso(value: Date | string | null | undefined) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function listPhones(...values: unknown[]) {
  const phones = new Set<string>();
  for (const value of values) {
    if (!value) continue;
    if (typeof value === "string") {
      const phone = normalizePhoneForComparison(value);
      if (phone) phones.add(phone);
      continue;
    }
    if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item !== "string") continue;
        const phone = normalizePhoneForComparison(item);
        if (phone) phones.add(phone);
      }
    }
  }
  return [...phones];
}

function matchesFor(
  maps: Awaited<ReturnType<typeof loadCaseContactMaps>>,
  openCases: Set<string>,
  phones: string[],
  contactIds: string[],
) {
  const found = new Map<string, ContactCase>();
  for (const phone of phones) {
    for (const match of maps.byPhone.get(phone) ?? []) {
      if (openCases.has(match.caseNumber)) found.set(match.caseNumber, match);
    }
  }
  for (const contactId of contactIds) {
    for (const match of maps.byQuoContactId.get(contactId) ?? []) {
      if (openCases.has(match.caseNumber)) found.set(match.caseNumber, match);
    }
  }
  return [...found.values()];
}

function assigneeForCases(matches: ContactCase[], assigneeByCase: Map<string, string>) {
  const assignees = [...new Set(matches.map((match) => assigneeByCase.get(match.caseNumber)).filter(Boolean))];
  return assignees.length === 1 ? assignees[0]! : null;
}

function bagFor(tallies: Map<string, FactBag>, weekStart: string, contactId: string) {
  const key = `${weekStart}:${contactId}`;
  const current = tallies.get(key) ?? { callsAnswered: 0, textsSent: 0, missedByDay: new Map<string, number>() };
  tallies.set(key, current);
  return current;
}

/**
 * Build weekly Quo trophy facts by matching Quo contact ids / phones back to cases,
 * then crediting the current legal assistant on that case (fallback: paralegal).
 */
export async function syncQuoWeekFactsFromReporting(input: {
  records: CaseRecord[];
  weeksBack?: number;
}) {
  const connectionString = process.env.REPORTING_DATABASE_URL?.trim();
  if (!connectionString) return { synced: 0, reason: "no_reporting_database_url" as const };

  const weeksBack = input.weeksBack ?? 26;
  const current = weekStartMondayCt();
  const oldest = shiftWeekStart(current, -(weeksBack - 1));
  const newestEnd = weekEndFromStart(current);
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString);
  const client = new Client({
    connectionString,
    ssl: local ? false : { rejectUnauthorized: false },
  });

  const activeRecords = input.records.filter(isActiveCase);
  const assigneeByCase = new Map<string, string>();
  for (const record of activeRecords) {
    const caseNumber = cleanCaseNumber(record.shared.caseNumber);
    const assignee = record.shared.legalAssistantId || record.shared.paralegalId || "";
    if (caseNumber && isUuid(assignee)) assigneeByCase.set(caseNumber, assignee);
  }
  const openCases = new Set(assigneeByCase.keys());
  const maps = await loadCaseContactMaps();

  let calls: LedgerCall[] = [];
  let messages: LedgerMessage[] = [];
  try {
    await client.connect();
    const [callResult, messageResult] = await Promise.all([
      client.query(
        `select direction, status, created_at, participants, payload_json
         from quo_calls
         where coalesce(created_at, updated_at) >= $1
         order by created_at asc nulls last`,
        [`${oldest}T00:00:00Z`],
      ),
      client.query(
        `select direction, status, created_at, payload_json
         from quo_messages
         where coalesce(created_at, updated_at) >= $1
         order by created_at asc nulls last`,
        [`${oldest}T00:00:00Z`],
      ),
    ]);
    calls = callResult.rows as LedgerCall[];
    messages = messageResult.rows as LedgerMessage[];
  } catch (error) {
    console.warn("[trophy] quo facts sync skipped", error instanceof Error ? error.message : error);
    return { synced: 0, reason: "query_failed" as const };
  } finally {
    await client.end().catch(() => undefined);
  }

  const tallies = new Map<string, FactBag>();

  for (const row of calls) {
    const createdAt = iso(row.created_at);
    if (!createdAt) continue;
    const day = createdAt.slice(0, 10);
    if (day < oldest || day > newestEnd) continue;
    const object = row.payload_json?.data?.object;
    const phones = listPhones(
      row.participants?.from,
      row.participants?.to,
      row.participants?.external,
      row.participants?.workspace,
      object?.from,
      object?.to,
      object?.participants,
    );
    const contactIds = (object?.contactIds ?? []).map((id) => String(id).trim()).filter(Boolean);
    const matches = matchesFor(maps, openCases, phones, contactIds);
    const contactId = assigneeForCases(matches, assigneeByCase);
    if (!contactId) continue;
    const direction = String(row.direction ?? "").toLowerCase();
    const status = String(row.status ?? "").toLowerCase();
    const weekStart = weekStartMondayCt(new Date(createdAt));
    const bag = bagFor(tallies, weekStart, contactId);
    if (direction === "incoming" && status === "completed") {
      bag.callsAnswered += 1;
    } else if (direction === "incoming" && (status === "missed" || status === "no-answer")) {
      bag.missedByDay.set(day, (bag.missedByDay.get(day) ?? 0) + 1);
    }
  }

  for (const row of messages) {
    const createdAt = iso(row.created_at);
    if (!createdAt) continue;
    const day = createdAt.slice(0, 10);
    if (day < oldest || day > newestEnd) continue;
    const object = row.payload_json?.data?.object;
    const phones = listPhones(object?.from, object?.to);
    const contactIds = (object?.contactIds ?? []).map((id) => String(id).trim()).filter(Boolean);
    const matches = matchesFor(maps, openCases, phones, contactIds);
    const contactId = assigneeForCases(matches, assigneeByCase);
    if (!contactId) continue;
    const direction = String(row.direction || object?.direction || "").toLowerCase();
    if (direction !== "outgoing") continue;
    const status = String(row.status ?? "").toLowerCase();
    if (status && ["failed", "undelivered"].includes(status)) continue;
    const weekStart = weekStartMondayCt(new Date(createdAt));
    const bag = bagFor(tallies, weekStart, contactId);
    bag.textsSent += 1;
  }

  const facts: TrophyQuoWeekFact[] = [...tallies.entries()].map(([key, bag]) => {
    const [weekStart, contactId] = key.split(":");
    return {
      weekStart: weekStart!,
      contactId: contactId!,
      callsAnswered: bag.callsAnswered,
      textsSent: bag.textsSent,
      daysAvailableMissedOver5: [...bag.missedByDay.values()].filter((count) => count > 5).length,
    };
  });

  try {
    await upsertQuoWeekFacts(facts);
  } catch (error) {
    console.warn("[trophy] quo facts upsert skipped", error instanceof Error ? error.message : error);
    return { synced: 0, reason: "upsert_failed" as const };
  }

  return { synced: facts.length, reason: "ok" as const };
}
