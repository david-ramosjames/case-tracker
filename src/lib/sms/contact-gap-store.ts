import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  CONTACT_GAP_SCRIPT_COUNT,
  DEFAULT_CONTACT_GAP_SETTINGS,
  type ContactGapScript,
  type ContactGapSettings,
  type ContactGapStateSnapshot,
} from "@/lib/sms/contact-gap";

export type { ContactGapScript };

const SETTINGS_KEY = "sms_contact_gap";

type ScriptRow = {
  step: number;
  enabled: boolean;
  message_en: string;
  message_es: string;
  youtube_url_en: string | null;
  youtube_url_es: string | null;
};

type StateRow = {
  case_id: string;
  phone: string;
  next_step: number;
  gap_anchor_interaction_at: string | null;
  sent_checkpoint: number;
  pending_approval_id: string | null;
  pending_checkpoint: number | null;
  updated_at: string;
};

function requireAdmin() {
  const admin = createSupabaseAdminClient();
  if (!admin) throw new Error("Service role required for contact-gap SMS.");
  return admin;
}

function rowToState(row: StateRow): ContactGapStateSnapshot & { caseId: string; phone: string } {
  return {
    caseId: row.case_id,
    phone: row.phone,
    nextStep: row.next_step,
    gapAnchorInteractionAt: row.gap_anchor_interaction_at,
    sentCheckpoint: row.sent_checkpoint,
    pendingApprovalId: row.pending_approval_id,
    pendingCheckpoint: row.pending_checkpoint,
  };
}

export async function listContactGapScripts(): Promise<ContactGapScript[]> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("sms_contact_gap_scripts")
    .select("step, enabled, message_en, message_es, youtube_url_en, youtube_url_es")
    .order("step", { ascending: true });
  if (error) throw new Error(error.message);
  return ((data ?? []) as ScriptRow[]).map((row) => ({
    step: row.step,
    enabled: row.enabled,
    messageEn: row.message_en,
    messageEs: row.message_es,
    youtubeUrlEn: row.youtube_url_en,
    youtubeUrlEs: row.youtube_url_es,
  }));
}

export async function getContactGapScript(step: number): Promise<ContactGapScript | null> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("sms_contact_gap_scripts")
    .select("step, enabled, message_en, message_es, youtube_url_en, youtube_url_es")
    .eq("step", step)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const row = data as ScriptRow;
  return {
    step: row.step,
    enabled: row.enabled,
    messageEn: row.message_en,
    messageEs: row.message_es,
    youtubeUrlEn: row.youtube_url_en,
    youtubeUrlEs: row.youtube_url_es,
  };
}

export async function getContactGapState(
  caseId: string,
  phone: string,
): Promise<(ContactGapStateSnapshot & { caseId: string; phone: string }) | null> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("sms_contact_gap_state")
    .select("*")
    .eq("case_id", caseId)
    .eq("phone", phone)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? rowToState(data as StateRow) : null;
}

export async function listContactGapStatesForCases(
  caseIds: string[],
): Promise<Map<string, ContactGapStateSnapshot & { caseId: string; phone: string }>> {
  const map = new Map<string, ContactGapStateSnapshot & { caseId: string; phone: string }>();
  if (caseIds.length === 0) return map;
  const admin = requireAdmin();
  const chunkSize = 200;
  for (let i = 0; i < caseIds.length; i += chunkSize) {
    const chunk = caseIds.slice(i, i + chunkSize);
    const { data, error } = await admin.from("sms_contact_gap_state").select("*").in("case_id", chunk);
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as StateRow[]) {
      map.set(`${row.case_id}::${row.phone}`, rowToState(row));
    }
  }
  return map;
}

export async function upsertContactGapPending(input: {
  caseId: string;
  phone: string;
  nextStep: number;
  gapAnchorInteractionAt: string | null;
  sentCheckpoint: number;
  pendingApprovalId: string;
  pendingCheckpoint: number;
}) {
  const admin = requireAdmin();
  const now = new Date().toISOString();
  const { error } = await admin.from("sms_contact_gap_state").upsert(
    {
      case_id: input.caseId,
      phone: input.phone,
      next_step: input.nextStep,
      gap_anchor_interaction_at: input.gapAnchorInteractionAt,
      sent_checkpoint: input.sentCheckpoint,
      pending_approval_id: input.pendingApprovalId,
      pending_checkpoint: input.pendingCheckpoint,
      updated_at: now,
    },
    { onConflict: "case_id,phone" },
  );
  if (error) throw new Error(error.message);
}

export async function markContactGapSent(input: {
  caseId: string;
  phone: string;
  nextStepAfterSend: number;
  gapAnchorInteractionAt: string | null;
  sentCheckpoint: number;
}) {
  const admin = requireAdmin();
  const now = new Date().toISOString();
  const { error } = await admin.from("sms_contact_gap_state").upsert(
    {
      case_id: input.caseId,
      phone: input.phone,
      next_step: Math.min(CONTACT_GAP_SCRIPT_COUNT, Math.max(1, input.nextStepAfterSend)),
      gap_anchor_interaction_at: input.gapAnchorInteractionAt,
      sent_checkpoint: input.sentCheckpoint,
      pending_approval_id: null,
      pending_checkpoint: null,
      updated_at: now,
    },
    { onConflict: "case_id,phone" },
  );
  if (error) throw new Error(error.message);
}

