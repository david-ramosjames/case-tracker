import { createPerformanceClient } from "@/lib/performance/db";
import { type PerformanceDeliverableType } from "@/lib/performance/types";

export type ProgressDismissalInput = {
  personId: string;
  candidateId: string;
  role?: "attorney" | "paralegal" | null;
  caseId?: string | null;
  caseNumber?: string | null;
  clientName?: string | null;
  deliverableType?: PerformanceDeliverableType | null;
  docketEventId?: string | null;
  stageSuggestionId?: string | null;
  reason?: string | null;
  dismissedBy?: string | null;
};

export type ProgressDismissalSets = {
  candidateIds: Set<string>;
  docketEventIds: Set<string>;
  /** Earliest dismissed_at (ISO) per DocketFlow event id. */
  docketDismissedAt: Map<string, string>;
};

/** Extra candidate ids that should also stay hidden for a docket-backed dismiss. */
export function docketDismissalAliases(docketEventId: string | null | undefined): string[] {
  const id = docketEventId?.trim();
  if (!id) return [];
  return [
    `docket:${id}`,
    `lit-scheduled:${id}`,
    `lit-completed:${id}`,
    `aso-scheduled:${id}`,
    `aso-completed:${id}`,
  ];
}

export async function listProgressDismissalsForPerson(personId: string): Promise<ProgressDismissalSets> {
  const client = await createPerformanceClient();
  const { data, error } = await client
    .from("performance_progress_dismissals")
    .select("candidate_id, docket_event_id, dismissed_at")
    .eq("person_id", personId);
  if (error) throw error;

  const candidateIds = new Set<string>();
  const docketEventIds = new Set<string>();
  const docketDismissedAt = new Map<string, string>();
  for (const row of data ?? []) {
    const candidateId = typeof row.candidate_id === "string" ? row.candidate_id : "";
    if (candidateId) candidateIds.add(candidateId);
    const docketEventId = typeof row.docket_event_id === "string" ? row.docket_event_id : "";
    const dismissedAt = typeof row.dismissed_at === "string" ? row.dismissed_at : "";
    if (docketEventId) {
      docketEventIds.add(docketEventId);
      for (const alias of docketDismissalAliases(docketEventId)) candidateIds.add(alias);
      if (dismissedAt) {
        const prev = docketDismissedAt.get(docketEventId);
        if (!prev || dismissedAt < prev) docketDismissedAt.set(docketEventId, dismissedAt);
      }
    }
  }
  return { candidateIds, docketEventIds, docketDismissedAt };
}

/** Persist a UI dismissal in performance_progress_dismissals (source rows stay intact). */
export async function recordProgressDismissal(input: ProgressDismissalInput) {
  const client = await createPerformanceClient();
  const candidateIds = new Set<string>([input.candidateId.trim()]);
  for (const alias of docketDismissalAliases(input.docketEventId)) candidateIds.add(alias);

  const rows = [...candidateIds].map((candidateId) => ({
    person_id: input.personId,
    candidate_id: candidateId,
    role: input.role ?? null,
    case_id: input.caseId ?? null,
    docket_event_id: input.docketEventId ?? null,
    stage_suggestion_id: input.stageSuggestionId ?? null,
    reason: input.reason ?? null,
    dismissed_by: input.dismissedBy ?? null,
    dismissed_at: new Date().toISOString(),
  }));

  const { error } = await client.from("performance_progress_dismissals").upsert(rows, {
    onConflict: "person_id,candidate_id",
  });
  if (error) throw error;
  return { ok: true as const, candidateIds: [...candidateIds] };
}
