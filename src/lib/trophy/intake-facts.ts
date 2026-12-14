import { chicagoTodayYmd, weekStartMondayCt } from "@/lib/performance/weeks";
import { pages } from "./paging";
import { trophyDb } from "./repository";
import { uniqueContact, type StaffContact } from "./staff";

type SignedLead = {
  id: string;
  case_id?: string | null;
  case_number?: string | null;
  intake_by: string | null;
  date_signed: string | null;
  signed_at?: string | null;
  caller_class?: string | null;
  test?: boolean;
  phone?: string | null;
  phone_e164?: string | null;
};

// Match Intake Manager's work-lead exclusions. Test handsets stay in server config.
const excluded = new Set(["spam", "vendor", "employment", "existing_client", "insurance",
  "other_law_office", "wrong_number", "return_call", "data_error"]);

export type Signing = { lead: string; contact: string; day: string; week: string };

export function signedCredits(staff: StaffContact[], rows: SignedLead[], testPhones: string[] = []) {
  const tail = (phone: string) => phone.replace(/\D/g, "").slice(-10);
  const skip = new Set(testPhones.map(tail).filter(Boolean));
  const groups = new Map<string, Map<string, SignedLead>>();
  for (const row of rows) {
    if (row.test || excluded.has(row.caller_class ?? "") || skip.has(tail(row.phone_e164 || row.phone || ""))) continue;
    // Most leads do not yet have a case number when they sign.
    const key = row.case_id ? "id:" + row.case_id : row.case_number?.trim() ? "case:" + row.case_number.trim() : "lead:" + row.id;
    const matches = groups.get(key) ?? new Map();
    matches.set(row.id, row);
    groups.set(key, matches);
  }
  const credits: Signing[] = [];
  let unmatched = 0;
  for (const group of groups.values()) {
    const matches = [...group.values()].map((lead) => {
      const contact = uniqueContact(staff, "name", lead.intake_by)
        ?? staff.find((p) => p.id === lead.intake_by)?.id;
      const day = lead.date_signed?.slice(0, 10) || (lead.signed_at ? chicagoTodayYmd(new Date(lead.signed_at)) : "");
      return { lead: lead.id, contact, day };
    });
    const { lead, contact, day } = matches[0];
    if (!contact || !day || matches.some((s) => s.contact !== contact || s.day !== day)) {
      unmatched++;
      continue;
    }
    credits.push({ lead, contact, day, week: weekStartMondayCt(new Date(day + "T12:00:00Z")) });
  }
  return { credits, unmatched };
}

// Select only the saved second handler. The screening person and the case team are never fallbacks.
// Firm totals continue to come from Case Tracker. These rows supply personal credit only.
export async function readSignings(staff: StaffContact[], since: string, through: string) {
  const admin = trophyDb();
  const fromUtc = since + "T00:00:00Z";
  const toUtc = new Date(Date.parse(through) + 2 * 86400000).toISOString();
  const rows = await pages((from, to) => admin.from("leads")
    .select("id,case_id,case_number,intake_by,date_signed,signed_at,caller_class,phone,phone_e164")
    .eq("test", false)
    .or("and(date_signed.gte." + since + ",date_signed.lte." + through + "),and(date_signed.is.null,signed_at.gte." +
      fromUtc + ",signed_at.lt." + toUtc + ")")
    .order("id").range(from, to));
  const result = signedCredits(staff, rows, (process.env.TROPHY_TEST_PHONE_TAILS ?? "").split(","));
  return { ...result, credits: result.credits.filter((c) => c.day >= since && c.day <= through) };
}
