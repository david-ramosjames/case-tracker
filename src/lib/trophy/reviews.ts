import { asYmdPrefix } from "@/lib/performance/weeks";
import type { TrophyFiveStarReview } from "./repository";
import type { Frame } from "./snapshots";

type Settlement = {
  result: { settlementDate?: string | null };
  disbursements: { settlementDate?: string | null }[];
};

function day(value?: string | null) {
  const date = asYmdPrefix(value);
  if (!date) return;
  const parsed = new Date(date + "T12:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : undefined;
}

// Match the settlement source used in Performance. Review dates have no time of day,
// so a review on the settlement date cannot establish that it came afterwards.
export function afterSettlement(tracker: Settlement, reviewedOn: string | null) {
  const settled = day(tracker.result.settlementDate) ?? tracker.disbursements.map(p => day(p.settlementDate)).find(Boolean);
  const reviewed = day(reviewedOn);
  return !!settled && !!reviewed && reviewed > settled;
}

// Freeze the same recipients in the review snapshot for publication and later corrections.
export function reviewRecipients(ids: readonly string[], closingId: string | undefined, qualifies: boolean) {
  const credits = new Set(ids);
  if (closingId) {
    if (qualifies) credits.add(closingId);
    else credits.delete(closingId);
  }
  return [...credits];
}

type Review = {
  platform: string;
  url?: string;
  contactIds: string[];
  note?: string | null;
};

// The trophy review table has just one free-text field. Keep a versioned snapshot
// there until dedicated attribution columns are available. Never infer old credits
// by joining today's case team. Plain pre-snapshot notes remain editable.
const prefix = "rjl-trophy-review/v1:";
export function encodeReview({ platform, url, contactIds, note }: Review) {
  return prefix + JSON.stringify({ platform, url, contactIds: [...new Set(contactIds)], note: note ?? null });
}

export function decodeReview(raw: string | null) {
  if (raw?.startsWith(prefix)) {
    try {
      const data = JSON.parse(raw.slice(prefix.length));
      if (Array.isArray(data.contactIds) && data.contactIds.every((id: unknown) => typeof id === "string")) {
        return {
          platform: String(data.platform ?? "Google"), contactIds: data.contactIds as string[],
          url: data.url ? String(data.url) : undefined, note: data.note == null ? null : String(data.note),
        };
      }
    } catch { /* Treat malformed or older notes as plain text. */ }
  }
  return { note: raw };
}

export function reviewCount(rows: { id: string; contactIds?: string[] }[] | undefined, personId?: string) {
  if (!rows) return undefined;
  const unique = new Map(rows.map((row) => [row.id, row]));
  if (!personId) return unique.size;
  let count = 0;
  for (const row of unique.values()) {
    if (!row.contactIds) return undefined;
    if (row.contactIds.includes(personId)) count++;
  }
  return count;
}

type LoggedReview = Pick<TrophyFiveStarReview, "id" | "assignedAt" | "caseId" | "reviewedOn" | "contactIds">;

// Recheck settlement dates on open weeks and at close, even if a date was entered
// after the review. Editing another review or Spotlight must not re-score a closed
// week against today's case data. Store only the decision for each review revision.
export function applyReviewCredits(frame: Frame, rows: LoggedReview[], cases?: ReadonlyMap<string, { tracker: Settlement }>) {
  frame.firm.values.reviews = reviewCount(rows);
  for (const [id, seat] of Object.entries(frame.staff)) {
    if (!seat.week.handlesDisbursements) {
      seat.week.values.reviews = reviewCount(rows, id);
      continue;
    }
    const decisions: NonNullable<Frame["closingReviews"]> = {};
    for (const row of rows) {
      const previous = frame.closingReviews?.[row.id];
      const record = row.caseId && cases?.get(row.caseId);
      const counts = cases ? !!record && afterSettlement(record.tracker, row.reviewedOn)
        : previous?.assignedAt === row.assignedAt ? previous.counts : !!row.contactIds?.includes(id);
      decisions[row.id] = { assignedAt: row.assignedAt, counts };
    }
    frame.closingReviews = rows.length ? decisions : undefined;
    seat.week.values.reviews = Object.values(decisions).filter(d => d.counts).length;
  }
}
