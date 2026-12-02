import { cleanCaseNumber } from "@/lib/csv/parse";
import { normalizePhoneForComparison } from "@/lib/quo/phone";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { type CaseRecord } from "@/lib/types";

/** Prefer Sign Flow signature → tracker override → DocketFlow created_at. */
export function resolveEffectiveDateSigned(input: {
  signFlowDate: string | null | undefined;
  override: string | null | undefined;
  createdAt: string | null | undefined;
}): string | null {
  const sign = asYmd(input.signFlowDate);
  if (sign) return sign;
  const override = asYmd(input.override);
  if (override) return override;
  return asYmd(input.createdAt);
}

function asYmd(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = String(value).trim();
  const match = text.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

export function phonesForCaseRecord(record: CaseRecord): string[] {
  const phones = new Set<string>();
  const add = (raw: string | null | undefined) => {
    const normalized = normalizePhoneForComparison(raw ?? "");
    if (normalized) phones.add(normalized);
  };
  add(record.tracker.clientPhone);
  for (const contact of record.tracker.quoContacts ?? []) {
    add(contact.phone);
  }
  return [...phones];
}

type LeadSignRow = {
  phone_e164: string | null;
  date_signed: string | null;
  signed_at: string | null;
  case_number: string | null;
};

function leadSignedYmd(row: LeadSignRow): string | null {
  return asYmd(row.date_signed) || asYmd(row.signed_at);
}

async function loadLeadSignRows(phones: string[]): Promise<LeadSignRow[]> {
  const unique = [...new Set(phones.map((p) => normalizePhoneForComparison(p)).filter(Boolean))];
  if (unique.length === 0) return [];

  try {
    const client = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
    const chunkSize = 80;
    const chunks: string[][] = [];
    for (let i = 0; i < unique.length; i += chunkSize) {
      chunks.push(unique.slice(i, i + chunkSize));
    }

    const pages = await Promise.all(
      chunks.map(async (chunk) => {
        const { data, error } = await client
          .from("leads")
          .select("phone_e164,date_signed,signed_at,case_number")
          .in("phone_e164", chunk)
          .not("date_signed", "is", null);
        if (error) {
          console.warn("Sign Flow date_signed lookup failed", error.message);
          return [] as LeadSignRow[];
        }
        return (data ?? []).map((row) => ({
          phone_e164: row.phone_e164 ? String(row.phone_e164) : null,
          date_signed: row.date_signed != null ? String(row.date_signed) : null,
          signed_at: row.signed_at != null ? String(row.signed_at) : null,
          case_number: row.case_number != null ? String(row.case_number) : null,
        }));
      }),
    );

    return pages.flat();
  } catch (error) {
    console.warn(
      "Sign Flow date_signed lookup failed",
      error instanceof Error ? error.message : error,
    );
    return [];
  }
}

/** Earliest Sign Flow signature keyed by cleaned case number. */
export function buildSignFlowDatesByCaseNumber(rows: LeadSignRow[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const row of rows) {
    const caseNumber = cleanCaseNumber(row.case_number ?? "");
    const signed = leadSignedYmd(row);
    if (!caseNumber || !signed) continue;
    const existing = out.get(caseNumber);
    if (!existing || signed < existing) out.set(caseNumber, signed);
  }
  return out;
}

/**
 * Earliest Sign Flow signature keyed by phone — only leads with no case_number.
 * Avoids stamping a new client's signature onto an older case that reused the phone.
 */
export function buildSignFlowDatesByPhoneUnlinked(rows: LeadSignRow[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const row of rows) {
    if (cleanCaseNumber(row.case_number ?? "")) continue;
    const phone = normalizePhoneForComparison(row.phone_e164 ?? "");
    const signed = leadSignedYmd(row);
    if (!phone || !signed) continue;
    const existing = out.get(phone);
    if (!existing || signed < existing) out.set(phone, signed);
  }
  return out;
}

export function earliestSignFlowDateForRecord(
  record: CaseRecord,
  byPhone: Map<string, string>,
): string | null {
  let earliest: string | null = null;
  for (const phone of phonesForCaseRecord(record)) {
    const signed = byPhone.get(phone) ?? null;
    if (!signed) continue;
    if (!earliest || signed < earliest) earliest = signed;
  }
  return earliest;
}

/**
 * True when dateSigned comes from Sign Flow / tracker override (not DocketFlow create alone).
 * Used when deciding whether phone-based Sign Flow may fill a gap.
 */
export function recordHasSignatureDate(record: CaseRecord): boolean {
  return Boolean(record.shared.dateSignedFromSignature);
}

function caseRecencyKey(record: CaseRecord): string {
  // Prefer createdAt; fall back to case number so the newest matter wins on a reused phone.
  const created = record.shared.createdAt?.trim() || "";
  const caseNumber = cleanCaseNumber(record.shared.caseNumber) || "";
  return `${created}\0${caseNumber.padStart(12, "0")}`;
}

function withSignFlowDate(record: CaseRecord, signFlowDate: string): CaseRecord {
  if (asYmd(record.shared.dateSigned) === signFlowDate && record.shared.dateSignedFromSignature) {
    return record;
  }
  return {
    ...record,
    shared: {
      ...record.shared,
      dateSigned: signFlowDate,
      dateSignedFromSignature: true,
    },
  };
}

/** Apply Sign Flow earliest signature onto case records (in-memory only). */
export async function applySignFlowDateSigned(records: CaseRecord[]): Promise<CaseRecord[]> {
  if (records.length === 0) return records;
  const phones = records.flatMap((record) => phonesForCaseRecord(record));
  const leadRows = await loadLeadSignRows(phones);
  if (leadRows.length === 0) return records;

  const byCaseNumber = buildSignFlowDatesByCaseNumber(leadRows);
  const byPhoneUnlinked = buildSignFlowDatesByPhoneUnlinked(leadRows);

  // 1) Case-number matches always win (multiple contracts → earliest already in the map).
  const afterCaseNumber = records.map((record) => {
    const caseKey = cleanCaseNumber(record.shared.caseNumber);
    const fromCaseNumber = caseKey ? byCaseNumber.get(caseKey) ?? null : null;
    return fromCaseNumber ? withSignFlowDate(record, fromCaseNumber) : record;
  });

  // 2) Phone match for unlinked leads — same client can reuse a phone on a new matter.
  //    Never rewrite an existing signature; when several unsigned cases share a phone,
  //    only the newest matter receives the Sign Flow date (older keep DocketFlow create date).
  const phoneWinnerIds = new Set<string>();
  const eligibleByPhone = new Map<string, CaseRecord[]>();
  for (const record of afterCaseNumber) {
    if (record.shared.dateSignedFromSignature) continue;
    for (const phone of phonesForCaseRecord(record)) {
      if (!byPhoneUnlinked.has(phone)) continue;
      const list = eligibleByPhone.get(phone) ?? [];
      list.push(record);
      eligibleByPhone.set(phone, list);
    }
  }
  for (const [, candidates] of eligibleByPhone) {
    let winner = candidates[0]!;
    for (let i = 1; i < candidates.length; i += 1) {
      const next = candidates[i]!;
      if (caseRecencyKey(next) > caseRecencyKey(winner)) winner = next;
    }
    phoneWinnerIds.add(winner.shared.id);
  }

  return afterCaseNumber.map((record) => {
    if (record.shared.dateSignedFromSignature) return record;
    if (!phoneWinnerIds.has(record.shared.id)) return record;
    const fromPhone = earliestSignFlowDateForRecord(record, byPhoneUnlinked);
    return fromPhone ? withSignFlowDate(record, fromPhone) : record;
  });
}

/**
 * Write Sign Flow signature dates onto `case_tracker_entries.date_signed_override`
 * so list/Performance reads can use stored Supabase data instead of a live `leads` join.
 */
export async function persistSignFlowDateSignedToTrackers(
  records: CaseRecord[],
  options?: { dryRun?: boolean },
): Promise<{ checked: number; updated: number; dryRun: boolean }> {
  const dryRun = Boolean(options?.dryRun);
  const enriched = await applySignFlowDateSigned(records);
  const beforeById = new Map(records.map((record) => [record.shared.id, record]));

  const updates: Array<{ trackerId: string; dateSigned: string }> = [];
  for (const next of enriched) {
    if (!next.shared.dateSignedFromSignature) continue;
    const dateSigned = asYmd(next.shared.dateSigned);
    if (!dateSigned) continue;
    const trackerId = next.tracker.id?.trim();
    if (!trackerId) continue;

    const prev = beforeById.get(next.shared.id);
    const prevDate = asYmd(prev?.shared.dateSigned);
    const prevWasSignature = Boolean(prev?.shared.dateSignedFromSignature);
    // Already stored as this signature date.
    if (prevWasSignature && prevDate === dateSigned) continue;
    updates.push({ trackerId, dateSigned });
  }

  if (dryRun || updates.length === 0) {
    return { checked: records.length, updated: updates.length, dryRun };
  }

  const admin = createSupabaseAdminClient();
  if (!admin) {
    console.warn("Sign Flow date_signed persist skipped: service role unavailable");
    return { checked: records.length, updated: 0, dryRun: false };
  }

  let updated = 0;
  const chunkSize = 40;
  for (let i = 0; i < updates.length; i += chunkSize) {
    const chunk = updates.slice(i, i + chunkSize);
    const results = await Promise.all(
      chunk.map(async ({ trackerId, dateSigned }) => {
        const { data, error } = await admin
          .from("case_tracker_entries")
          .update({ date_signed_override: dateSigned })
          .eq("id", trackerId)
          .select("id");
        if (error) {
          console.warn("Sign Flow date_signed persist failed", { trackerId, error: error.message });
          return 0;
        }
        return data?.length ?? 0;
      }),
    );
    updated += results.reduce((sum, n) => sum + n, 0);
  }

  return { checked: records.length, updated, dryRun: false };
}

/** @deprecated Prefer loadLeadSignRows + builders — kept for older imports/tests. */
export async function loadEarliestSignFlowDatesByPhone(
  phones: string[],
): Promise<Map<string, string>> {
  const rows = await loadLeadSignRows(phones);
  const byCase = buildSignFlowDatesByCaseNumber(rows);
  const byPhone = buildSignFlowDatesByPhoneUnlinked(rows);
  // Legacy helper: merge case-number dates onto phones when possible is not available;
  // return unlinked phone map only.
  void byCase;
  return byPhone;
}
