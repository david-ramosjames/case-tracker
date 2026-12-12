import { Client } from "pg";
import { countsTowardSignedCaseMetrics } from "@/lib/case-status";
import { cleanCaseNumber } from "@/lib/csv/parse";
import { chicagoTodayYmd, shiftWeekStart, weekStartMondayCt } from "@/lib/performance/weeks";
import { type CaseRecord } from "@/lib/types";
import { upsertIntakeWeekFacts, type TrophyIntakeWeekFact } from "./repository";
import type { TrophyPerson } from "./wall";

type SignedLead = { intake_by: string | null; case_number: string | null };
type SignedCase = { number: string; signed: string };

export function signedCredits(people: TrophyPerson[], cases: SignedCase[], leads: SignedLead[]) {
  const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
  const byCase = new Map<string, Set<string>>();
  for (const lead of leads) {
    const number = cleanCaseNumber(lead.case_number ?? "");
    if (!number || !lead.intake_by?.trim()) continue;
    const owners = byCase.get(number) ?? new Set();
    owners.add(normalize(lead.intake_by));
    byCase.set(number, owners);
  }
  const facts = new Map<string, TrophyIntakeWeekFact>();
  const seen = new Set<string>();
  for (const { number, signed } of cases) {
    const owners = byCase.get(number);
    if (owners?.size !== 1 || seen.has(number)) continue;
    const matches = people.filter((p) => owners.has(normalize(p.name)) || owners.has(p.id.toLowerCase()));
    if (matches.length !== 1 || !matches[0].roles.some((r) => r === "legal_assistant" || r === "intake")) continue;
    seen.add(number);
    const contactId = matches[0].id;
    const weekStart = weekStartMondayCt(new Date(signed + "T12:00:00Z"));
    const key = weekStart + ":" + contactId;
    const fact = facts.get(key) ?? { contactId, weekStart, signedCases: 0 };
    fact.signedCases++;
    facts.set(key, fact);
  }
  return { facts: [...facts.values()], unmatched: new Set(cases.map((c) => c.number)).size - seen.size };
}

// Use the same signed date and eligibility as Firm Overview. Reporting provides
// the signer, never a second stream of cases to add to the firm total.
export async function syncIntakeWeekFactsFromReporting(records: CaseRecord[], people: TrophyPerson[]) {
  const connectionString = process.env.REPORTING_DATABASE_URL?.trim();
  if (!connectionString) return { synced: 0, reason: "no_reporting_database_url" };
  const since = shiftWeekStart(weekStartMondayCt(), -1);
  const today = chicagoTodayYmd();
  const cases = records.filter(countsTowardSignedCaseMetrics)
    .map((r) => ({ number: cleanCaseNumber(r.shared.caseNumber), signed: r.shared.dateSigned!.slice(0, 10) }))
    .filter((c) => c.number && c.signed >= since && c.signed <= today);
  if (!cases.length) return { synced: 0, reason: "no_signed_cases" };
  const local = /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString);
  const client = new Client({ connectionString, ssl: local ? false : { rejectUnauthorized: false } });
  try {
    await client.connect();
    const result = await client.query<SignedLead>(
      "select case_number, intake_by from leads where signed_case = true and case_number::text = any($1::text[])",
      [cases.map((c) => c.number)],
    );
    const { facts, unmatched } = signedCredits(people, cases, result.rows);
    await upsertIntakeWeekFacts(facts);
    return { synced: facts.length, unmatched, reason: "ok" };
  } catch {
    return { synced: 0, reason: "intake_sync_unavailable" };
  } finally {
    await client.end().catch(() => undefined);
  }
}