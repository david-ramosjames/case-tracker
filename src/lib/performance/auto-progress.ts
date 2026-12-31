import { isExcludedDiscoveryCredit } from "@/lib/performance/discovery-rules";
import { getDocketFlowCaseUrl } from "@/lib/docketflow/links";
import {
  releasedHoldDocketEventIds,
  titleLooksLikeHold,
  titleLooksLikePretrial,
} from "@/lib/performance/hold-events";
import { docketDismissalAliases } from "@/lib/performance/docket-dismissal-aliases";
import { asYmdPrefix, weekEndFromStart, weekStartMondayCt } from "@/lib/performance/weeks";
import {
  type PerformanceCommitment,
  type PerformanceDeliverable,
  type PerformanceDeliverableType,
} from "@/lib/performance/types";
import { classifyStageSuggestionTiming } from "@/lib/stage-suggestion-timing";
import { normalizeDiscoveryText } from "@/lib/performance/discovery-text";
import { demandNotesText, demandPartyKey, demandSignalCoveredByDone } from "@/lib/performance/demand-credit";
import { coveringAttorneyForLitEvent } from "@/lib/performance/lit-event-credit";
import { type CaseRecord, type DocketFlowScheduledEvent, type StageSuggestion } from "@/lib/types";

import { currentSignals, workDay } from "./live-work";

export type AutoProgressKind =
  | "lit_completed"
  | "lit_scheduled"
  | "aso_scheduled"
  | "aso_completed"
  | "settlement"
  | "disbursement"
  | "demand_sent"
  | "lawsuit_filed"
  | "discovery_responses"
  | "disengagement";

export type AutoProgressEvidenceSource = "slack" | "docketflow" | "case_tracker";

export type AutoProgressTiming = "completed" | "upcoming";

export type AutoProgressCandidate = {
  id: string;
  kind: AutoProgressKind;
  deliverableType: PerformanceDeliverableType;
  caseId: string;
  caseNumber: string;
  clientName: string;
  label: string;
  /** Date credit is attributed to (Slack signal day, DF create day, or event day). */
  signalDate: string;
  /**
   * For lit scheduling confirms: the calendar date the event will take place
   * (distinct from signalDate, which is when it was put on the calendar).
   */
  eventDate?: string | null;
  requiresVerification: boolean;
  /**
   * Slack stage timing. Upcoming = drafted/early signal — show in the panel
   * but do not offer Confirm complete. Default completed for non-Slack items.
   */
  timing: AutoProgressTiming;
  /** Matched planned/in-progress deliverable when available. */
  deliverableId: string | null;
  docketEventId: string | null;
  stageSuggestionId: string | null;
  attorneyUserId: string | null;
  assigneeUserId: string | null;
  reason: string;
  /** Short evidence line (Slack excerpt, calendar title, etc.). */
  evidenceExcerpt: string | null;
  /** Link to Slack post, DocketFlow case, or Case Tracker case. */
  evidenceUrl: string | null;
  evidenceSource: AutoProgressEvidenceSource | null;
};

/** True when the Weekly goal progress row should offer Confirm complete. */
export function isConfirmableAutoProgress(
  candidate: Pick<AutoProgressCandidate, "requiresVerification" | "timing">,
) {
  return Boolean(candidate.requiresVerification) || candidate.timing === "completed";
}

/** Confirmable rows first, then by signal date (soonest first). */
export function compareAutoProgressForDisplay(a: AutoProgressCandidate, b: AutoProgressCandidate) {
  const aConfirm = isConfirmableAutoProgress(a) ? 0 : 1;
  const bConfirm = isConfirmableAutoProgress(b) ? 0 : 1;
  if (aConfirm !== bConfirm) return aConfirm - bConfirm;
  return (a.signalDate || "").localeCompare(b.signalDate || "");
}

function evidenceFromSuggestion(suggestion: StageSuggestion): Pick<
  AutoProgressCandidate,
  "evidenceExcerpt" | "evidenceUrl" | "evidenceSource"
> {
  const excerpt = suggestion.excerpt?.trim() || null;
  if (suggestion.sourceUrl) {
    return { evidenceExcerpt: excerpt, evidenceUrl: suggestion.sourceUrl, evidenceSource: "slack" };
  }
  return { evidenceExcerpt: excerpt, evidenceUrl: null, evidenceSource: excerpt ? "slack" : null };
}

/** Title for early Slack signals — stage intent, not the chat excerpt. */
function earlyStageSignalLabel(suggestion: StageSuggestion, fallback: string) {
  const pulse = suggestion.metadata?.pulse_label?.toString().trim();
  if (pulse) return pulse;
  return fallback;
}

function evidenceFromDocket(input: {
  caseId: string;
  event: DocketFlowScheduledEvent;
  createdOrEventDay: string;
}): Pick<AutoProgressCandidate, "evidenceExcerpt" | "evidenceUrl" | "evidenceSource"> {
  const title = input.event.title?.trim() || "Litigation calendar event";
  return {
    evidenceExcerpt: `${title} · ${input.createdOrEventDay}`,
    evidenceUrl: getDocketFlowCaseUrl(input.caseId),
    evidenceSource: "docketflow",
  };
}

function evidenceFromCaseTracker(caseId: string, excerpt: string): Pick<
  AutoProgressCandidate,
  "evidenceExcerpt" | "evidenceUrl" | "evidenceSource"
> {
  return {
    evidenceExcerpt: excerpt,
    evidenceUrl: `/cases/${caseId}`,
    evidenceSource: "case_tracker",
  };
}

export type AutoCompleteAction = {
  deliverableId: string;
  completedAt: string;
  kind: "settlement" | "disbursement" | "lit_scheduled" | "aso_scheduled";
  caseNumber: string;
  label: string;
  /** When set, stamp the DF event onto the deliverable before completing. */
  docketEventId?: string | null;
  /**
   * Standalone "no matching plan" credit already recorded for this DF event.
   * Cancel it when the plan item is completed so the scheduling counts once.
   */
  replaceDeliverableId?: string | null;
};

const LIT_COMPLETED_TYPES: PerformanceDeliverableType[] = [
  "deposition",
  "mediation",
  "hearing",
  "hearing_trial",
];

function editDistance(a: string, b: string) {
  const prev = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const nextDiagonal = prev[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diagonal + cost);
      diagonal = nextDiagonal;
    }
  }
  return prev[b.length]!;
}

/**
 * Calendar titles sometimes misspell deposition ("Depostion", "Depoition").
 * Exact depo/deposition still match; nearby spellings count when they start with dep
 * and are at most 2 edits from deposition or depositions. deposit/deponent stay out.
 */
export function wordLooksLikeDeposition(raw: string) {
  const word = raw.toLowerCase();
  if (word === "depo" || word === "depos" || word === "deposition" || word === "depositions") return true;
  if (word.length < 7 || word.length > 12 || !word.startsWith("dep")) return false;
  return editDistance(word, "deposition") <= 2 || editDistance(word, "depositions") <= 2;
}

export function titleLooksLikeDeposition(text: string | null | undefined) {
  const words = (text ?? "").toLowerCase().match(/[a-z]+/g) ?? [];
  return words.some((word) => wordLooksLikeDeposition(word));
}

/**
 * Schedule Lit Event Type key (hearing_type): deposition | mediation | hearing | trial.
 * Used to match DF creates to the correct open plan row on a case.
 */
export function classifyLitEventKind(
  title: string | null | undefined,
  eventKind?: string | null,
): "deposition" | "mediation" | "hearing" | "trial" | null {
  const hay = `${title ?? ""} ${eventKind ?? ""}`.toLowerCase();
  if (titleLooksLikeDeposition(hay) || hay.includes("depo")) return "deposition";
  if (hay.includes("mediat")) return "mediation";
  if (/\b(jury\s+)?(bench\s+)?trial\b/.test(hay) && !/\b(deadline|notice|motion|expert|limine|exchange)\b/.test(hay)) {
    return "trial";
  }
  if (hay.includes("hearing") || hay.includes("pretrial") || hay.includes("arbitration")) {
    return "hearing";
  }
  return null;
}

