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

/**
 * Earliest Sign Flow / Docket `leads.date_signed` per E.164 phone.
 * Multiple signed leads (or contracts synced onto leads) → min date.
 */
export async function loadEarliestSignFlowDatesByPhone(
  phones: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(phones.map((p) => normalizePhoneForComparison(p)).filter(Boolean))];
  const out = new Map<string, string>();
  if (unique.length === 0) return out;

  try {
    const client = createSupabaseAdminClient() ?? (await createSupabaseServerClient());
    // Chunk to keep PostgREST URLs reasonable.
    const chunkSize = 80;
    for (let i = 0; i < unique.length; i += chunkSize) {
      const chunk = unique.slice(i, i + chunkSize);
      const { data, error } = await client
        .from("leads")
        .select("phone_e164,date_signed,signed_at,signed_case")
        .in("phone_e164", chunk)
        .not("date_signed", "is", null);

      if (error) {
        // Table/column missing in some environments — leave map empty (DF create fallback).
        console.warn("Sign Flow date_signed lookup failed", error.message);
        return out;
      }

      for (const row of data ?? []) {
        const phone = normalizePhoneForComparison(String(row.phone_e164 ?? ""));
        const signed =
          asYmd(row.date_signed as string | null) ||
          asYmd(row.signed_at as string | null);
        if (!phone || !signed) continue;
        const existing = out.get(phone);
        if (!existing || signed < existing) out.set(phone, signed);
      }
    }
  } catch (error) {
    console.warn(
      "Sign Flow date_signed lookup failed",
      error instanceof Error ? error.message : error,
    );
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

/** Apply Sign Flow earliest signature onto case records (mutates dateSigned). */
export async function applySignFlowDateSigned(records: CaseRecord[]): Promise<CaseRecord[]> {
  if (records.length === 0) return records;
  const phones = records.flatMap((record) => phonesForCaseRecord(record));
  const byPhone = await loadEarliestSignFlowDatesByPhone(phones);
  if (byPhone.size === 0) return records;

  return records.map((record) => {
    const signFlowDate = earliestSignFlowDateForRecord(record, byPhone);
    if (!signFlowDate) return record;
    // Sign Flow wins over sheet/manual override and DF created_at.
    if (record.shared.dateSigned === signFlowDate) return record;
    return {
      ...record,
      shared: {
        ...record.shared,
        dateSigned: signFlowDate,
      },
    };
  });
}
