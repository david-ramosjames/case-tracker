import { Client } from "pg";
import { chicagoWallTimeToUtcDate, shiftWeekStart } from "@/lib/performance/weeks";
import { supportsPhones } from "./catalog";
import { uniqueContact, type StaffContact } from "./staff";
import type { TrophyPerson } from "./wall";

export type DailyCoverage = {
  eventCount: number;
  byUser: { slackUserId: string; onDuty: boolean; count: number }[];
};

export function coverageFor(days: (DailyCoverage | null)[], slackId?: string | null) {
  if (!slackId || !days.length || days.some((day) => !day)) return {};
  let assigned = 0;
  let over = 0;
  for (const day of days) {
    const rows = day!.byUser.filter((row) => row.slackUserId === slackId && row.onDuty === true);
    if (!rows.length) continue;
    if (rows.length !== 1 || !Number.isInteger(rows[0].count) || rows[0].count < 0) return {};
    assigned++;
    if (rows[0].count > 5) over++;
  }
  // If there were no duty snapshots at all, the report cannot prove anyone had a clean shift.
  if (!assigned) return days.some((d) => d?.byUser.some((row) => row.onDuty)) ? { offDuty: true } : {};
  return { coverage: over };
}

export function completedDays(week: string, today: string) {
  const windows: { start: Date; end: Date }[] = [];
  for (let i = 0; i < 7; i++) {
    const day = new Date(Date.parse(week) + i * 86400000).toISOString().slice(0, 10);
    if (day >= today) break;
    const tomorrow = new Date(Date.parse(day) + 86400000).toISOString().slice(0, 10);
    windows.push({ start: chicagoWallTimeToUtcDate(day, 0), end: chicagoWallTimeToUtcDate(tomorrow, 0) });
  }
  return windows;
}

// Same morning window, source, duty roster and per-user count as Quo Reporting.
// Partial "today so far" emails overlap and are never summed.
export async function availabilityReport(start: Date, end: Date): Promise<DailyCoverage | null> {
  const base = process.env.QUO_ROUTER_URL?.replace(/\/+$/, "");
  const token = process.env.QUO_ROUTER_REPORT_TOKEN;
  const firm = process.env.QUO_ROUTER_FIRM_ID || "ramosjames";
  if (!base || !token) return null;
  const url = new URL(base + "/api/reports/" + encodeURIComponent(firm) + "/availability-misses");
  url.searchParams.set("createdAfter", start.toISOString());
  url.searchParams.set("createdBefore", end.toISOString());
  const res = await fetch(url, {
    headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) return null;
  const data = await res.json();
  if (data?.firmId !== firm || !Number.isInteger(data.eventCount) || !Array.isArray(data.byUser)) return null;
  return { eventCount: data.eventCount, byUser: data.byUser };
}

type QuoUser = { id: string; firstName?: string; lastName?: string; name?: string; email?: string };
export function mapAgents(users: QuoUser[], staff: StaffContact[]) {
  const agents = new Map<string, string>();
  for (const user of users) {
    const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.name;
    const named = uniqueContact(staff, "name", name);
    const email = uniqueContact(staff, "email", user.email);
    if (named && email && named !== email) continue;
    const contact = named || email;
    if (contact && user.id) agents.set(user.id, contact);
  }
  return agents;
}

async function readAgents(staff: StaffContact[]) {
  const apiKey = process.env.QUO_API_KEY;
  if (!apiKey) throw new Error("Missing Quo API configuration.");
  const users: QuoUser[] = [];
  let next: string | null = null;
  do {
    const url = new URL("https://api.quo.com/v1/users");
    url.searchParams.set("maxResults", "50");
    if (next) url.searchParams.set("pageToken", next);
    const res = await fetch(url, { headers: { Authorization: apiKey }, signal: AbortSignal.timeout(10000), cache: "no-store" });
    if (!res.ok) throw new Error("Quo user directory unavailable.");
    const result = await res.json();
    users.push(...result.data);
    next = result.nextPageToken ?? null;
    if (users.length > 5000) throw new Error("Unexpected Quo directory size.");
  } while (next);
  return mapAgents(users, staff);
}

// Credit the person answering or sending, even when the caller has no existing case.
async function readCounts(staff: StaffContact[], week: string) {
  const connectionString = process.env.REPORTING_DATABASE_URL;
  if (!connectionString) throw new Error("Missing reporting connection.");
  const agents = await readAgents(staff);
  const db = new Client({ connectionString, connectionTimeoutMillis: 8000, statement_timeout: 20000,
    ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString) ? false : { rejectUnauthorized: false } });
  const firm = process.env.QUO_ROUTER_FIRM_ID || "ramosjames";
  const args = [chicagoWallTimeToUtcDate(week, 0), chicagoWallTimeToUtcDate(shiftWeekStart(week, 1), 0), firm,
    (process.env.TROPHY_EXCLUDE_INCOMING_LINES ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)];
  try {
    await db.connect();
    const result = await db.query<{ actor: string; calls: number; texts: number }>(`
      select answered_by as actor, count(*)::int as calls, 0 as texts
      from quo_calls where created_at >= $1 and created_at < $2 and coalesce(firm_id, 'ramosjames') = $3
        and direction in ('incoming','inbound') and status in ('completed','answered')
        and answered_by is not null and not coalesce(ai_handled, false)
        and not (lower(trim(coalesce(line_name, ''))) = any($4::text[])) group by answered_by
      union all
      select user_id, 0, count(*)::int from quo_messages
      where created_at >= $1 and created_at < $2 and coalesce(firm_id, 'ramosjames') = $3
        and direction in ('outgoing','outbound') and user_id is not null group by user_id`, args);
    const totals = new Map<string, { calls: number; texts: number }>();
    if (!result.rows.length) return totals;
    for (const id of agents.values()) totals.set(id, { calls: 0, texts: 0 });
    for (const row of result.rows) {
      const agent = agents.get(row.actor);
      const counts = agent && totals.get(agent);
      if (counts) { counts.calls += row.calls; counts.texts += row.texts; }
    }
    return totals;
  } finally { await db.end().catch(() => undefined); }
}

export async function phoneWeek(staff: StaffContact[], people: TrophyPerson[], week: string, today: string) {
  const [days, counts] = await Promise.all([
    Promise.all(completedDays(week, today).map(({ start, end }) => availabilityReport(start, end).catch(() => null))),
    readCounts(staff, week).catch(() => null),
  ]);
  const rows = new Map<string, { calls?: number; texts?: number; offDuty?: boolean; coverage?: number }>();
  for (const person of people.filter((p) => supportsPhones(p.roles))) {
    const slackId = staff.find((s) => s.id === person.id)?.slackUserId;
    const unique = uniqueContact(staff, "slackUserId", slackId) === person.id;
    rows.set(person.id, { ...counts?.get(person.id), ...coverageFor(days, unique ? slackId : null) });
  }
  return { rows, missingDays: days.filter((d) => !d).length, countsMissing: !counts?.size };
}