export function classifyLitDeliverableType(
  title: string | null | undefined,
  eventKind?: string | null,
): PerformanceDeliverableType {
  const kind = classifyLitEventKind(title, eventKind);
  if (kind === "deposition") return "deposition";
  if (kind === "mediation") return "mediation";
  if (kind === "trial") return "hearing_trial";
  if (kind === "hearing") return "hearing";
  return "hearing";
}

/** Normalize titles so multi-day / alternate-date DF rows with the same name group together. */
function normalizeLitTitle(title: string | null | undefined) {
  return (title ?? "")
    .toLowerCase()
    .replace(/[\s\-–—:]+/g, " ")
    .trim();
}

function litEventDay(event: Pick<DocketFlowScheduledEvent, "date" | "startDateTime">) {
  return asYmdPrefix(event.date) || asYmdPrefix(event.startDateTime) || "";
}

function ymdToUtcDay(ymd: string) {
  const [y, m, d] = ymd.split("-").map(Number);
  return Date.UTC(y!, (m ?? 1) - 1, d ?? 1) / 86_400_000;
}

/**
 * DocketFlow stores one calendar row per day of a multi-day trial (and one per alternate
 * HOLD date). Group rows of the same event so it is counted once: same case + same title,
 * on consecutive days (Fri→Mon counts as consecutive). HOLD placeholders group by title alone.
 * Pass events for a single case.
 */
export function groupLitEventsPerEvent(
  events: DocketFlowScheduledEvent[],
): DocketFlowScheduledEvent[][] {
  const byTitle = new Map<string, DocketFlowScheduledEvent[]>();
  for (const event of events) {
    const key = normalizeLitTitle(event.title);
    const list = byTitle.get(key);
    if (list) list.push(event);
    else byTitle.set(key, [event]);
  }

  const groups: DocketFlowScheduledEvent[][] = [];
  for (const list of byTitle.values()) {
    const sorted = [...list].sort(
      (a, b) => litEventDay(a).localeCompare(litEventDay(b)) || a.id.localeCompare(b.id),
    );
    if (titleLooksLikeHold(sorted[0]?.title)) {
      groups.push(sorted);
      continue;
    }
    let current: DocketFlowScheduledEvent[] = [];
    let prevDay = "";
    for (const event of sorted) {
      const day = litEventDay(event);
      let consecutive = false;
      if (current.length > 0 && day && prevDay) {
        const gap = ymdToUtcDay(day) - ymdToUtcDay(prevDay);
        const prevDow = new Date(`${prevDay}T12:00:00Z`).getUTCDay();
        consecutive = gap <= 1 || (prevDow === 5 && gap <= 3);
      }
      if (current.length > 0 && !consecutive) {
        groups.push(current);
        current = [];
      }
      current.push(event);
      prevDay = day;
    }
    if (current.length > 0) groups.push(current);
  }
  return groups;
}

/** Titles that are deadlines / filings around a lit event — not the appearance itself. */
const LIT_PERIPHERAL_TITLE_RE =
  /\b(deadline|due date|notice|motion|limine|reminder|exchange of|expert witness|file\b|filing|discovery|disclosure|subpoena|continuance|exhibit|designation|proposal for|pre-?trial order|witness list|jury charge|charge conference)\b/i;

/** Title clearly is the attendance event. */
const LIT_MAIN_EVENT_TITLE_RE =
  /\b((jury|bench)\s+)?trial\b|\bmediation\b|\bhearing\b|\barbitration\b/i;

function titleLooksLikeMainLitEvent(title: string) {
  return titleLooksLikeDeposition(title) || LIT_MAIN_EVENT_TITLE_RE.test(title);
}

/**
 * True for the litigation appearance itself (depo / mediation / hearing / trial),
 * not surrounding deadlines, reminders, notices, or motion filings.
 *
 * Used for both attorney attendance credit and paralegal "scheduled" credit —
 * reminders/deadlines never count as having scheduled or held a lit event.
 */
export function isLitigationAttendanceEvent(
  event: Pick<DocketFlowScheduledEvent, "title" | "eventKind" | "category" | "scheduleKind">,
) {
  const title = (event.title ?? "").trim();
  const kind = (event.eventKind ?? "").trim().toLowerCase();
  const category = (event.category ?? "").trim().toLowerCase();
  const hay = `${title} ${kind} ${category}`;

  // Pre-trial conferences are not litigation appearances (no scheduled / completed credit).
  if (titleLooksLikePretrial(title)) return false;

  // "Complete mediation" / mediation_completion rows are deadlines to finish a mediation,
  // not the mediation itself — never a scheduled or completed event.
  if (/^\s*complete\b/i.test(title) || /_completion$/.test(kind)) return false;

  // DocketFlow often stores real depos/hearings as schedule_kind=deadline. Keep those when
  // the title itself is clearly the appearance; still drop true deadline/reminder rows.
  if (event.scheduleKind === "deadline") {
    if (!titleLooksLikeMainLitEvent(title)) return false;
    if (/\b(deadline|reminder|notice|due date|motion|file|filing|exchange|expert)\b/i.test(title)) {
      return false;
    }
  }

  if (!titleLooksLikeDeposition(hay) && !/\b(mediat(?:ion)?|hearing|trial|arbitration)\b/i.test(hay)) return false;
  if (/\b(deadline|reminder|notice|task)\b/.test(kind)) return false;

  // Reminder / announce-ready calendar rows sometimes land as meetings — still not the appearance.
  if (/\breminder\b/i.test(title)) return false;
  if (/\bannounce\s+ready\b/i.test(title)) return false;
  // Prep blocks are adjacent work, not the mediation/hearing itself.
  if (
    /\bprep\b/i.test(title) &&
    (titleLooksLikeDeposition(title) || /\b(mediation|hearing|trial)\b/i.test(title))
  ) {
    return false;
  }

  if (title && LIT_PERIPHERAL_TITLE_RE.test(title)) {
    // Keep only when the title itself is the main event (e.g. "Jury Trial", "Plaintiff Deposition").
    if (!titleLooksLikeMainLitEvent(title)) return false;
    // "Trial — File motions in limine" / "Trial deadline" still peripheral.
    if (/\b(file|deadline|motion|notice|exchange|expert)\b/i.test(title)) return false;
  }

  return true;
}

/** @deprecated Prefer isLitigationAttendanceEvent — kept for older call sites. */
export function isLitigationCalendarEvent(
  event: Pick<DocketFlowScheduledEvent, "title" | "eventKind" | "category" | "scheduleKind">,
) {
  return isLitigationAttendanceEvent(event);
}

const ASO_TITLE_RE =
  /\b(aso|a\.s\.o\.|agreed\s+scheduling(\s+order)?|scheduling\s+order|docket\s+control\s+order|\bdco\b)\b/i;

/**
 * DocketFlow calendar rows for Agreed Scheduling Orders / DCOs.
 * Separate from attendance lit — these are filing/deadline work items.
 */
export function isAsoCalendarEvent(
  event: Pick<DocketFlowScheduledEvent, "title" | "eventKind" | "category" | "scheduleKind">,
) {
  const title = (event.title ?? "").trim();
  const kind = (event.eventKind ?? "").trim();
  const category = (event.category ?? "").trim();
  const hay = `${title} ${kind} ${category}`;
  if (!ASO_TITLE_RE.test(hay)) return false;
  if (/\breminder\b/i.test(title) || /\breminder\b/i.test(kind)) return false;
  if (/\bannounce\s+ready\b/i.test(title)) return false;
  return true;
}

function inWeek(day: string | null | undefined, weekStart: string) {
  const ymd = asYmdPrefix(day);
  if (!ymd) return false;
  return ymd >= weekStart && ymd <= weekEndFromStart(weekStart);
}

