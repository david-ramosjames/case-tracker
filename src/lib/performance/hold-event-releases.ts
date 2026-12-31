import { createPerformanceClient } from "@/lib/performance/db";
import { titleLooksLikeHold } from "@/lib/performance/hold-events";
import { asDateText, asYmdPrefix } from "@/lib/performance/weeks";
import { type DocketFlowScheduledEvent } from "@/lib/types";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { mapCaseEventRows } from "@/lib/docketflow/case-events";

type HoldRow = {
  docket_event_id: string;
  case_id: string | null;
  released_at: string | null;
};

/**
 * Remember HOLD calendar events, and when one is later edited off HOLD,
 * return the edit day to use as the Schedule Lit completion date.
 */
export async function observeHoldEventReleases(input: {
  caseIds: string[];
  events: DocketFlowScheduledEvent[];
}): Promise<{ releaseDayByEventId: Record<string, string>; events: DocketFlowScheduledEvent[] }> {
  const empty = { releaseDayByEventId: {} as Record<string, string>, events: [] as DocketFlowScheduledEvent[] };
  if (input.caseIds.length === 0) return empty;
  try {
    const client = await createPerformanceClient();
    const { data, error } = await client
      .from("performance_hold_event_releases")
      .select("docket_event_id, case_id, released_at")
      .in("case_id", input.caseIds);
    if (error) return empty;
    const stored = new Map((data ?? []).map((row) => [String(row.docket_event_id), row as HoldRow]));

    const byId = new Map(input.events.map((event) => [event.id, event]));
    const missing = [...stored.keys()].filter((id) => !byId.has(id));
    const fetched = missing.length ? await loadEventsByIds(missing) : [];
    for (const event of fetched) byId.set(event.id, event);

    const nowIso = new Date().toISOString();
    for (const event of byId.values()) {
      if (!titleLooksLikeHold(event.title)) continue;
      if (stored.has(event.id)) continue;
      const { error: insertError } = await client.from("performance_hold_event_releases").upsert(
        {
          docket_event_id: event.id,
          case_id: event.caseId,
          first_seen_hold_at: nowIso,
          updated_at: nowIso,
        },
        { onConflict: "docket_event_id", ignoreDuplicates: true },
      );
      if (!insertError) {
        stored.set(event.id, { docket_event_id: event.id, case_id: event.caseId, released_at: null });
      }
    }

    const releaseDayByEventId: Record<string, string> = {};
    for (const row of stored.values()) {
      const event = byId.get(row.docket_event_id);
      if (row.released_at) {
        const day = asYmdPrefix(row.released_at);
        if (day) releaseDayByEventId[row.docket_event_id] = day;
        continue;
      }
      if (!event || titleLooksLikeHold(event.title)) continue;
      const editedAt = event.updatedAt || nowIso;
      const { error: releaseError } = await client
        .from("performance_hold_event_releases")
        .update({ released_at: editedAt, updated_at: nowIso })
        .eq("docket_event_id", row.docket_event_id)
        .is("released_at", null);
      if (releaseError) continue;
      const day = asYmdPrefix(editedAt);
      if (day) releaseDayByEventId[row.docket_event_id] = day;
    }

    return { releaseDayByEventId, events: fetched };
  } catch {
    return empty;
  }
}

async function loadEventsByIds(ids: string[]): Promise<DocketFlowScheduledEvent[]> {
  const admin = createSupabaseAdminClient();
  if (!admin || ids.length === 0) return [];
  const { data, error } = await admin
    .from("case_events")
    .select(
      "id, case_id, title, date, deadline_end_date, start_date_time, end_date_time, category, event_kind, schedule_kind, included, completed, calendar_origin, created_at, updated_at, extra_internal_contact_ids",
    )
    .in("id", ids);
  if (error) return [];
  return mapCaseEventRows((data ?? []) as Parameters<typeof mapCaseEventRows>[0]);
}

export function holdReleaseDay(value: string | null | undefined) {
  return asYmdPrefix(asDateText(value));
}
