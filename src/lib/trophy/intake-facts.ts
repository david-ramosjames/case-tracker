import { Client } from "pg";
import { weekStartMondayCt, shiftWeekStart, weekEndFromStart } from "@/lib/performance/weeks";
import { type AppUser } from "@/lib/types";
import { upsertIntakeWeekFacts, type TrophyIntakeWeekFact } from "@/lib/trophy/repository";

type LeadSignedRow = {
  intake_by: string | null;
  signed_at: string | null;
  date_signed: string | null;
  signed_case: boolean | null;
};

function normalizeName(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function matchContactId(intakeBy: string | null, users: AppUser[]) {
  if (!intakeBy?.trim()) return null;
  const want = normalizeName(intakeBy);
  const exact = users.find((user) => normalizeName(user.name) === want);
  if (exact) return exact.id;
  const first = want.split(" ")[0] ?? "";
  if (!first) return null;
  const byFirst = users.filter((user) => normalizeName(user.name).startsWith(first));
  return byFirst.length === 1 ? byFirst[0]!.id : null;
}

function signedDay(row: LeadSignedRow) {
  const raw = (row.signed_at || row.date_signed || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : null;
}

/**
 * Pull signed leads from the shared reporting/intake Postgres and credit intake_by
 * (the intake-line person after consultation).
 */
export async function syncIntakeWeekFactsFromReporting(input: {
  users: AppUser[];
  weeksBack?: number;
}) {
  const connectionString = process.env.REPORTING_DATABASE_URL?.trim();
  if (!connectionString) return { synced: 0, reason: "no_reporting_database_url" as const };

  const weeksBack = input.weeksBack ?? 26;
  const current = weekStartMondayCt();
  const oldest = shiftWeekStart(current, -(weeksBack - 1));
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString);
  const client = new Client({
    connectionString,
    ssl: local ? false : { rejectUnauthorized: false },
  });

  let rows: LeadSignedRow[] = [];
  try {
    await client.connect();
    const result = await client.query(
      `select intake_by, signed_at, date_signed, signed_case
       from leads
       where coalesce(signed_case, false) = true
         and (
           signed_at is not null
           or (date_signed is not null and length(trim(date_signed::text)) >= 10)
         )
         and coalesce(signed_at, (date_signed::text || 'T12:00:00Z')::timestamptz) >= $1::timestamptz`,
      [`${oldest}T00:00:00Z`],
    );
    rows = result.rows as LeadSignedRow[];
  } catch (error) {
    console.warn("[trophy] intake facts sync skipped", error instanceof Error ? error.message : error);
    return { synced: 0, reason: "query_failed" as const };
  } finally {
    await client.end().catch(() => undefined);
  }

  const tallies = new Map<string, number>();
  const newestEnd = weekEndFromStart(current);
  for (const row of rows) {
    const day = signedDay(row);
    if (!day || day < oldest || day > newestEnd) continue;
    const contactId = matchContactId(row.intake_by, input.users);
    if (!contactId) continue;
    const weekStart = weekStartMondayCt(new Date(`${day}T12:00:00`));
    const key = `${weekStart}:${contactId}`;
    tallies.set(key, (tallies.get(key) ?? 0) + 1);
  }

  const facts: TrophyIntakeWeekFact[] = [...tallies.entries()].map(([key, signedCases]) => {
    const [weekStart, contactId] = key.split(":");
    return { weekStart: weekStart!, contactId: contactId!, signedCases };
  });

  try {
    await upsertIntakeWeekFacts(facts);
  } catch (error) {
    console.warn("[trophy] intake facts upsert skipped", error instanceof Error ? error.message : error);
    return { synced: 0, reason: "upsert_failed" as const };
  }

  return { synced: facts.length, reason: "ok" as const };
}