/** Inclusive window from signalSince (or weekStart) through the end of weekStart. */
function inSignalWindow(
  day: string | null | undefined,
  weekStart: string,
  signalSince?: string | null,
) {
  const ymd = asYmdPrefix(day);
  if (!ymd) return false;
  const since = asYmdPrefix(signalSince) || weekStart;
  return ymd >= since && ymd <= weekEndFromStart(weekStart);
}

function openPlannedItems(deliverables: PerformanceDeliverable[]) {
  // Include both This Week (committed) and In progress (backlog) so DF creates
  // can match Schedule Lit Event tasks that haven't been committed this week yet.
  return deliverables.filter((d) => d.workflowStatus === "committed" || d.workflowStatus === "backlog");
}

/** Tokens too generic to identify which Schedule Lit row a DF title belongs to. */
const LIT_MATCH_STOPWORDS = new Set([
  "depo",
  "deposition",
  "mediation",
  "hearing",
  "trial",
  "the",
  "and",
  "for",
  "via",
  "zoom",
  "hold",
  "new",
  "deadline",
  "provided",
  "respond",
  "pending",
  "from",
  "with",
  "date",
  "dates",
  "sent",
  "email",
  "avail",
  "availability",
  "subpoena",
  "corp",
  "rep",
  "representative",
]);

/** DocketFlow titles abbreviate parties ("P-", "Def Owner"); plan rows spell them out. */
function expandLitAliases(text: string): string {
  return text
    .replace(/\bp[\s\-–]+/gi, " plaintiff ")
    .replace(/\b(plaintiffs?|pltfs?|plfs?)\b/gi, " plaintiff ")
    .replace(/\b(defendants?|defs?)\b/gi, " defendant ")
    .replace(/\bd[\s\-–]+(?=[a-z])/gi, " defendant ");
}

function significantLitTokens(text: string | null | undefined): Set<string> {
  const tokens = expandLitAliases(text ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !LIT_MATCH_STOPWORDS.has(t) && !wordLooksLikeDeposition(t));
  return new Set(tokens);
}

function litPlanText(d: PerformanceDeliverable) {
  return [d.documentLabel, d.notes, d.identityLabel, d.litPersonName].filter(Boolean).join(" ");
}

/** Plaintiff vs defendant side, when the wording makes it clear. */
function litPartySide(text: string | null | undefined): "plaintiff" | "defendant" | null {
  const tokens = significantLitTokens(text);
  const plaintiff = tokens.has("plaintiff");
  const defendant = tokens.has("defendant");
  if (plaintiff && !defendant) return "plaintiff";
  if (defendant && !plaintiff) return "defendant";
  return null;
}

function scheduleLitTitleOverlap(d: PerformanceDeliverable, eventTitle: string): number {
  const planTokens = significantLitTokens(litPlanText(d));
  const eventTokens = significantLitTokens(eventTitle);
  let score = 0;
  for (const token of planTokens) {
    if (eventTokens.has(token)) score += 1;
  }
  return score;
}

/**
 * When several same-kind plan rows are open and titles don't uniquely overlap, match by
 * party side if exactly one open row is on that side (e.g. the only plaintiff depo).
 */
function matchScheduleLitByPartySide(
  pool: PerformanceDeliverable[],
  eventTitle: string,
): PerformanceDeliverable | null {
  const side = litPartySide(eventTitle);
  if (!side) return null;
  const sameSide = pool.filter((d) => litPartySide(litPlanText(d)) === side);
  return sameSide.length === 1 ? sameSide[0]! : null;
}

function matchDeliverable(input: {
  open: PerformanceDeliverable[];
  caseId: string | null;
  caseNumber: string;
  types: PerformanceDeliverableType[];
  personId: string;
  role: "attorney" | "paralegal";
  docketEventId?: string | null;
  /** Skip deliverables already claimed this sync (avoids one plan item matching many DF creates). */
  excludeIds?: Set<string>;
  /**
   * When matching Schedule Lit Event, prefer this hearing_type (deposition/mediation/hearing/trial).
   * Prevents a Trial DF create from auto-completing an open Mediation on the same case.
   */
  litEventKind?: string | null;
  /** DF event title — required to disambiguate multiple open same-kind Schedule Lit rows. */
  eventTitle?: string | null;
}) {
  const personMatch = (d: PerformanceDeliverable) =>
    input.role === "attorney" ? d.attorneyUserId === input.personId : d.assigneeUserId === input.personId;
  const available = (d: PerformanceDeliverable) =>
    !input.excludeIds?.has(d.id) && personMatch(d) && input.types.includes(d.deliverableType);

  if (input.docketEventId) {
    const byEvent = input.open.find(
      (d) =>
        available(d) &&
        (d.docketEventId === input.docketEventId || d.identityKey === `docket:${input.docketEventId}`),
    );
    if (byEvent) return byEvent;
  }

  const caseMatches = input.open.filter(
    (d) =>
      available(d) &&
      ((input.caseId && d.caseId === input.caseId) ||
        d.caseNumber.toLowerCase() === input.caseNumber.toLowerCase()),
  );
  if (caseMatches.length === 0) return null;

  const wantKind = input.litEventKind?.trim().toLowerCase() || null;
  const matchingScheduleLit =
    wantKind && input.types.includes("lit_event_scheduled") && input.types.length === 1;
  if (matchingScheduleLit) {
    const kindMatches = caseMatches.filter(
      (d) => (d.hearingType ?? "").trim().toLowerCase() === wantKind,
    );
    // Only fall back to rows with no Type set — never a differently typed Schedule Lit.
    const pool =
      kindMatches.length > 0
        ? kindMatches
        : caseMatches.filter((d) => !(d.hearingType ?? "").trim());
    if (pool.length === 0) return null;
    // One open item of this kind — safe to auto-link (Trial vs Mediation already filtered).
    // A plaintiff deposition must not complete the only open defendant depo plan row.
    if (pool.length === 1) {
      const only = pool[0]!;
      const planSide = litPartySide(litPlanText(only));
      const eventSide = litPartySide(input.eventTitle);
      if (planSide && eventSide && planSide !== eventSide) return null;
      return only;
    }
    // Multiple depos/mediations on the same case: only auto-complete when the DF title
    // uniquely overlaps a plan row (e.g. "Juan Mora"). Never grab the first row.
    const eventTitle = input.eventTitle?.trim() || "";
    if (!eventTitle) return null;
    const ranked = pool
      .map((d) => ({ d, score: scheduleLitTitleOverlap(d, eventTitle) }))
      .sort((a, b) => b.score - a.score);
    const uniqueTitle =
      ranked[0] &&
      ranked[0].score > 0 &&
      !(ranked[1] && ranked[1].score === ranked[0].score);
    if (uniqueTitle) return ranked[0]!.d;
    return matchScheduleLitByPartySide(pool, eventTitle);
  }

  return caseMatches[0] ?? null;
}

function weekOfYmd(value: unknown): string | null {
  const ymd = asYmdPrefix(value);
  return ymd ? weekStartMondayCt(new Date(`${ymd}T18:00:00.000Z`)) : null;
}

/**
 * A done Schedule Lit Event row that isn't tied to any matching DocketFlow event (imported from
 * the goals sheet, or linked to a different kind of event) still accounts for ONE event of the
 * same kind created that same week. Returns the indexes of `groups` it already covers, so the
 * same scheduling is never offered for Confirm a second time.
 */