/** Clear pending claim without advancing sent checkpoint (orphan / incomplete reject). */
export async function clearContactGapPending(caseId: string, phone: string) {
  const admin = requireAdmin();
  const { data: existing } = await admin
    .from("sms_contact_gap_state")
    .select("*")
    .eq("case_id", caseId)
    .eq("phone", phone)
    .maybeSingle();
  if (!existing) return;
  const { error } = await admin
    .from("sms_contact_gap_state")
    .update({
      pending_approval_id: null,
      pending_checkpoint: null,
      updated_at: new Date().toISOString(),
    })
    .eq("case_id", caseId)
    .eq("phone", phone);
  if (error) throw new Error(error.message);
}

export async function findContactGapStateByPendingApproval(approvalId: string) {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("sms_contact_gap_state")
    .select("*")
    .eq("pending_approval_id", approvalId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? rowToState(data as StateRow) : null;
}

function asStringArray(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && Boolean(item.trim()));
}

export function normalizeContactGapSettings(raw: unknown): ContactGapSettings {
  const value = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const checkpointDays = Number(value.checkpoint_days ?? DEFAULT_CONTACT_GAP_SETTINGS.checkpointDays);
  const minCaseAgeDays = Number(value.min_case_age_days ?? DEFAULT_CONTACT_GAP_SETTINGS.minCaseAgeDays);
  return {
    enabled: value.enabled === false ? false : true,
    checkpointDays:
      Number.isFinite(checkpointDays) && checkpointDays >= 1
        ? Math.round(checkpointDays)
        : DEFAULT_CONTACT_GAP_SETTINGS.checkpointDays,
    minCaseAgeDays:
      Number.isFinite(minCaseAgeDays) && minCaseAgeDays >= 0
        ? Math.round(minCaseAgeDays)
        : DEFAULT_CONTACT_GAP_SETTINGS.minCaseAgeDays,
    excludedAttorneyContactIds: asStringArray(value.excluded_attorney_contact_ids),
  };
}

export async function getContactGapSettings(): Promise<ContactGapSettings> {
  const admin = requireAdmin();
  const { data, error } = await admin
    .from("case_tracker_settings")
    .select("value")
    .eq("key", SETTINGS_KEY)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return normalizeContactGapSettings(data?.value);
}

export async function updateContactGapSettings(
  input: Partial<ContactGapSettings>,
): Promise<ContactGapSettings> {
  const current = await getContactGapSettings();
  const next: ContactGapSettings = {
    enabled: input.enabled ?? current.enabled,
    checkpointDays: input.checkpointDays ?? current.checkpointDays,
    minCaseAgeDays: input.minCaseAgeDays ?? current.minCaseAgeDays,
    excludedAttorneyContactIds:
      input.excludedAttorneyContactIds ?? current.excludedAttorneyContactIds,
  };
  if (!Number.isFinite(next.checkpointDays) || next.checkpointDays < 1) {
    throw new Error("Checkpoint days must be at least 1.");
  }
  if (!Number.isFinite(next.minCaseAgeDays) || next.minCaseAgeDays < 0) {
    throw new Error("Minimum case age must be 0 or more days.");
  }

  const admin = requireAdmin();
  const value = {
    enabled: next.enabled,
    checkpoint_days: Math.round(next.checkpointDays),
    min_case_age_days: Math.round(next.minCaseAgeDays),
    excluded_attorney_contact_ids: [...new Set(next.excludedAttorneyContactIds.filter(Boolean))],
  };
  const { error } = await admin.from("case_tracker_settings").upsert(
    {
      key: SETTINGS_KEY,
      value,
      description:
        "Client Contact gap SMS sequence: checkpoint days, min case age, attorney exclusions.",
    },
    { onConflict: "key" },
  );
  if (error) throw new Error(error.message);
  return normalizeContactGapSettings(value);
}

export async function updateContactGapScript(input: {
  step: number;
  enabled?: boolean;
  messageEn?: string;
  messageEs?: string;
  youtubeUrlEn?: string | null;
  youtubeUrlEs?: string | null;
}): Promise<ContactGapScript> {
  if (input.step < 1 || input.step > CONTACT_GAP_SCRIPT_COUNT) {
    throw new Error(`Step must be between 1 and ${CONTACT_GAP_SCRIPT_COUNT}.`);
  }
  const admin = requireAdmin();
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.enabled !== undefined) patch.enabled = input.enabled;
  if (input.messageEn !== undefined) patch.message_en = input.messageEn.trim();
  if (input.messageEs !== undefined) patch.message_es = input.messageEs.trim();
  if (input.youtubeUrlEn !== undefined) patch.youtube_url_en = input.youtubeUrlEn?.trim() || null;
  if (input.youtubeUrlEs !== undefined) patch.youtube_url_es = input.youtubeUrlEs?.trim() || null;

  const { data, error } = await admin
    .from("sms_contact_gap_scripts")
    .update(patch)
    .eq("step", input.step)
    .select("step, enabled, message_en, message_es, youtube_url_en, youtube_url_es")
    .single();
  if (error) throw new Error(error.message);
  const row = data as ScriptRow;
  return {
    step: row.step,
    enabled: row.enabled,
    messageEn: row.message_en,
    messageEs: row.message_es,
    youtubeUrlEn: row.youtube_url_en,
    youtubeUrlEs: row.youtube_url_es,
  };
}