function groupsAlreadyCreditedByDoneRows(input: {
  groups: DocketFlowScheduledEvent[][];
  deliverables: PerformanceDeliverable[];
  caseId: string | null;
  caseNumber: string;
}): Set<number> {
  const consumed = new Set<number>();
  const kindOfGroup = (g: DocketFlowScheduledEvent[]) => classifyLitEventKind(g[0]?.title, g[0]?.eventKind);
  const groupIndexByEventId = new Map<string, number>();
  input.groups.forEach((g, i) => g.forEach((e) => groupIndexByEventId.set(e.id, i)));

  const doneRows = input.deliverables.filter(
    (d) =>
      d.workflowStatus === "done" &&
      d.deliverableType === "lit_event_scheduled" &&
      ((input.caseId && d.caseId === input.caseId) ||
        d.caseNumber.toLowerCase() === input.caseNumber.toLowerCase()),
  );
  for (const d of doneRows) {
    const rowKind = (d.hearingType ?? "").trim().toLowerCase();
    const doneWeek = weekOfYmd(d.completedAt);
    if (!rowKind || !doneWeek) continue;
    const linkedId =
      d.docketEventId ?? (d.identityKey?.startsWith("docket:") ? d.identityKey.slice("docket:".length) : null);
    const linkedIndex = linkedId ? groupIndexByEventId.get(linkedId) : undefined;
    // Properly linked to an event of the same kind: the docket:<id> key already handles it.
    if (linkedIndex !== undefined) {
      const linkedKind = kindOfGroup(input.groups[linkedIndex]);
      if (!linkedKind || linkedKind === rowKind) continue;
    }
    // Linked event is gone: it can only have credited a same-kind event that already
    // existed when this row was completed. A later create is a new scheduling.
    const completedDay = asYmdPrefix(d.completedAt);
    const linkedEventMissing = Boolean(linkedId) && linkedIndex === undefined;
    const index = input.groups.findIndex((g, i) => {
      if (consumed.has(i) || titleLooksLikeHold(g[0]?.title)) return false;
      if (kindOfGroup(g) !== rowKind) return false;
      const createdDay = asYmdPrefix(g.map((e) => e.createdAt).find(Boolean));
      if (weekOfYmd(createdDay) !== doneWeek) return false;
      if (linkedEventMissing && completedDay && createdDay && createdDay > completedDay) return false;
      return true;
    });
    if (index >= 0) consumed.add(index);
  }
  return consumed;
}

function settlementDateFor(record: CaseRecord) {
  return (
    record.tracker.result.settlementDate ??
    record.tracker.disbursements.find((d) => d.settlementDate)?.settlementDate ??
    null
  );
}

function disbursementDatesFor(record: CaseRecord) {
  const dates = record.tracker.disbursements
    .map((d) => d.disburseDate)
    .filter((d): d is string => Boolean(d));
  if (dates.length > 0) return [...new Set(dates)];
  if (record.tracker.result.disburseDate) return [record.tracker.result.disburseDate];
  return [];
}

/** Idempotency key so Case Tracker settlement/disbursement sync does not recreate rows. */
export function closingSignalDoneKey(
  type: "settlement" | "disbursement",
  caseId: string | null | undefined,
  day: string | null | undefined,
) {
  const ymd = asYmdPrefix(day);
  if (!caseId || !ymd) return null;
  return `${type}:${caseId}:${ymd}`;
}

/** Build confirmation queue + system auto-complete actions for a person's planned work. */
export function buildAutoProgress(input: {
  role: "attorney" | "paralegal";
  personId: string;
  weekStart: string;
  /**
   * Include signals from this Monday through the current week so unconfirmed /
   * undismissed Weekly goal progress stays on the main board across week rolls.
   * Defaults to weekStart (current week only).
   */
  signalSince?: string | null;
  records: CaseRecord[];
  deliverables: PerformanceDeliverable[];
  commitments: PerformanceCommitment[];
  /** Docket events for assigned cases (include createdAt when available). */
  eventsByCaseId: Record<string, DocketFlowScheduledEvent[]>;
  /** Durable UI dismissals (performance_progress_dismissals). */
  dismissedCandidateIds?: Set<string> | null;
  dismissedDocketEventIds?: Set<string> | null;
  /** Edit day for events changed from HOLD to a non-HOLD status. */
  holdReleaseDayByEventId?: Record<string, string> | null;
  /**
   * Docket events that already have attendance credit for any attorney.
   * A covering attorney's completion must hide the confirm on the assigned attorney's board.
   */
  creditedAttendanceDocketIds?: Set<string> | null;
  /** Cases still assigned to an attorney who has left the firm. */
  coveringRecords?: CaseRecord[];
  departedAttorneyIds?: Set<string>;
  departedInitials?: Set<string>;
  currentAttorneyIdsByInitials?: Map<string, string>;
  currentAttorneyIds?: Set<string>;
}): { candidates: AutoProgressCandidate[]; autoCompletes: AutoCompleteAction[] } {
  const signalSince = asYmdPrefix(input.signalSince) || input.weekStart;
  const open = openPlannedItems(input.deliverables).filter(d => !isExcludedDiscoveryCredit(d));
  const releasedHoldIds = releasedHoldDocketEventIds(
    input.deliverables,
    Object.values(input.eventsByCaseId).flat(),
  );
  const dismissedCandidateIds = new Set(input.dismissedCandidateIds ?? []);
  for (const id of releasedHoldIds) {
    for (const alias of docketDismissalAliases(id)) dismissedCandidateIds.delete(alias);
  }
  const holdReleaseDayByEventId = { ...(input.holdReleaseDayByEventId ?? {}) };
  for (const events of Object.values(input.eventsByCaseId)) {
    for (const event of events) {
      if (!releasedHoldIds.has(event.id) || holdReleaseDayByEventId[event.id]) continue;
      const editedDay = asYmdPrefix(event.updatedAt);
      if (editedDay) holdReleaseDayByEventId[event.id] = editedDay;
    }
  }
  const doneKeys = new Set(
    input.deliverables
      .filter((d) => d.workflowStatus === "done")
      .flatMap((d) => {
        const keys: Array<string | null> = [
          d.id,
          // Schedule-lit completions (event created) hide the scheduled row for that DF id.
          // Attendance completions are tracked separately (attendanceDoneDocketIds) so a
          // completed event never hides its "scheduled" credit, and vice versa.
          d.docketEventId && d.deliverableType === "lit_event_scheduled"
            ? `docket:${d.docketEventId}`
            : null,
          // ASO completions suppress both scheduled + completed signals for that DF id.
          d.docketEventId && d.deliverableType === "aso" ? `aso:${d.docketEventId}` : null,
          `${d.deliverableType}:${d.caseNumber}`,
        ];
        if (d.deliverableType === "settlement" || d.deliverableType === "disbursement") {
          keys.push(
            closingSignalDoneKey(
              d.deliverableType,
              d.caseId,
              asYmdPrefix(d.completedAt) || asYmdPrefix(d.plannedDate),
            ),
          );
        }
        return keys;
      })
      .filter(Boolean) as string[],
  );
  // Latest confirmed disengagement day per case number (done rows only).
  const confirmedDisengageDayByCase = new Map<string, string>();
  for (const d of input.deliverables) {
    if (d.deliverableType !== "disengagement" || d.workflowStatus !== "done") continue;
    const day = asYmdPrefix(d.completedAt) || "";
    const key = (d.caseNumber ?? "").toLowerCase();
    if (!key) continue;
    const prev = confirmedDisengageDayByCase.get(key);
    if (prev === undefined || day > prev) confirmedDisengageDayByCase.set(key, day);
  }
  const attendanceDoneDocketIds = new Set(
    input.deliverables
      .filter(
        (d) =>
          d.workflowStatus === "done" &&
          d.docketEventId &&
          LIT_COMPLETED_TYPES.includes(d.deliverableType),
      )
      .map((d) => d.docketEventId as string),
  );
  for (const id of input.creditedAttendanceDocketIds ?? []) attendanceDoneDocketIds.add(id);
  // Cancelled rows with a docket id mean the calendar signal was dismissed.
  const dismissedDocketIds = new Set(
    input.deliverables
      .filter((d) => d.workflowStatus === "cancelled" && d.docketEventId)
      .map((d) => d.docketEventId as string),
  );
  for (const id of input.dismissedDocketEventIds ?? []) dismissedDocketIds.add(id);
  for (const id of releasedHoldIds) dismissedDocketIds.delete(id);

  const candidates: AutoProgressCandidate[] = [];
  const autoCompletes: AutoCompleteAction[] = [];

  const assigned = input.records.filter((r) =>
    input.role === "attorney"
      ? r.shared.attorneyId === input.personId
      : r.shared.paralegalId === input.personId,
  );

  function litCreditAttorneyId(record: CaseRecord, event: DocketFlowScheduledEvent) {
    if (
      input.role !== "attorney" ||
      !input.departedAttorneyIds ||
      !input.departedInitials ||
      !input.currentAttorneyIdsByInitials ||
      !input.currentAttorneyIds
    ) {
      return record.shared.attorneyId;
    }
    return coveringAttorneyForLitEvent({
      assignedAttorneyId: record.shared.attorneyId,
      departedAttorneyIds: input.departedAttorneyIds,
      departedInitials: input.departedInitials,
      currentAttorneyIdsByInitials: input.currentAttorneyIdsByInitials,
      currentAttorneyIds: input.currentAttorneyIds,
      event,
    });
  }

  for (const record of assigned) {
    const events = input.eventsByCaseId[record.shared.id] ?? [];

    // Pre-trial conferences: never scheduled/completed credit — dismiss-only rows.
    const pretrialEvents = events.filter(
      (e) =>
        e.included &&
        e.calendarOrigin !== "google_ics_mirror" &&
        titleLooksLikePretrial(e.title),
    );
    for (const group of groupLitEventsPerEvent(pretrialEvents)) {
      if (group.some((e) => dismissedDocketIds.has(e.id) || doneKeys.has(`docket:${e.id}`))) {
        continue;
      }
      const dayOf = (e: DocketFlowScheduledEvent) =>
        input.role === "attorney" ? litEventDay(e) : asYmdPrefix(e.createdAt) || "";
      const inWindow = group.filter((e) => inSignalWindow(dayOf(e), input.weekStart, signalSince));
      const event = inWindow[0];
      if (!event) continue;
      const signalDay = dayOf(event);
      candidates.push({
        id: `${input.role === "attorney" ? "lit-completed" : "lit-scheduled"}:${event.id}`,
        kind: input.role === "attorney" ? "lit_completed" : "lit_scheduled",
        deliverableType: input.role === "attorney" ? "hearing" : "lit_event_scheduled",
        caseId: record.shared.id,
        caseNumber: record.shared.caseNumber,
        clientName: record.shared.clientName,
        label: event.title || "Pre-trial conference",
        signalDate: signalDay,
        eventDate: litEventDay(event) || null,
        requiresVerification: false,
        timing: "upcoming",
        deliverableId: null,
        docketEventId: event.id,
        stageSuggestionId: null,
        attorneyUserId: record.shared.attorneyId,
        assigneeUserId: record.shared.paralegalId,
        reason: "Pre-trial conference is not a litigation event — doesn't count; dismiss only.",
        ...evidenceFromDocket({
          caseId: record.shared.id,
          event,
          createdOrEventDay: signalDay,
        }),
      });
    }

    if (input.role === "attorney") {
      const attorneyLitEvents = events.filter(
        (e) =>
          isLitigationCalendarEvent(e) &&
          e.included &&
          e.calendarOrigin !== "google_ics_mirror" &&
          // HOLD placeholders stay on the board as upcoming — never confirmation signals.
          !titleLooksLikeHold(e.title),
      );
      // One confirm per event (a multi-day trial is one event, not one per day).
      for (const group of groupLitEventsPerEvent(attorneyLitEvents)) {
        // Schedule Lit completions on this DF id must not block attendance confirm.
        if (
          group.some((e) => attendanceDoneDocketIds.has(e.id) || dismissedDocketIds.has(e.id))
        ) {
          continue;
        }
        const event = group.find((e) =>
          inSignalWindow(litEventDay(e), input.weekStart, signalSince),
        );
        if (!event) continue;
        const creditAttorneyId = litCreditAttorneyId(record, event);
        if (creditAttorneyId !== input.personId) continue;
        const eventDay = litEventDay(event);
        const type = classifyLitDeliverableType(event.title, event.eventKind);
        const matched = matchDeliverable({
          open,
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          types: LIT_COMPLETED_TYPES,
          personId: input.personId,
          role: "attorney",
          docketEventId: event.id,
        });
        candidates.push({
          id: `lit-completed:${event.id}`,
          kind: "lit_completed",
          deliverableType: type,
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          clientName: record.shared.clientName,
          label: event.title || "Litigation event",
          signalDate: eventDay,
          eventDate: eventDay || null,
          requiresVerification: true,
          timing: "completed",
          deliverableId: matched?.id ?? null,
          docketEventId: event.id,
          stageSuggestionId: null,
          attorneyUserId: creditAttorneyId,
          assigneeUserId: record.shared.paralegalId,
          reason: matched
            ? "DocketFlow event matches a planned lit item — confirm it occurred."
            : "DocketFlow lit event — confirm to count (no matching plan item yet).",
          ...evidenceFromDocket({
            caseId: record.shared.id,
            event,
            createdOrEventDay: eventDay,
          }),
        });
      }

      const settleDay = settlementDateFor(record);
      if (inSignalWindow(settleDay, input.weekStart, signalSince)) {
        const signalKey = closingSignalDoneKey("settlement", record.shared.id, settleDay);
        const matched = matchDeliverable({
          open,
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          types: ["settlement"],
          personId: input.personId,
          role: "attorney",
        });
        if (matched && !doneKeys.has(matched.id)) {
          autoCompletes.push({
            deliverableId: matched.id,
            completedAt: `${settleDay}T18:00:00.000Z`,
            kind: "settlement",
            caseNumber: record.shared.caseNumber,
            label: `Settlement dated ${settleDay}`,
          });
          if (signalKey) doneKeys.add(signalKey);
        } else if (!matched && signalKey && !doneKeys.has(signalKey)) {
          candidates.push({
            id: `settlement:${record.shared.id}:${settleDay}`,
            kind: "settlement",
            deliverableType: "settlement",
            caseId: record.shared.id,
            caseNumber: record.shared.caseNumber,
            clientName: record.shared.clientName,
            label: `Settlement (${settleDay})`,
            signalDate: settleDay!,
            requiresVerification: false,
            timing: "completed",
            deliverableId: null,
            docketEventId: null,
            stageSuggestionId: null,
            attorneyUserId: record.shared.attorneyId,
            assigneeUserId: record.shared.paralegalId,
            reason: "Settlement date in week — counts from Case Tracker (no verification).",
            ...evidenceFromCaseTracker(
              record.shared.id,
              `Settlement date ${settleDay} on the case record`,
            ),
          });
          doneKeys.add(signalKey);
        }
      }

      for (const disburseDay of disbursementDatesFor(record)) {
        if (!inSignalWindow(disburseDay, input.weekStart, signalSince)) continue;
        const signalKey = closingSignalDoneKey("disbursement", record.shared.id, disburseDay);
        if (signalKey && doneKeys.has(signalKey)) continue;
        const matched = matchDeliverable({
          open,
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          types: ["disbursement"],
          personId: input.personId,
          role: "attorney",
        });
        if (matched && !doneKeys.has(matched.id)) {
          autoCompletes.push({
            deliverableId: matched.id,
            completedAt: `${disburseDay}T18:00:00.000Z`,
            kind: "disbursement",
            caseNumber: record.shared.caseNumber,
            label: `Disbursement dated ${disburseDay}`,
          });
          if (signalKey) doneKeys.add(signalKey);
        } else if (!matched && signalKey) {
          candidates.push({
            id: `disbursement:${record.shared.id}:${disburseDay}`,
            kind: "disbursement",
            deliverableType: "disbursement",
            caseId: record.shared.id,
            caseNumber: record.shared.caseNumber,
            clientName: record.shared.clientName,
            label: `Disbursement (${disburseDay})`,
            signalDate: disburseDay,
            requiresVerification: false,
            timing: "completed",
            deliverableId: null,
            docketEventId: null,
            stageSuggestionId: null,
            attorneyUserId: record.shared.attorneyId,
            assigneeUserId: record.shared.paralegalId,
            reason: "Disbursement date in week — counts from Case Tracker (no verification).",
            ...evidenceFromCaseTracker(
              record.shared.id,
              `Disbursement date ${disburseDay} on the case record`,
            ),
          });
          doneKeys.add(signalKey);
        }
      }
    }

    {
      // "Scheduled" lit events (event created on the calendar) show on BOTH the attorney's and
      // paralegal's lists; confirming on either stamps the same deliverable, which hides it
      // from the other. "Completed" (event actually happened) is attorney-only — see above.
      // One DF row per day of a multi-day trial (or per alternate HOLD date) is still ONE
      // scheduling credit: group same case + title on consecutive days.
      const paralegalLitEvents = events.filter(
        (e) =>
          isLitigationCalendarEvent(e) && e.included && e.calendarOrigin !== "google_ics_mirror",
      );
      const litGroups = groupLitEventsPerEvent(paralegalLitEvents);
      const consumedGroups = groupsAlreadyCreditedByDoneRows({
        groups: litGroups,
        deliverables: input.deliverables,
        caseId: record.shared.id,
        caseNumber: record.shared.caseNumber,
      });
      const unmatchedLit: Array<{
        groupEvents: DocketFlowScheduledEvent[];
        event: DocketFlowScheduledEvent;
        createdDay: string;
        litKind: ReturnType<typeof classifyLitEventKind>;
        creditedStandalone: PerformanceDeliverable | undefined;
      }> = [];
      for (const [groupIndex, groupEvents] of litGroups.entries()) {
        // Already credited by a done Schedule Lit row that isn't linked to this DF event
        // (e.g. imported from the goals sheet) — counts once, so don't offer it again.
        if (consumedGroups.has(groupIndex)) continue;
        // Scheduling credit requires DocketFlow created_at in the week (not event date).
        const event = groupEvents.find((e) => {
          const day =
            holdReleaseDayByEventId[e.id] ||
            groupEvents.map((member) => holdReleaseDayByEventId[member.id]).find(Boolean) ||
            asYmdPrefix(e.createdAt) ||
            "";
          return Boolean(day) && inSignalWindow(day, input.weekStart, signalSince);
        });
        if (!event) continue;
        const createdDay =
          holdReleaseDayByEventId[event.id] ||
          groupEvents.map((member) => holdReleaseDayByEventId[member.id]).find(Boolean) ||
          asYmdPrefix(event.createdAt) ||
          "";
        const hold = titleLooksLikeHold(event.title);
        // Confirm / dismiss on any day of the group resolves the whole group.
        // A standalone "no matching plan" credit still leaves the plan item open — try to
        // attach it below instead of skipping, and cancel the standalone row if we match.
        const creditedStandalone = groupEvents
          .map((e) =>
            input.deliverables.find(
              (d) =>
                d.workflowStatus === "done" &&
                d.deliverableType === "lit_event_scheduled" &&
                d.docketEventId === e.id &&
                (d.notes ?? "").includes("no matching"),
            ),
          )
          .find(Boolean);
        if (
          groupEvents.some((e) => dismissedDocketIds.has(e.id)) ||
          (groupEvents.some((e) => doneKeys.has(`docket:${e.id}`)) && !creditedStandalone)
        ) {
          continue;
        }
        const litKind = classifyLitEventKind(event.title, event.eventKind);

        if (hold) {
          // HOLD placeholders are early signals only — never confirmable, never auto-complete.
          const dayCount = groupEvents.length;
          candidates.push({
            id: `lit-scheduled:${event.id}`,
            kind: "lit_scheduled",
            deliverableType: "lit_event_scheduled",
            caseId: record.shared.id,
            caseNumber: record.shared.caseNumber,
            clientName: record.shared.clientName,
            label: event.title || "HOLD",
            signalDate: createdDay,
            eventDate: litEventDay(event) || null,
            requiresVerification: false,
            timing: "upcoming",
            deliverableId: null,
            docketEventId: event.id,
            stageSuggestionId: null,
            attorneyUserId: record.shared.attorneyId,
            assigneeUserId: record.shared.paralegalId,
            reason:
              dayCount > 1
                ? `HOLD placeholder (${dayCount} alternate dates) — early signal only; counts once the real event is set.`
                : "HOLD placeholder — early signal only; counts once the real event is set.",
            ...evidenceFromDocket({
              caseId: record.shared.id,
              event,
              createdOrEventDay: createdDay,
            }),
          });
          continue;
        }

        let matched: PerformanceDeliverable | null = null;
        for (const member of groupEvents) {
          matched = matchDeliverable({
            open,
            caseId: record.shared.id,
            caseNumber: record.shared.caseNumber,
            types: ["lit_event_scheduled"],
            personId: input.personId,
            role: input.role,
            docketEventId: member.id,
            excludeIds: doneKeys,
            litEventKind: litKind,
            eventTitle: member.title || event.title,
          });
          if (matched) break;
        }
        // Matched Schedule Lit Event → auto-complete when DF event is created.
        if (matched) {
          autoCompletes.push({
            deliverableId: matched.id,
            completedAt: creditedStandalone?.completedAt || `${createdDay}T18:00:00.000Z`,
            kind: "lit_scheduled",
            caseNumber: record.shared.caseNumber,
            label: event.title || "Litigation event scheduled",
            docketEventId: event.id,
            replaceDeliverableId: creditedStandalone?.id ?? null,
          });
          doneKeys.add(matched.id);
          for (const member of groupEvents) doneKeys.add(`docket:${member.id}`);
          continue;
        }
        unmatchedLit.push({
          groupEvents,
          event,
          createdDay,
          litKind,
          creditedStandalone,
        });
        // Already credited as a standalone row and still no plan match — leave it.
        if (creditedStandalone) continue;
        const dayCount = groupEvents.length;
        candidates.push({
          id: `lit-scheduled:${event.id}`,
          kind: "lit_scheduled",
          deliverableType: "lit_event_scheduled",
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          clientName: record.shared.clientName,
          label: event.title || "Litigation event scheduled",
          signalDate: createdDay,
          eventDate: litEventDay(event) || null,
          requiresVerification: true,
          timing: "completed",
          deliverableId: null,
          docketEventId: event.id,
          stageSuggestionId: null,
          attorneyUserId: record.shared.attorneyId,
          assigneeUserId: record.shared.paralegalId,
          reason:
            (litKind
              ? `DocketFlow ${litKind} created — confirm to count as scheduled (no matching ${litKind} plan item).`
              : "DocketFlow lit event created — confirm to count as scheduled.") +
            (dayCount > 1 ? ` Spans ${dayCount} calendar days — counts once.` : ""),
          ...evidenceFromDocket({
            caseId: record.shared.id,
            event,
            createdOrEventDay: createdDay,
          }),
        });
      }
      // Retry unmatched DF creates after title matches have claimed their plan rows.
      // Party-side uniqueness can appear only after a sibling depo (e.g. Driver) is claimed.
      let progressed = true;
      while (progressed) {
        progressed = false;
        for (const pending of unmatchedLit) {
          if (pending.groupEvents.some((e) => doneKeys.has(`docket:${e.id}`))) continue;
          let matched: PerformanceDeliverable | null = null;
          for (const member of pending.groupEvents) {
            matched = matchDeliverable({
              open,
              caseId: record.shared.id,
              caseNumber: record.shared.caseNumber,
              types: ["lit_event_scheduled"],
              personId: input.personId,
              role: input.role,
              docketEventId: member.id,
              excludeIds: doneKeys,
              litEventKind: pending.litKind,
              eventTitle: member.title || pending.event.title,
            });
            if (matched) break;
          }
          if (!matched) continue;
          autoCompletes.push({
            deliverableId: matched.id,
            completedAt:
              pending.creditedStandalone?.completedAt || `${pending.createdDay}T18:00:00.000Z`,
            kind: "lit_scheduled",
            caseNumber: record.shared.caseNumber,
            label: pending.event.title || "Litigation event scheduled",
            docketEventId: pending.event.id,
            replaceDeliverableId: pending.creditedStandalone?.id ?? null,
          });
          doneKeys.add(matched.id);
          for (const member of pending.groupEvents) doneKeys.add(`docket:${member.id}`);
          const candidateIndex = candidates.findIndex(
            (c) => c.docketEventId === pending.event.id && c.kind === "lit_scheduled",
          );
          if (candidateIndex >= 0) candidates.splice(candidateIndex, 1);
          progressed = true;
        }
      }
    }

    // ASO / DCO from DocketFlow — completed by event date (both roles); scheduled by
    // createdAt for paralegals when the deadline is still in the future.
    for (const event of events) {
      if (!isAsoCalendarEvent(event)) continue;
      if (!event.included || event.calendarOrigin === "google_ics_mirror") continue;
      if (titleLooksLikeHold(event.title)) continue;
      if (doneKeys.has(`aso:${event.id}`) || dismissedDocketIds.has(event.id)) continue;

      const eventDay = asYmdPrefix(event.date) || asYmdPrefix(event.startDateTime) || "";
      const createdDay = asYmdPrefix(event.createdAt) || "";
      const dueThisWindow = inSignalWindow(eventDay, input.weekStart, signalSince);
      const createdThisWindow = Boolean(
        createdDay && inSignalWindow(createdDay, input.weekStart, signalSince),
      );

      if (dueThisWindow) {
        const matched = matchDeliverable({
          open,
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          types: ["aso"],
          personId: input.personId,
          role: input.role,
          docketEventId: event.id,
          excludeIds: doneKeys,
        });
        candidates.push({
          id: `aso-completed:${event.id}`,
          kind: "aso_completed",
          deliverableType: "aso",
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          clientName: record.shared.clientName,
          label: event.title || "ASO",
          signalDate: eventDay,
          requiresVerification: true,
          timing: "completed",
          deliverableId: matched?.id ?? null,
          docketEventId: event.id,
          stageSuggestionId: null,
          attorneyUserId: record.shared.attorneyId,
          assigneeUserId: record.shared.paralegalId,
          reason: matched
            ? "DocketFlow ASO deadline matches a planned ASO — confirm it was completed."
            : "DocketFlow ASO deadline this week — confirm to count (or add manually).",
          ...evidenceFromDocket({
            caseId: record.shared.id,
            event,
            createdOrEventDay: eventDay,
          }),
        });
        continue;
      }

      if (input.role !== "paralegal" || !createdThisWindow) continue;

      const matched = matchDeliverable({
        open,
        caseId: record.shared.id,
        caseNumber: record.shared.caseNumber,
        types: ["aso"],
        personId: input.personId,
        role: "paralegal",
        docketEventId: event.id,
        excludeIds: doneKeys,
      });
      if (matched) {
        autoCompletes.push({
          deliverableId: matched.id,
          completedAt: `${createdDay}T18:00:00.000Z`,
          kind: "aso_scheduled",
          caseNumber: record.shared.caseNumber,
          label: event.title || "ASO scheduled",
          docketEventId: event.id,
        });
        doneKeys.add(matched.id);
        doneKeys.add(`aso:${event.id}`);
        continue;
      }
      candidates.push({
        id: `aso-scheduled:${event.id}`,
        kind: "aso_scheduled",
        deliverableType: "aso",
        caseId: record.shared.id,
        caseNumber: record.shared.caseNumber,
        clientName: record.shared.clientName,
        label: event.title || "ASO scheduled",
        signalDate: createdDay,
        requiresVerification: true,
        timing: "completed",
        deliverableId: null,
        docketEventId: event.id,
        stageSuggestionId: null,
        attorneyUserId: record.shared.attorneyId,
        assigneeUserId: record.shared.paralegalId,
        reason: "DocketFlow ASO created — confirm to count as scheduled.",
        ...evidenceFromDocket({
          caseId: record.shared.id,
          event,
          createdOrEventDay: createdDay,
        }),
      });
    }

    // Demand / lawsuit signals from open/recent stage suggestions on this case.
    // Upcoming (drafted/early) still shows in the panel — without Confirm complete.
    const recordSuggestions = currentSignals(record.tracker.detectedStageSignals ?? []);
    for (const suggestion of recordSuggestions) {
      if (suggestion.dismissedAt || suggestion.metadata?.stage_only) continue;
      const discovery = suggestion.metadata?.performance_deliverable === "discovery_responses";
      const timing = classifyStageSuggestionTiming(suggestion);
      // Credit the day Pulse picked it up, not the day someone clicked Confirm.
      const signalDay = workDay(suggestion) || asYmdPrefix(suggestion.detectedAt) || asYmdPrefix(suggestion.confirmedAt) || "";
      const isOpen = !suggestion.confirmedAt && !suggestion.dismissedAt;
      if (!isOpen && !inSignalWindow(signalDay, input.weekStart, signalSince)) continue;
      const canConfirm = timing === "completed";

      if (!discovery && suggestion.suggestedStage === "Dmd") {
        const signalParty = demandPartyKey(suggestion.excerpt);
        const matchedOpen = matchDeliverable({
          open,
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          types: ["demand_sent"],
          personId: input.personId,
          role: input.role,
        });
        const matchedParty = matchedOpen ? demandPartyKey(demandNotesText(matchedOpen)) : null;
        const matched =
          matchedOpen && signalParty && matchedParty && signalParty !== matchedParty ? null : matchedOpen;
        const doneDemandTexts = input.deliverables
          .filter(
            (d) =>
              d.workflowStatus === "done" &&
              d.deliverableType === "demand_sent" &&
              ((d.caseId && d.caseId === record.shared.id) ||
                d.caseNumber.toLowerCase() === record.shared.caseNumber.toLowerCase()),
          )
          .map((d) => demandNotesText(d));
        if (demandSignalCoveredByDone(doneDemandTexts, suggestion.excerpt)) continue;
        candidates.push({
          id: `demand:${suggestion.id}`,
          kind: "demand_sent",
          deliverableType: "demand_sent",
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          clientName: record.shared.clientName,
          label: canConfirm
            ? signalParty
              ? `${signalParty.toUpperCase()} demand sent`
              : "Demand sent"
            : earlyStageSignalLabel(suggestion, "Demand — early signal"),
          signalDate: signalDay || input.weekStart,
          requiresVerification: canConfirm,
          timing,
          deliverableId: matched?.id ?? null,
          docketEventId: null,
          stageSuggestionId: suggestion.id,
          attorneyUserId: record.shared.attorneyId,
          assigneeUserId: record.shared.paralegalId,
          reason: canConfirm
            ? matched
              ? "Slack/stage Demand signal matches planned demand — confirm before counting."
              : "Slack/stage Demand signal — confirm to count (or add manually)."
            : "Early Slack note (not a status change yet) — dismiss when it no longer matters, or confirm later when filed/sent.",
          ...evidenceFromSuggestion(suggestion),
        });
      }

      if (!discovery && suggestion.suggestedStage === "Lit") {
        const matched = matchDeliverable({
          open,
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          types: ["lawsuit_filed"],
          personId: input.personId,
          role: input.role,
        });
        if (doneKeys.has(`lawsuit_filed:${record.shared.caseNumber}`)) continue;
        candidates.push({
          id: `lawsuit:${suggestion.id}`,
          kind: "lawsuit_filed",
          deliverableType: "lawsuit_filed",
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          clientName: record.shared.clientName,
          label: canConfirm
            ? "Lawsuit filed"
            : earlyStageSignalLabel(suggestion, "Lawsuit — early signal"),
          signalDate: signalDay || input.weekStart,
          requiresVerification: canConfirm,
          timing,
          deliverableId: matched?.id ?? null,
          docketEventId: null,
          stageSuggestionId: suggestion.id,
          attorneyUserId: record.shared.attorneyId,
          assigneeUserId: record.shared.paralegalId,
          reason: canConfirm
            ? matched
              ? "Slack/stage Litigation signal matches planned lawsuit — confirm before counting."
              : "Slack/stage Litigation signal — confirm to count (or add manually)."
            : "Early Slack note (not a status change yet) — dismiss when it no longer matters, or confirm later when filed.",
          ...evidenceFromSuggestion(suggestion),
        });
      }

      const deliverableHint = suggestion.metadata?.performance_deliverable;
      if (deliverableHint === "discovery_responses") {
        const matched = matchDeliverable({
          open,
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          types: ["discovery_responses"],
          personId: input.personId,
          role: input.role,
        });
        if (doneKeys.has(`discovery:${suggestion.id}`) || ((suggestion.metadata?.pulse_event || suggestion.metadata?.recap_key) && suggestion.confirmedAt)) continue;
        const excerpt = normalizeDiscoveryText(suggestion.excerpt);
        const sameSignalAlreadyCredited =
          Boolean(excerpt) &&
          recordSuggestions.some(
            (other) =>
              other.id !== suggestion.id &&
              Boolean(other.confirmedAt) &&
              normalizeDiscoveryText(other.excerpt) === excerpt,
          ) &&
          input.deliverables.some(
            (item) =>
              item.workflowStatus === "done" &&
              item.deliverableType === "discovery_responses" &&
              ((item.caseId && item.caseId === record.shared.id) ||
                item.caseNumber === record.shared.caseNumber),
          );
        if (sameSignalAlreadyCredited) continue;
        doneKeys.add(`discovery:${suggestion.id}`);
        candidates.push({
          id: `discovery:${suggestion.id}`,
          kind: "discovery_responses",
          deliverableType: "discovery_responses",
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          clientName: record.shared.clientName,
          label: canConfirm
            ? "Discovery responses"
            : earlyStageSignalLabel(suggestion, "Discovery — early signal"),
          signalDate: signalDay || input.weekStart,
          requiresVerification: canConfirm,
          timing,
          deliverableId: matched?.id ?? null,
          docketEventId: null,
          stageSuggestionId: suggestion.id,
          attorneyUserId: record.shared.attorneyId,
          assigneeUserId: record.shared.paralegalId,
          reason: canConfirm
            ? matched
              ? "Slack Discovery signal matches a planned discovery item — confirm before counting."
              : "Slack Discovery signal — confirm to count (or add manually)."
            : "Early Slack note (not a status change yet) — dismiss when it no longer matters, or confirm later when done.",
          ...evidenceFromSuggestion(suggestion),
        });
      }
    }

    // Case in Lit with a planned lawsuit and no completed Lit suggestion — still needs verify.
    if (record.tracker.caseStage === "Lit") {
      const litHints = recordSuggestions.some(
        (s) =>
          s.suggestedStage === "Lit" && !s.metadata?.stage_only && s.metadata?.performance_deliverable !== "discovery_responses" &&
          !s.dismissedAt &&
          classifyStageSuggestionTiming(s) === "completed",
      );
      if (!litHints) {
        const matched = matchDeliverable({
          open,
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          types: ["lawsuit_filed"],
          personId: input.personId,
          role: input.role,
        });
        if (matched && !doneKeys.has(matched.id)) {
          // Credit the week the case entered Lit (or the plan date), not the week of the click.
          const enteredDay = asYmdPrefix(record.tracker.stageEnteredAt);
          const plannedDay = asYmdPrefix(matched.plannedDate) || asYmdPrefix(matched.requestedCompletionDate);
          const signalDate = enteredDay || plannedDay || input.weekStart;
          candidates.push({
            id: `lawsuit-stage:${record.shared.id}`,
            kind: "lawsuit_filed",
            deliverableType: "lawsuit_filed",
            caseId: record.shared.id,
            caseNumber: record.shared.caseNumber,
            clientName: record.shared.clientName,
            label: "Case in Litigation",
            signalDate,
            requiresVerification: true,
            timing: "completed",
            deliverableId: matched.id,
            docketEventId: null,
            stageSuggestionId: null,
            attorneyUserId: record.shared.attorneyId,
            assigneeUserId: record.shared.paralegalId,
            reason: enteredDay
              ? `Case entered Lit on ${enteredDay} — confirm filing; credit uses that date, not the click.`
              : "Case stage is Lit and a lawsuit item is planned — confirm filing; credit uses the signal/plan date, not the click.",
            ...evidenceFromCaseTracker(
              record.shared.id,
              "Case stage is currently Lit on the case record",
            ),
          });
        }
      }
    }

    // Disengagements (attorney informational; verify).
    if (input.role === "attorney" && record.tracker.caseStage === "Disengaged") {
      const closedDay = asYmdPrefix(record.tracker.closedAt) || "";
      // Already confirmed for this closure → don't offer it again (confirming adds a done row
      // but never dismisses the candidate, so it kept coming back).
      const confirmedDay = confirmedDisengageDayByCase.get(record.shared.caseNumber.toLowerCase());
      const alreadyConfirmed =
        confirmedDay !== undefined && (!closedDay || confirmedDay >= closedDay);
      if (!alreadyConfirmed && (inSignalWindow(closedDay, input.weekStart, signalSince) || !closedDay)) {
        const matched = matchDeliverable({
          open,
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          types: ["disengagement"],
          personId: input.personId,
          role: "attorney",
        });
        candidates.push({
          id: `disengage:${record.shared.id}`,
          kind: "disengagement",
          deliverableType: "disengagement",
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          clientName: record.shared.clientName,
          label: "Disengaged",
          signalDate: closedDay || input.weekStart,
          requiresVerification: true,
          timing: "completed",
          deliverableId: matched?.id ?? null,
          docketEventId: null,
          stageSuggestionId: null,
          attorneyUserId: record.shared.attorneyId,
          assigneeUserId: record.shared.paralegalId,
          reason: "Case moved to Disengaged — confirm to count (no weekly target).",
          ...evidenceFromCaseTracker(
            record.shared.id,
            closedDay ? `Case closed / Disengaged on ${closedDay}` : "Case stage is Disengaged",
          ),
        });
      }
    }
  }

  if (input.role === "attorney") {
    for (const record of input.coveringRecords ?? []) {
      if (record.shared.attorneyId === input.personId) continue;
      const events = input.eventsByCaseId[record.shared.id] ?? [];
      const attorneyLitEvents = events.filter(
        (e) =>
          isLitigationCalendarEvent(e) &&
          e.included &&
          e.calendarOrigin !== "google_ics_mirror" &&
          !titleLooksLikeHold(e.title),
      );
      for (const group of groupLitEventsPerEvent(attorneyLitEvents)) {
        if (group.some((e) => attendanceDoneDocketIds.has(e.id) || dismissedDocketIds.has(e.id))) {
          continue;
        }
        const event = group.find((e) => inSignalWindow(litEventDay(e), input.weekStart, signalSince));
        if (!event) continue;
        const creditAttorneyId = litCreditAttorneyId(record, event);
        if (creditAttorneyId !== input.personId) continue;
        const eventDay = litEventDay(event);
        const type = classifyLitDeliverableType(event.title, event.eventKind);
        candidates.push({
          id: `lit-completed:${event.id}`,
          kind: "lit_completed",
          deliverableType: type,
          caseId: record.shared.id,
          caseNumber: record.shared.caseNumber,
          clientName: record.shared.clientName,
          label: event.title || "Litigation event",
          signalDate: eventDay,
          eventDate: eventDay || null,
          requiresVerification: true,
          timing: "completed",
          deliverableId: null,
          docketEventId: event.id,
          stageSuggestionId: null,
          attorneyUserId: creditAttorneyId,
          assigneeUserId: record.shared.paralegalId,
          reason: "DocketFlow lit event on a case whose assigned attorney has left — confirm to count.",
          ...evidenceFromDocket({
            caseId: record.shared.id,
            event,
            createdOrEventDay: eventDay,
          }),
        });
      }
    }
  }

  return {
    candidates: candidates.filter((c) => !dismissedCandidateIds.has(c.id)),
    autoCompletes,
  };
}
