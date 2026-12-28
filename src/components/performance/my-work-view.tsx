"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Loader2,
  Plus,
  X,
} from "lucide-react";
import { AutoProgressPanel } from "@/components/performance/auto-progress-panel";
import { CasePicker } from "@/components/performance/case-picker";
import { PersonScorecardView } from "@/components/performance/person-scorecard-view";
import { PersonSwitcher } from "@/components/performance/person-switcher";
import { PERSON_SWITCHER_ALL } from "@/lib/performance/person-switcher-all";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ColumnMultiFilter } from "@/components/ui/column-filter";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  ATTORNEY_IDENTIFY_CATEGORIES,
  DEPOSITION_PARTY_ROLES,
  LIT_EVENT_KINDS,
  PARALEGAL_CATEGORIES,
  isLitEventIdentifyCategory,
  isSetTrialIdentifyCategory,
  litEventKindLabel,
  performanceCategoryBubbleClass,
  type AttorneyIdentifyCategoryKey,
  type LitEventKind,
  type ParalegalCategoryKey,
} from "@/lib/performance/deliverable-categories";
import { deliverableLooksLikeHold } from "@/lib/performance/hold-events";
import { isTrialScheduledDeliverable } from "@/lib/performance/lit-event-kind";
import {
  isNotCompletedBoardDismiss,
  isSyntheticBoardDeliverable,
  isVisibleOnParalegalBoard,
  type AttorneyBoardBuckets,
} from "@/lib/performance/attorney-board";
import { type PersonScorecardBundle } from "@/lib/performance/person-scorecard";
import { sortCasesByNumber } from "@/lib/performance/staff-roles";
import {
  DELIVERABLE_TYPE_LABELS,
  type PerformanceCommitment,
  type PerformanceDeliverable,
  type PerformanceDeliverableType,
} from "@/lib/performance/types";
import { daysBetweenYmd } from "@/lib/performance/pacing";
import {
  asDateText,
  asYmdPrefix,
  chicagoTodayYmd,
  formatWeekRangeLabel,
  boardOriginForWeek,
  shouldOmitLateAddFromBoardWeek,
  type BoardOrigin,
  isDateInWeek,
  mondayMeetingCutoffLabel,
  priorWeekEndBeforeMondayNoon,
  shiftWeekStart,
  weekEndFromStart,
  weekStartMondayCt,
} from "@/lib/performance/weeks";
import { type AppUser } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Created/identified timestamp used for new vs carryover (Monday noon CT). */
function deliverableCreatedStamp(d: PerformanceDeliverable) {
  return asDateText(d.createdAt) || asDateText(d.identifiedAt);
}

/**
 * New / Late add / Carryover from the created date vs the viewed week's Monday-noon meeting.
 * Goals-import rows are always Carryover (last week’s sheet work).
 */
function boardOriginOf(d: PerformanceDeliverable, weekStartYmd: string): BoardOrigin {
  return boardOriginForWeek(
    deliverableCreatedStamp(d),
    weekStartYmd,
    d.notes,
    d.requestedCompletionDate ?? d.plannedDate ?? null,
    d.completedAt,
  );
}

function omitLateAddFutureExpected(d: PerformanceDeliverable, weekStartYmd: string) {
  return shouldOmitLateAddFromBoardWeek(
    deliverableCreatedStamp(d),
    weekStartYmd,
    d.notes,
    d.requestedCompletionDate ?? d.plannedDate ?? null,
    d.completedAt,
  );
}

/** Display expected date without year (MM-DD). */
function formatExpectedMd(ymd: string | null | undefined) {
  if (!ymd) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(ymd);
  return match ? `${match[2]}-${match[3]}` : ymd;
}

/** Open work whose expected day is before today (Chicago) — date needs a future update. */
function isPastExpectedOpen(
  d: PerformanceDeliverable,
  expectedYmd: string | null | undefined,
  todayYmd = chicagoTodayYmd(),
) {
  if (!expectedYmd || !/^\d{4}-\d{2}-\d{2}/.test(expectedYmd)) return false;
  if (d.workflowStatus === "done" || d.workflowStatus === "cancelled") return false;
  if (d.workflowStatus !== "backlog" && d.workflowStatus !== "committed") return false;
  return expectedYmd.slice(0, 10) < todayYmd;
}

/** Original planned due day (immutable first plan); falls back to current expected. */
function originalPlannedYmd(d: PerformanceDeliverable) {
  return asYmdPrefix(d.plannedDate) ?? asYmdPrefix(d.requestedCompletionDate);
}

const ORIGIN_LABEL: Record<BoardOrigin, string> = {
  new: "New",
  late_add: "Late add",
  carryover: "Carryover",
};
const ORIGIN_RANK: Record<BoardOrigin, number> = { new: 0, late_add: 1, carryover: 2 };

/** Day the item was created (Chicago date prefix of created/identified stamp). */
function createdYmd(d: PerformanceDeliverable) {
  return asYmdPrefix(d.createdAt) || asYmdPrefix(d.identifiedAt);
}

/**
 * Age in days: today (or completion day) minus the day the item was created.
 * Not tied to planned / expected dates, so carryover items keep aging.
 */
function daysSinceCreated(d: PerformanceDeliverable, todayYmd = chicagoTodayYmd()) {
  const created = createdYmd(d);
  if (!created) return null;
  const end = asYmdPrefix(d.completedAt) || todayYmd;
  return Math.max(0, daysBetweenYmd(created, end));
}

type CaseOption = {
  id: string;
  caseNumber: string;
  clientName: string;
  paralegalId: string;
  attorneyId: string;
};

type Props = {
  mode?: "paralegal" | "attorney";
  /** identify = entry form + new this week; board = Committed + In progress lists */
  panel?: "identify" | "board";
  initialDeliverables: PerformanceDeliverable[];
  initialCommitments: PerformanceCommitment[];
  weekStart: string;
  lastWeekStart: string;
  /** Current Monday in CT — caps the week toggle (no future weeks). */
  currentWeekStart?: string;
  selectedPerson: AppUser | null;
  viewerContactId: string | null;
  canBrowsePeople: boolean;
  people: AppUser[];
  caseOptions: CaseOption[];
  nameById: Record<string, string>;
  basePath?: string;
  personSwitcherLabel?: string;
  scorecard?: PersonScorecardBundle | null;
  /** Deliverables used to label completed scorecard items, including sheet-dated closings. */
  scorecardDeliverables?: PerformanceDeliverable[];
  /** Attorney Output board: DF lit events + settlements (overrides default filters). */
  boardBuckets?: AttorneyBoardBuckets | null;
  /** Show ← / → week navigation (paralegal board / identify). */
  showWeekToggle?: boolean;
  /** Admins can manually Complete; others confirm via DocketFlow / Slack. */
  canManualComplete?: boolean;
  /** Admin "All" view: everyone's items merged, scorecard summed across the role. */
  viewingAll?: boolean;
};

type CreateDestination = "backlog" | "this_week" | "last_week";

/** Board bucket from requested date: this week → committed; otherwise → in progress. */
function destinationFromRequestedDate(
  requestedYmd: string,
  weekStart: string,
): Exclude<CreateDestination, "last_week"> {
  if (isDateInWeek(requestedYmd, weekStart)) return "this_week";
  return "backlog";
}

function requestedDatePlacementNote(
  requestedYmd: string,
  weekStart: string,
  isFutureWeek = false,
): string {
  if (isDateInWeek(requestedYmd, weekStart)) {
    return isFutureWeek ? "Committed for next week" : "Committed for current week";
  }
  if (requestedYmd > weekEndFromStart(weekStart)) {
    return "In progress for future weeks";
  }
  return "In progress (date is before this week)";
}

/** Board Category column — short name only (no type/subtype/notes). */
function boardCategoryLabel(d: PerformanceDeliverable | PerformanceDeliverableType) {
  if (typeof d !== "string" && isTrialScheduledDeliverable(d)) return "Trial Set";
  const type = typeof d === "string" ? d : d.deliverableType;
  const paralegal = PARALEGAL_CATEGORIES.find((c) => c.key === type);
  if (paralegal) return paralegal.label;
  const attorney = ATTORNEY_IDENTIFY_CATEGORIES.find((c) => c.key === type);
  if (attorney) return attorney.label;
  if (type === "deposition" || type === "mediation" || type === "hearing" || type === "hearing_trial") {
    return "Completed Lit Event";
  }
  return DELIVERABLE_TYPE_LABELS[type] ?? type;
}

function boardCategoryBubbleClass(d: PerformanceDeliverable | PerformanceDeliverableType): string {
  if (typeof d !== "string" && isTrialScheduledDeliverable(d)) {
    return performanceCategoryBubbleClass(d.deliverableType, { trialSet: true });
  }
  const type = typeof d === "string" ? d : d.deliverableType;
  return performanceCategoryBubbleClass(type);
}

function boardTypeLabel(d: PerformanceDeliverable): string | null {
  if (d.deliverableType === "lit_event_scheduled") {
    if (isTrialScheduledDeliverable(d)) return "Trial";
    return litEventKindLabel(d.hearingType) ?? (d.hearingType?.trim() || null);
  }
  if (
    d.deliverableType === "deposition" ||
    d.deliverableType === "mediation" ||
    d.deliverableType === "hearing" ||
    d.deliverableType === "hearing_trial"
  ) {
    const kind = d.deliverableType === "hearing_trial" ? "trial" : d.deliverableType;
    return litEventKindLabel(d.hearingType || kind) ?? DELIVERABLE_TYPE_LABELS[d.deliverableType];
  }
  if (d.hearingType?.trim()) return litEventKindLabel(d.hearingType) ?? d.hearingType.trim();
  return null;
}

/** Identify-form category for an existing row (Edit). */
function editCategoryFromDeliverable(
  d: PerformanceDeliverable,
): ParalegalCategoryKey | AttorneyIdentifyCategoryKey | PerformanceDeliverableType {
  if (isTrialScheduledDeliverable(d)) return "trial_scheduled";
  if (d.deliverableType === "lit_event_scheduled") return "lit_event_scheduled";
  if (
    d.deliverableType === "deposition" ||
    d.deliverableType === "mediation" ||
    d.deliverableType === "hearing"
  ) {
    return "lit_event_scheduled";
  }
  const key = d.deliverableType as ParalegalCategoryKey | AttorneyIdentifyCategoryKey;
  if (PARALEGAL_CATEGORIES.some((c) => c.key === key) || ATTORNEY_IDENTIFY_CATEGORIES.some((c) => c.key === key)) {
    return key;
  }
  // Disbursement, settlement, and the other stored types are not Identify categories.
  // Keep the stored type so a date edit does not save the row as Other.
  if (d.deliverableType in DELIVERABLE_TYPE_LABELS) return d.deliverableType;
  return "other";
}

function editLitKindFromDeliverable(d: PerformanceDeliverable): LitEventKind | "" {
  if (isTrialScheduledDeliverable(d)) return "";
  const hearing = d.hearingType?.trim();
  if (hearing === "deposition" || hearing === "mediation" || hearing === "hearing") return hearing;
  if (
    d.deliverableType === "deposition" ||
    d.deliverableType === "mediation" ||
    d.deliverableType === "hearing"
  ) {
    return d.deliverableType;
  }
  return "";
}

function editSubTypeFromDeliverable(d: PerformanceDeliverable): string {
  return d.documentLabel?.trim() ?? "";
}

function boardSubtypeLabel(d: PerformanceDeliverable): string | null {
  const label = d.documentLabel?.trim();
  if (!label) return null;
  if (label.length > 40) return null;
  if (/\b(sent|deadline|email|follow[- ]?up)\b/i.test(label)) return null;
  return label;
}

function statusLabel(
  d: PerformanceDeliverable,
  mode: "thisWeek" | "backlog",
  opts?: { isCurrentWeek?: boolean },
) {
  if (isNotCompletedBoardDismiss(d)) return "Removed";
  if (mode === "thisWeek" && d.workflowStatus === "done") return "Done";
  if (d.workflowStatus === "backlog") return "In progress";
  if (d.workflowStatus === "committed") {
    return opts?.isCurrentWeek === false ? "Committed" : "This week";
  }
  return d.workflowStatus;
}

type BoardColKey =
  | "paralegal"
  | "attorney"
  | "category"
  | "type"
  | "subtype"
  | "caseNumber"
  | "client"
  | "started"
  | "expectedCompletion"
  | "status"
  | "freshness"
  | "notes";

function expectedCompletionYmd(d: PerformanceDeliverable) {
  return d.requestedCompletionDate ?? d.plannedDate ?? null;
}

function inWeek(ymd: string | null | undefined, weekStart: string) {
  const day = asYmdPrefix(ymd);
  if (!day) return false;
  return day >= weekStart && day <= weekEndFromStart(weekStart);
}

/** Expected completion date soonest → furthest (missing dates last). */
function compareByExpectedCompletionDate(a: PerformanceDeliverable, b: PerformanceDeliverable) {
  const aDate = expectedCompletionYmd(a) ?? "";
  const bDate = expectedCompletionYmd(b) ?? "";
  if (aDate !== bDate) {
    if (!aDate) return 1;
    if (!bDate) return -1;
    return aDate.localeCompare(bDate);
  }
  return (a.caseNumber || "").localeCompare(b.caseNumber || "", undefined, { numeric: true });
}

/** Done first, then expected completion date soonest → furthest. */
function compareCommittedThisWeek(a: PerformanceDeliverable, b: PerformanceDeliverable) {
  const aDone = a.workflowStatus === "done" ? 0 : 1;
  const bDone = b.workflowStatus === "done" ? 0 : 1;
  if (aDone !== bDone) return aDone - bDone;
  return compareByExpectedCompletionDate(a, b);
}

export function MyWorkView({
  mode = "paralegal",
  panel = "board",
  initialDeliverables,
  initialCommitments,
  weekStart,
  lastWeekStart,
  currentWeekStart,
  selectedPerson,
  viewerContactId,
  canBrowsePeople,
  people,
  caseOptions,
  nameById,
  basePath,
  personSwitcherLabel,
  scorecard = null,
  scorecardDeliverables,
  boardBuckets = null,
  showWeekToggle = false,
  canManualComplete = false,
  viewingAll = false,
}: Props) {
  const router = useRouter();
  const isAttorney = mode === "attorney";
  const switcherPath = basePath ?? (isAttorney ? "/performance/attorney" : "/performance/my-work");
  const weekCap = currentWeekStart ?? weekStart;
  const switcherLabel =
    personSwitcherLabel ?? (isAttorney ? "Attorney" : "Paralegal");

  function boardHref(nextWeek: string, personId?: string | null) {
    const params = new URLSearchParams();
    const person =
      personId === undefined ? (viewingAll ? PERSON_SWITCHER_ALL : selectedPerson?.id) : personId;
    if (person && canBrowsePeople) params.set("person", person);
    if (nextWeek) params.set("week", nextWeek);
    const qs = params.toString();
    return qs ? `${switcherPath}?${qs}` : switcherPath;
  }

  function goWeek(next: string) {
    router.push(boardHref(next));
  }

  const [deliverables, setDeliverables] = useState(initialDeliverables);
  const [commitments, setCommitments] = useState(initialCommitments);
  /** Board Committed table only — does not navigate the page / remount scorecard. */
  const [committedViewWeek, setCommittedViewWeek] = useState(weekStart);
  const isCommittedCurrentWeek = committedViewWeek === weekCap;
  /** Committed board can look one week ahead to see what's entered before the week starts. */
  const isCommittedFutureWeek = committedViewWeek > weekCap;
  const isIdentifyCurrentWeek = weekStart === weekCap;
  /** Identify lets people look one week ahead to plan before the week arrives. */
  const isIdentifyFutureWeek = weekStart > weekCap;
  const latestIdentifyWeek = shiftWeekStart(weekCap, 1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [similarDuplicate, setSimilarDuplicate] = useState<{
    existing: PerformanceDeliverable;
    proposed: Partial<PerformanceDeliverable>;
    confirm: () => void;
  } | null>(null);
  const [coverOthers, setCoverOthers] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [expandedNoteIds, setExpandedNoteIds] = useState<Set<string>>(() => new Set());
  const [draftNotes, setDraftNotes] = useState("");
  const [draftExpectedDate, setDraftExpectedDate] = useState("");
  const [draftCategory, setDraftCategory] = useState<
    ParalegalCategoryKey | AttorneyIdentifyCategoryKey | PerformanceDeliverableType
  >("other");
  const [draftLitEventKind, setDraftLitEventKind] = useState<LitEventKind | "">("");
  const [draftSubType, setDraftSubType] = useState("");
  const [showTypeCol, setShowTypeCol] = useState(false);
  const [showSubtypeCol, setShowSubtypeCol] = useState(false);
  /** Floating Add work panel on attorney/paralegal Output boards. */
  const [addWorkOpen, setAddWorkOpen] = useState(false);
  /** Hidden synthetic DocketFlow rows after Remove (until refresh rebuilds buckets). */
  const [hiddenSyntheticIds, setHiddenSyntheticIds] = useState<Set<string>>(() => new Set());
  const [boardSort, setBoardSort] = useState<
    Partial<Record<"thisWeek" | "backlog", { key: BoardColKey; dir: "asc" | "desc" }>>
  >({});
  /**
   * Column filters: Committed + In progress share one set so filtering Origin/Category/etc.
   * once applies to both tables. Identify keeps its own.
   */
  const [boardFilter, setBoardFilter] = useState<
    Partial<Record<"board" | "identify", Partial<Record<BoardColKey, string[]>>>>
  >({});

  // PersonSwitcher uses client navigation; remount isn't guaranteed — reset board when person changes.
  useEffect(() => {
    setDeliverables(initialDeliverables);
    setCommitments(initialCommitments);
    setCommittedViewWeek(weekStart);
    // Only when the selected person changes; arrays are new every server render.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [selectedPerson?.id]);

  useEffect(() => {
    setCommittedViewWeek(weekStart);
  }, [weekStart]);

  const identifyWeekNav = showWeekToggle && panel === "identify" ? (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label="Previous week"
        onClick={() => goWeek(shiftWeekStart(weekStart, -1))}
      >
        ←
      </Button>
      <div className="min-w-[11rem] text-center">
        <div className="text-sm font-semibold text-navy-950">{formatWeekRangeLabel(weekStart)}</div>
        <div className="text-xs text-muted-foreground">
          Week of {weekStart}
          {isIdentifyCurrentWeek ? " · Current week" : isIdentifyFutureWeek ? " · Next week" : ""}
        </div>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label="Next week"
        disabled={weekStart >= latestIdentifyWeek}
        onClick={() => goWeek(shiftWeekStart(weekStart, 1))}
      >
        →
      </Button>
    </div>
  ) : null;

  const committedWeekNav = showWeekToggle && panel === "board" ? (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label="Previous week"
        onClick={() => setCommittedViewWeek((w) => shiftWeekStart(w, -1))}
      >
        ←
      </Button>
      <div className="min-w-[11rem] text-center">
        <div className="text-sm font-semibold text-navy-950">
          {formatWeekRangeLabel(committedViewWeek)}
        </div>
        <div className="text-xs text-muted-foreground">
          Week of {committedViewWeek}
          {isCommittedCurrentWeek ? " · Current week" : isCommittedFutureWeek ? " · Next week" : ""}
        </div>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label="Next week"
        disabled={committedViewWeek >= shiftWeekStart(weekCap, 1)}
        onClick={() => setCommittedViewWeek((w) => shiftWeekStart(w, 1))}
      >
        →
      </Button>
    </div>
  ) : null;
  const [form, setForm] = useState({
    caseId: "",
    category: "demand_sent" as ParalegalCategoryKey | AttorneyIdentifyCategoryKey,
    litEventKind: "" as LitEventKind | "",
    /** Deposition party role or free-form hearing sub-type. */
    subType: "",
    requestedCompletionDate: "",
    notes: "",
  });

  const sortedCases = useMemo(() => sortCasesByNumber(caseOptions), [caseOptions]);
  const visibleCases = useMemo(() => {
    if (coverOthers || !selectedPerson) return sortedCases;
    return sortedCases.filter((c) =>
      isAttorney ? c.attorneyId === selectedPerson.id : c.paralegalId === selectedPerson.id,
    );
  }, [sortedCases, coverOthers, selectedPerson, isAttorney]);

  const commitmentByDeliverable = useMemo(() => {
    const map = new Map<string, PerformanceCommitment>();
    for (const c of commitments) {
      if (c.outcome === "promised" || c.outcome === "completed") {
        map.set(c.deliverableId, c);
      }
    }
    return map;
  }, [commitments]);

  const boardDeliverables = useMemo(() => {
    if (isAttorney) return deliverables;
    return deliverables.filter(isVisibleOnParalegalBoard);
  }, [deliverables, isAttorney]);

  const committedIdsForViewWeek = useMemo(() => {
    return new Set(
      commitments
        .filter((c) => c.weekStart === committedViewWeek && c.outcome !== "cancelled")
        .map((c) => c.deliverableId),
    );
  }, [commitments, committedViewWeek]);

  const isOpenRow = (d: PerformanceDeliverable) =>
    d.workflowStatus !== "done" && d.workflowStatus !== "cancelled";

  /**
   * Open backlog / in-progress rows whose expected completion falls in the week being
   * viewed — they belong in Committed for that week (not left under In progress).
   */
  const localById = useMemo(() => new Map(deliverables.map((d) => [d.id, d])), [deliverables]);
  const withLocalEdit = (row: PerformanceDeliverable) => localById.get(row.id) ?? row;

  const expectedInViewWeek = useMemo(() => {
    const fromBuckets = boardBuckets?.backlog ?? [];
    const fromDeliverables = boardDeliverables.filter((d) => d.workflowStatus === "backlog");
    const byId = new Map<string, PerformanceDeliverable>();
    for (const d of [...fromBuckets, ...fromDeliverables]) {
      const row = withLocalEdit(d);
      if (!isOpenRow(row)) continue;
      if (deliverableLooksLikeHold(row)) continue;
      if (!inWeek(expectedCompletionYmd(row), committedViewWeek)) continue;
      byId.set(row.id, row);
    }
    return [...byId.values()];
  }, [boardBuckets, boardDeliverables, committedViewWeek, localById]);

  /**
   * Next week (planning ahead): everything still open on this week's Committed table carries
   * over automatically (it drops off once marked complete), plus open items committed to /
   * expected in next week.
   */
  const { futureWeekRows, carryoverIds } = useMemo(() => {
    const carryover = new Map<string, PerformanceDeliverable>();
    const planned = new Map<string, PerformanceDeliverable>();
    if (!isCommittedFutureWeek) {
      return { futureWeekRows: [] as PerformanceDeliverable[], carryoverIds: new Set<string>() };
    }
    const currentOpen = boardBuckets
      ? boardBuckets.committed.map(withLocalEdit)
      : boardDeliverables.filter((d) => d.workflowStatus === "committed");
    for (const d of currentOpen) if (isOpenRow(d)) carryover.set(d.id, d);
    for (const d of boardDeliverables) {
      if (!isOpenRow(d)) continue;
      if (committedIdsForViewWeek.has(d.id) || inWeek(expectedCompletionYmd(d), committedViewWeek)) {
        planned.set(d.id, d);
      }
    }
    for (const d of expectedInViewWeek) planned.set(d.id, d);
    return {
      futureWeekRows: [...new Map([...planned, ...carryover]).values()],
      carryoverIds: new Set(carryover.keys()),
    };
  }, [
    boardBuckets,
    boardDeliverables,
    committedIdsForViewWeek,
    committedViewWeek,
    isCommittedFutureWeek,
    expectedInViewWeek,
  ]);

  const thisWeekCommitted = useMemo(() => {
    // Current week can use server buckets (DF synthetics). Prior weeks filter locally
    // so the week arrows only change this table.
    let rows = isCommittedFutureWeek
      ? futureWeekRows
      : isCommittedCurrentWeek && boardBuckets
        ? boardBuckets.committed.map(withLocalEdit)
        : boardDeliverables.filter((d) => {
            if (isNotCompletedBoardDismiss(d)) {
              // Keep dismissed "not completed" rows on the event/planned week.
              return inWeek(d.plannedDate ?? d.identifiedAt ?? d.createdAt, committedViewWeek);
            }
            if (d.workflowStatus === "done") {
              // Done = week of completedAt only (Slack/DF trigger date), never "was committed here".
              return inWeek(d.completedAt, committedViewWeek);
            }
            if (d.workflowStatus === "committed") {
              return isCommittedCurrentWeek ? true : committedIdsForViewWeek.has(d.id);
            }
            return !isCommittedCurrentWeek && committedIdsForViewWeek.has(d.id);
          });
    // Expected completion in the viewed week → Committed (even if still workflowStatus=backlog).
    if (!isCommittedFutureWeek) {
      const byId = new Map(rows.map((d) => [d.id, d]));
      for (const d of expectedInViewWeek) byId.set(d.id, d);
      rows = [...byId.values()];
    }
    return rows
      .filter(
        (d) =>
          !hiddenSyntheticIds.has(d.id) && !omitLateAddFutureExpected(d, committedViewWeek),
      )
      .sort(compareCommittedThisWeek);
  }, [
    boardBuckets,
    boardDeliverables,
    committedViewWeek,
    hiddenSyntheticIds,
    isCommittedCurrentWeek,
    isCommittedFutureWeek,
    futureWeekRows,
    committedIdsForViewWeek,
    expectedInViewWeek,
    localById,
  ]);

  /** Week used for New vs Carryover: board follows the committed week selector; Identify uses URL week. */
  const freshnessWeek = panel === "board" ? committedViewWeek : weekStart;

  /**
   * Origin for a board row — strictly from when the item was created in the system,
   * relative to the viewed week's Monday-noon meeting (not whether it is committed).
   */
  function rowOrigin(d: PerformanceDeliverable): BoardOrigin {
    return boardOriginOf(d, freshnessWeek);
  }
  const backlog = useMemo(() => {
    const rows = boardBuckets
      ? boardBuckets.backlog.map(withLocalEdit)
      : boardDeliverables.filter((d) => d.workflowStatus === "backlog");
    // Rows that moved up into Committed (expected in viewed week / future-week plan) don't repeat here.
    const movedUp = new Set([
      ...expectedInViewWeek.map((d) => d.id),
      ...(isCommittedFutureWeek ? futureWeekRows.map((d) => d.id) : []),
    ]);
    return rows
      .filter(
        (d) =>
          !hiddenSyntheticIds.has(d.id) &&
          !movedUp.has(d.id) &&
          !omitLateAddFutureExpected(d, freshnessWeek),
      )
      .sort(compareByExpectedCompletionDate);
  }, [
    boardBuckets,
    boardDeliverables,
    hiddenSyntheticIds,
    isCommittedFutureWeek,
    futureWeekRows,
    expectedInViewWeek,
    freshnessWeek,
    localById,
  ]);

  async function refresh() {
    if (!selectedPerson) return;
    const params = new URLSearchParams({
      personId: selectedPerson.id,
      asAttorney: isAttorney ? "1" : "0",
      completedSince: shiftWeekStart(lastWeekStart, -12),
    });
    const res = await fetch(`/api/performance/deliverables?${params}`);
    const body = (await res.json()) as { deliverables?: PerformanceDeliverable[]; error?: string };
    if (!res.ok) throw new Error(body.error ?? "Refresh failed");
    setDeliverables(body.deliverables ?? []);
  }

  function resolveCreateFields() {
    const category = form.category;

    if (isSetTrialIdentifyCategory(category)) {
      if (!form.notes.trim()) throw new Error("Add notes with further details.");
      return {
        deliverableType: "lit_event_scheduled" as const,
        hearingType: "trial" as const,
        documentLabel: null,
        litPersonName: null,
        roundNumber: null,
        notes: form.notes.trim(),
      };
    }

    if (category === "lit_event_scheduled") {
      if (!form.litEventKind) throw new Error("Select a Type for the lit event.");
      if (form.litEventKind === "deposition" && !form.subType.trim()) {
        throw new Error("Select a Sub-type for the deposition.");
      }
      if (form.litEventKind === "hearing" && !form.subType.trim()) {
        throw new Error("Enter a Sub-type for the hearing.");
      }
      if (!form.notes.trim()) throw new Error("Add notes with further details.");
      const subType = form.subType.trim() || null;
      return {
        deliverableType: "lit_event_scheduled" as const,
        hearingType: form.litEventKind,
        documentLabel:
          form.litEventKind === "deposition" || form.litEventKind === "hearing" ? subType : null,
        litPersonName: null,
        roundNumber: null,
        notes: form.notes.trim(),
      };
    }

    if (!form.notes.trim()) throw new Error("Add notes with further details.");
    return {
      deliverableType: category as PerformanceDeliverableType,
      documentLabel: null,
      hearingType: null,
      litPersonName: null,
      roundNumber: null,
      notes: form.notes.trim(),
    };
  }

  async function createItem(
    destination: Exclude<CreateDestination, "last_week">,
    allowSimilarNotesDuplicate = false,
  ) {
    setError(null);
    setBusyId(`create:${destination}`);
    try {
      if (!form.caseId) throw new Error("Select a case.");
      if (!form.requestedCompletionDate) {
        throw new Error("Enter an expected completion date — it decides this week vs in progress.");
      }
      const selected = caseOptions.find((c) => c.id === form.caseId);
      const fields = resolveCreateFields();
      const res = await fetch("/api/performance/deliverables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseId: form.caseId,
          caseNumber: selected?.caseNumber ?? "TBD",
          clientNameSnapshot: selected?.clientName,
          deliverableType: fields.deliverableType,
          documentLabel: fields.documentLabel,
          roundNumber: fields.roundNumber,
          litPersonName: fields.litPersonName,
          hearingType: fields.hearingType,
          requestedCompletionDate: form.requestedCompletionDate || null,
          notes: fields.notes,
          attorneyUserId: isAttorney ? selectedPerson?.id ?? selected?.attorneyId : selected?.attorneyId,
          assigneeUserId: isAttorney
            ? selected?.paralegalId
            : selectedPerson?.id ?? selected?.paralegalId,
          allowSimilarNotesDuplicate,
        }),
      });
      const body = (await res.json()) as {
        deliverable?: PerformanceDeliverable;
        error?: string;
        code?: string;
        existing?: PerformanceDeliverable;
        proposed?: Partial<PerformanceDeliverable>;
      };
      if (res.status === 409 && body.code === "similar_duplicate" && body.existing) {
        setSimilarDuplicate({
          existing: body.existing,
          proposed: body.proposed ?? {},
          confirm: () => {
            setSimilarDuplicate(null);
            void createItem(destination, true);
          },
        });
        return;
      }
      if (!res.ok) throw new Error(body.error ?? "Create failed");
      let deliverable = body.deliverable;
      if (!deliverable) throw new Error("Create failed");

      if (destination === "this_week") {
        const commitRes = await fetch(`/api/performance/deliverables/${deliverable.id}/commit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ weekStart }),
        });
        const commitBody = (await commitRes.json()) as {
          deliverable?: PerformanceDeliverable;
          commitment?: PerformanceCommitment;
          error?: string;
        };
        if (!commitRes.ok) throw new Error(commitBody.error ?? "Commit failed");
        if (commitBody.deliverable) deliverable = commitBody.deliverable;
        if (commitBody.commitment) setCommitments((prev) => [...prev, commitBody.commitment!]);
      }

      setDeliverables((prev) => [deliverable!, ...prev.filter((d) => d.id !== deliverable!.id)]);
      setForm((f) => ({
        ...f,
        caseId: "",
        litEventKind: "",
        subType: "",
        requestedCompletionDate: "",
        notes: "",
      }));
      // Board buckets come from the server — refresh so the new row shows in Committed / In progress.
      if (panel === "board") router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Create failed");
    } finally {
      setBusyId(null);
    }
  }

  async function commit(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/performance/deliverables/${id}/commit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ weekStart }),
      });
      const body = (await res.json()) as {
        deliverable?: PerformanceDeliverable;
        commitment?: PerformanceCommitment;
        error?: string;
      };
      if (!res.ok) throw new Error(body.error ?? "Commit failed");
      if (body.deliverable) {
        setDeliverables((prev) => prev.map((d) => (d.id === id ? body.deliverable! : d)));
      }
      if (body.commitment) setCommitments((prev) => [...prev, body.commitment!]);
      if (boardBuckets) router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Commit failed");
    } finally {
      setBusyId(null);
    }
  }

  async function moveToInProgress(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const commitment = commitmentByDeliverable.get(id);
      const res = await fetch(`/api/performance/deliverables/${id}/uncommit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commitmentId: commitment?.id ?? null }),
      });
      const body = (await res.json()) as { deliverable?: PerformanceDeliverable; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Move failed");
      if (body.deliverable) {
        setDeliverables((prev) => prev.map((d) => (d.id === id ? body.deliverable! : d)));
      }
      setCommitments((prev) =>
        prev.map((c) =>
          c.deliverableId === id && c.outcome === "promised" ? { ...c, outcome: "moved" } : c,
        ),
      );
      if (boardBuckets) router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Move failed");
    } finally {
      setBusyId(null);
    }
  }

  function resolveEditClassificationFields() {
    const category = draftCategory;
    if (isSetTrialIdentifyCategory(category)) {
      return {
        deliverableType: "lit_event_scheduled" as const,
        hearingType: "trial" as const,
        documentLabel: null as string | null,
      };
    }
    if (category === "lit_event_scheduled") {
      if (!draftLitEventKind) throw new Error("Select a Type for the lit event.");
      if (draftLitEventKind === "deposition" && !draftSubType.trim()) {
        throw new Error("Select a Sub-type for the deposition.");
      }
      if (draftLitEventKind === "hearing" && !draftSubType.trim()) {
        throw new Error("Enter a Sub-type for the hearing.");
      }
      const subType = draftSubType.trim() || null;
      return {
        deliverableType: "lit_event_scheduled" as const,
        hearingType: draftLitEventKind,
        documentLabel:
          draftLitEventKind === "deposition" || draftLitEventKind === "hearing" ? subType : null,
      };
    }
    return {
      deliverableType: category as PerformanceDeliverableType,
      hearingType: null as string | null,
      documentLabel: null as string | null,
    };
  }

  function startEditRow(d: PerformanceDeliverable) {
    if (isSyntheticBoardDeliverable(d.id)) return;
    if (d.workflowStatus === "done" || d.workflowStatus === "cancelled") return;
    setEditingId(d.id);
    setDraftNotes(d.notes ?? "");
    setDraftExpectedDate(expectedCompletionYmd(d) ?? "");
    setDraftCategory(editCategoryFromDeliverable(d));
    setDraftLitEventKind(editLitKindFromDeliverable(d));
    setDraftSubType(editSubTypeFromDeliverable(d));
  }

  function cancelEditRow() {
    setEditingId(null);
    setDraftNotes("");
    setDraftExpectedDate("");
    setDraftCategory("other");
    setDraftLitEventKind("");
    setDraftSubType("");
  }

  async function saveEditRow(id: string, allowSimilarNotesDuplicate = false) {
    const current =
      deliverables.find((d) => d.id === id) ??
      boardBuckets?.committed.find((d) => d.id === id) ??
      boardBuckets?.backlog.find((d) => d.id === id);
    if (!current) {
      cancelEditRow();
      return;
    }
    const nextNotes = draftNotes.trim();
    const previousNotes = (current.notes ?? "").trim();
    const nextDate = draftExpectedDate.trim();
    const previousDate = expectedCompletionYmd(current) ?? "";
    if (!nextDate) {
      setError("Expected completion date is required.");
      return;
    }
    let classification: ReturnType<typeof resolveEditClassificationFields>;
    try {
      classification = resolveEditClassificationFields();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid category/type");
      return;
    }
    if (!nextNotes) {
      setError("Add notes with further details.");
      return;
    }

    const notesChanged = nextNotes !== previousNotes;
    const dateChanged = nextDate !== previousDate;
    const typeChanged = classification.deliverableType !== current.deliverableType;
    const hearingChanged = (classification.hearingType ?? null) !== (current.hearingType ?? null);
    const documentChanged =
      (classification.documentLabel ?? null) !== (current.documentLabel ?? null);
    const classificationChanged = typeChanged || hearingChanged || documentChanged;
    if (!notesChanged && !dateChanged && !classificationChanged) {
      cancelEditRow();
      return;
    }

    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/performance/deliverables/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(notesChanged || classificationChanged ? { notes: nextNotes || null } : {}),
          ...(dateChanged ? { requestedCompletionDate: nextDate } : {}),
          ...(classificationChanged
            ? {
                deliverableType: classification.deliverableType,
                hearingType: classification.hearingType,
                documentLabel: classification.documentLabel,
              }
            : {}),
          allowSimilarNotesDuplicate,
        }),
      });
      const body = (await res.json()) as {
        deliverable?: PerformanceDeliverable;
        error?: string;
        code?: string;
        existing?: PerformanceDeliverable;
        proposed?: Partial<PerformanceDeliverable>;
      };
      if (res.status === 409 && body.code === "similar_duplicate" && body.existing) {
        setSimilarDuplicate({
          existing: body.existing,
          proposed: body.proposed ?? {},
          confirm: () => {
            setSimilarDuplicate(null);
            void saveEditRow(id, true);
          },
        });
        return;
      }
      if (!res.ok) throw new Error(body.error ?? "Save failed");
      let updated = body.deliverable;
      if (updated) {
        setDeliverables((prev) => prev.map((d) => (d.id === id ? updated! : d)));
      }

      // Match Identify placement: date in the board/identify week ↔ committed; later → backlog.
      if (dateChanged && updated) {
        const placementWeek = panel === "board" ? committedViewWeek : weekStart;
        const dest = destinationFromRequestedDate(nextDate, placementWeek);
        if (dest === "this_week" && updated.workflowStatus === "backlog") {
          const commitRes = await fetch(`/api/performance/deliverables/${id}/commit`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ weekStart: placementWeek, plannedDate: nextDate }),
          });
          const commitBody = (await commitRes.json()) as {
            deliverable?: PerformanceDeliverable;
            commitment?: PerformanceCommitment;
            error?: string;
          };
          if (!commitRes.ok) throw new Error(commitBody.error ?? "Commit failed");
          if (commitBody.deliverable) {
            updated = commitBody.deliverable;
            setDeliverables((prev) => prev.map((d) => (d.id === id ? updated! : d)));
          }
          if (commitBody.commitment) setCommitments((prev) => [...prev, commitBody.commitment!]);
        } else if (dest === "backlog" && updated.workflowStatus === "committed") {
          const commitment = commitmentByDeliverable.get(id);
          const uncommitRes = await fetch(`/api/performance/deliverables/${id}/uncommit`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ commitmentId: commitment?.id ?? null }),
          });
          const uncommitBody = (await uncommitRes.json()) as {
            deliverable?: PerformanceDeliverable;
            error?: string;
          };
          if (!uncommitRes.ok) throw new Error(uncommitBody.error ?? "Move failed");
          if (uncommitBody.deliverable) {
            updated = uncommitBody.deliverable;
            setDeliverables((prev) => prev.map((d) => (d.id === id ? updated! : d)));
          }
          setCommitments((prev) =>
            prev.map((c) =>
              c.deliverableId === id && c.outcome === "promised" ? { ...c, outcome: "moved" } : c,
            ),
          );
        }
        if (boardBuckets) router.refresh();
      } else if (boardBuckets) {
        router.refresh();
      }

      cancelEditRow();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmSyntheticDocket(d: PerformanceDeliverable) {
    if (!d.docketEventId || !d.caseId) return;
    setBusyId(d.id);
    setError(null);
    try {
      const res = await fetch("/api/performance/confirm-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseId: d.caseId,
          caseNumber: d.caseNumber,
          clientName: d.clientNameSnapshot,
          deliverableType: d.deliverableType,
          docketEventId: d.docketEventId,
          eventTitle: d.documentLabel || d.identityLabel,
          attorneyUserId: d.attorneyUserId,
          assigneeUserId: d.assigneeUserId,
          completedAt: d.plannedDate ? `${d.plannedDate}T18:00:00.000Z` : null,
          notes: "Confirmed from board (DocketFlow calendar)",
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Confirm failed");
      setHiddenSyntheticIds((prev) => new Set(prev).add(d.id));
      if (boardBuckets) router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Confirm failed");
    } finally {
      setBusyId(null);
    }
  }

  async function removeSyntheticDocket(d: PerformanceDeliverable) {
    if (!d.docketEventId || !d.caseId) return;
    if (
      !window.confirm(
        `Mark this DocketFlow calendar item as not completed? It stays on that week’s board (pinned at the bottom). If you dismiss after ${mondayMeetingCutoffLabel()}, it still counts toward Committed for the week; before that cutoff it drops from the locked plan.`,
      )
    ) {
      return;
    }
    setBusyId(d.id);
    setError(null);
    try {
      const res = await fetch("/api/performance/dismiss-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidateId: d.id,
          personId:
            selectedPerson?.id ?? (isAttorney ? d.attorneyUserId : d.assigneeUserId) ?? undefined,
          role: isAttorney ? "attorney" : "paralegal",
          caseId: d.caseId,
          caseNumber: d.caseNumber,
          clientName: d.clientNameSnapshot,
          deliverableType: d.deliverableType,
          docketEventId: d.docketEventId,
          eventTitle: d.documentLabel || d.identityLabel,
          plannedDate: d.plannedDate,
          attorneyUserId: d.attorneyUserId,
          assigneeUserId: d.assigneeUserId,
          reason: "Dismissed from weekly goal progress — not completed",
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Remove failed");
      setHiddenSyntheticIds((prev) => new Set(prev).add(d.id));
      if (boardBuckets) router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Remove failed");
    } finally {
      setBusyId(null);
    }
  }

  async function updateDisbursementPlan(
    d: PerformanceDeliverable,
    plan: "This Week" | "Next Week",
  ) {
    if (!d.caseId) return;
    if (
      !d.id.startsWith("disbursement-plan:") &&
      !(d.deliverableType === "disbursement" && (d.notes ?? "").includes("Results plan:"))
    ) {
      return;
    }
    setBusyId(d.id);
    setError(null);
    try {
      const res = await fetch("/api/performance/disbursement-plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caseId: d.caseId, plan }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Plan update failed");
      if (boardBuckets) router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Plan update failed");
    } finally {
      setBusyId(null);
    }
  }

  async function cancelItem(id: string) {
    if (
      !window.confirm(
        `Mark this as not completed? It stays on that week’s board (pinned at the bottom). After ${mondayMeetingCutoffLabel()} it still counts toward Committed; before that cutoff it drops from the locked plan.`,
      )
    ) {
      return;
    }
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/performance/deliverables/${id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Dismissed from weekly goal progress — not completed" }),
      });
      const body = (await res.json()) as { deliverable?: PerformanceDeliverable; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Remove failed");
      setDeliverables((prev) => prev.filter((d) => d.id !== id));
      setCommitments((prev) =>
        prev.map((c) =>
          c.deliverableId === id && c.outcome === "promised" ? { ...c, outcome: "cancelled" } : c,
        ),
      );
      if (boardBuckets) router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Remove failed");
    } finally {
      setBusyId(null);
    }
  }

  async function complete(id: string) {
    setBusyId(id);
    setError(null);
    try {
      const commitment = commitmentByDeliverable.get(id);
      // Credit the day the work happened / was planned — not the Confirm click.
      const target = deliverables.find((x) => x.id === id);
      const eventDay = target ? expectedCompletionYmd(target) : null;
      const today = chicagoTodayYmd();
      const isLitAttendance =
        target?.deliverableType === "deposition" ||
        target?.deliverableType === "mediation" ||
        target?.deliverableType === "hearing" ||
        target?.deliverableType === "hearing_trial";
      const isFilingCredit =
        target?.deliverableType === "lawsuit_filed" ||
        target?.deliverableType === "demand_sent" ||
        target?.deliverableType === "discovery_responses";
      const plannedCredit =
        (isLitAttendance || isFilingCredit) && eventDay && eventDay <= today
          ? `${eventDay}T18:00:00.000Z`
          : null;
      // Monday before noon still belongs to last week. An older expected date would
      // file the completion in an earlier week, so it would miss last week's list.
      const priorSunday = priorWeekEndBeforeMondayNoon();
      const lastWeekMonday = priorSunday ? shiftWeekStart(weekStartMondayCt(), -1) : null;
      const creditAt =
        plannedCredit && lastWeekMonday && eventDay && eventDay < lastWeekMonday
          ? `${priorSunday}T18:00:00.000Z`
          : plannedCredit;
      const res = await fetch(`/api/performance/deliverables/${id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commitmentId: commitment?.id ?? null,
          completedAt: creditAt,
        }),
      });
      const body = (await res.json()) as { deliverable?: PerformanceDeliverable; error?: string };
      if (!res.ok) throw new Error(body.error ?? "Complete failed");
      if (body.deliverable) {
        setDeliverables((prev) => prev.map((d) => (d.id === id ? body.deliverable! : d)));
      }
      await refresh();
      if (boardBuckets) router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Complete failed");
    } finally {
      setBusyId(null);
    }
  }

  function renderWorkTable(
    rows: PerformanceDeliverable[],
    mode: "thisWeek" | "backlog",
    opts?: { filterOptionRows?: PerformanceDeliverable[] },
  ) {
    const sort = boardSort[mode];
    const filterScope = panel === "identify" ? "identify" : "board";
    const filters = boardFilter[filterScope] ?? {};
    const filterOptionRows = opts?.filterOptionRows ?? rows;
    const colCount = 10 + (showTypeCol ? 1 : 0) + (showSubtypeCol ? 1 : 0) + 1;

    function cellValue(d: PerformanceDeliverable, key: BoardColKey): string {
      switch (key) {
        case "paralegal":
          return d.assigneeUserId ? nameById[d.assigneeUserId] ?? "" : "";
        case "attorney":
          return d.attorneyUserId ? nameById[d.attorneyUserId] ?? "" : "";
        case "category":
          return boardCategoryLabel(d);
        case "type":
          return boardTypeLabel(d) ?? "";
        case "subtype":
          return boardSubtypeLabel(d) ?? "";
        case "caseNumber":
          return d.caseNumber ?? "";
        case "client":
          return d.clientNameSnapshot ?? "";
        case "started": {
          const ageDays = daysSinceCreated(d);
          return ageDays == null ? "" : `${ageDays}d`;
        }
        case "expectedCompletion":
          return formatExpectedMd(expectedCompletionYmd(d)) ?? "";
        case "status":
          return statusLabel(d, mode, { isCurrentWeek: isCommittedCurrentWeek });
        case "freshness":
          return ORIGIN_LABEL[rowOrigin(d)];
        case "notes":
          return d.notes ?? "";
        default:
          return "";
      }
    }

    function toggleSort(key: BoardColKey) {
      setBoardSort((prev) => {
        const current = prev[mode];
        if (!current || current.key !== key) return { ...prev, [mode]: { key, dir: "asc" } };
        if (current.dir === "asc") return { ...prev, [mode]: { key, dir: "desc" } };
        const next = { ...prev };
        delete next[mode];
        return next;
      });
    }

    function setFilter(key: BoardColKey, values: string[]) {
      setBoardFilter((prev) => ({
        ...prev,
        [filterScope]: { ...(prev[filterScope] ?? {}), [key]: values },
      }));
    }

    const filterOptions: Partial<Record<BoardColKey, string[]>> = {};
    {
      const keys: BoardColKey[] = [
        "paralegal",
        "attorney",
        "category",
        "type",
        "subtype",
        "caseNumber",
        "client",
        "started",
        "expectedCompletion",
        "status",
        "freshness",
        "notes",
      ];
      for (const key of keys) {
        if (key === "freshness") {
          filterOptions[key] = ["New", "Late add", "Carryover"];
          continue;
        }
        const values = new Set<string>();
        // Board tables share options across Committed + In progress so a value that
        // only exists in one table still appears in both filter dropdowns.
        for (const d of filterOptionRows ?? []) {
          let raw = "";
          if (key === "status") {
            // Mode-independent so both headers list the same Status choices.
            if (isNotCompletedBoardDismiss(d)) raw = "Removed";
            else if (d.workflowStatus === "done") raw = "Done";
            else if (d.workflowStatus === "backlog") raw = "In progress";
            else if (d.workflowStatus === "committed") {
              raw = isCommittedCurrentWeek === false ? "Committed" : "This week";
            } else raw = d.workflowStatus ?? "";
          } else {
            raw = cellValue(d, key).trim();
          }
          if (raw) values.add(raw);
        }
        filterOptions[key] = [...values].sort((a, b) =>
          a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }),
        );
      }
    }

    const filtered = (rows ?? []).filter((d) =>
      (Object.entries(filters) as Array<[BoardColKey, string[] | undefined]>).every(([key, values]) => {
        if (!values || values.length === 0) return true;
        const cell = cellValue(d, key).trim();
        return values.some((value) => value.trim() === cell);
      }),
    );

    const sorted = [...filtered].sort((a, b) => {
      // Committed this week: Done rows always stay above open commitments.
      if (mode === "thisWeek") {
        const aDone = a.workflowStatus === "done" ? 0 : 1;
        const bDone = b.workflowStatus === "done" ? 0 : 1;
        if (aDone !== bDone) return aDone - bDone;
      }
      if (!sort) {
        return mode === "thisWeek" ? compareByExpectedCompletionDate(a, b) : 0;
      }
      if (sort.key === "started") {
        const aDays = daysSinceCreated(a) ?? -1;
        const bDays = daysSinceCreated(b) ?? -1;
        return sort.dir === "asc" ? aDays - bDays : bDays - aDays;
      }
      if (sort.key === "freshness") {
        const rank = (d: PerformanceDeliverable) => ORIGIN_RANK[rowOrigin(d)];
        const cmp = rank(a) - rank(b);
        return sort.dir === "asc" ? cmp : -cmp;
      }
      if (sort.key === "expectedCompletion") {
        const aDate = expectedCompletionYmd(a) ?? "";
        const bDate = expectedCompletionYmd(b) ?? "";
        if (aDate !== bDate) {
          if (!aDate) return sort.dir === "asc" ? 1 : -1;
          if (!bDate) return sort.dir === "asc" ? -1 : 1;
          const cmp = aDate.localeCompare(bDate);
          return sort.dir === "asc" ? cmp : -cmp;
        }
        return 0;
      }
      if (sort.key === "caseNumber") {
        const cmp = (a.caseNumber || "").localeCompare(b.caseNumber || "", undefined, { numeric: true });
        return sort.dir === "asc" ? cmp : -cmp;
      }
      const cmp = cellValue(a, sort.key).localeCompare(cellValue(b, sort.key), undefined, {
        sensitivity: "base",
        numeric: true,
      });
      return sort.dir === "asc" ? cmp : -cmp;
    });

    function SortHead({
      col,
      label,
      className,
    }: {
      col: BoardColKey;
      label: string;
      className?: string;
    }) {
      const active = sort?.key === col;
      const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
      const options = filterOptions[col] ?? [];
      const selected = filters[col] ?? [];
      return (
        <TableHead className={cn("h-auto align-top", className)}>
          <div className="flex flex-col gap-1">
            <button
              type="button"
              className="flex h-8 w-full items-start gap-1 text-left text-[11px] font-semibold uppercase tracking-wide hover:text-navy-900"
              onClick={() => toggleSort(col)}
            >
              <span className="min-w-0 leading-tight">{label}</span>
              <Icon className="mt-0.5 h-3 w-3 shrink-0 opacity-60" aria-hidden />
            </button>
            <ColumnMultiFilter
              label={label}
              options={options}
              selected={selected}
              onChange={(values) => setFilter(col, values)}
            />
          </div>
        </TableHead>
      );
    }

    return (
      <div className="space-y-2">
        <Table className="table-fixed w-full [&_th]:px-2 [&_td]:px-2 [&_td]:py-2.5">
          <TableHeader>
            <TableRow>
              {/* Fixed rem widths on compact cols; Notes has no width so it takes the leftover page room. */}
              {SortHead({ col: "paralegal", label: "Paralegal", className: "w-[7rem]" })}
              {SortHead({ col: "attorney", label: "Attorney", className: "w-[7.5rem]" })}
              {SortHead({ col: "freshness", label: "Origin", className: "w-[6.25rem]" })}
              {SortHead({ col: "category", label: "Category", className: "w-[12.5rem]" })}
              {showTypeCol ? SortHead({ col: "type", label: "Type", className: "w-[6.5rem]" }) : null}
              {showSubtypeCol ? SortHead({ col: "subtype", label: "Subtype", className: "w-[6.5rem]" }) : null}
              {SortHead({ col: "caseNumber", label: "Case #", className: "w-[4.25rem]" })}
              {SortHead({ col: "client", label: "Client", className: "w-[8rem]" })}
              {SortHead({ col: "started", label: "Days", className: "w-[3.25rem]" })}
              {SortHead({ col: "expectedCompletion", label: "Expected", className: "w-[7rem]" })}
              {SortHead({ col: "status", label: "Status", className: "w-[5.5rem]" })}
              {SortHead({ col: "notes", label: "Notes", className: "min-w-[14rem]" })}
              <TableHead className="h-auto w-[5.75rem] align-top" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((d, index) => {
              const ageDays = daysSinceCreated(d);
              const createdDay = createdYmd(d);
              const originalYmd = originalPlannedYmd(d);
              const expectedYmd = expectedCompletionYmd(d);
              const expectedPast = isPastExpectedOpen(d, expectedYmd);
              const originalDiffers =
                Boolean(originalYmd && expectedYmd && originalYmd !== expectedYmd);
              const isDoneThisWeek = mode === "thisWeek" && d.workflowStatus === "done";
              const isNotCompleted = isNotCompletedBoardDismiss(d);
              const canAct =
                !isDoneThisWeek &&
                !isNotCompleted &&
                !isSyntheticBoardDeliverable(d.id) &&
                (d.workflowStatus === "backlog" || d.workflowStatus === "committed");
              const isEditing = editingId === d.id;
              const notesExpanded = expandedNoteIds.has(d.id);
              const noteText = d.notes?.trim() ?? "";
              const noteNeedsExpand = noteText.length > 42 || noteText.includes("\n");
              const isTrialSet = isTrialScheduledDeliverable(d);
              const category = boardCategoryLabel(d);
              const typeText = boardTypeLabel(d);
              const subtypeText = boardSubtypeLabel(d);
              const isHold = deliverableLooksLikeHold(d);
              const origin = rowOrigin(d);
              return (
                <TableRow
                  key={d.id || `row-${index}`}
                  className={
                    isNotCompleted
                      ? "bg-rose-50/70"
                      : isHold
                        ? "bg-amber-50/90"
                        : isTrialSet
                          ? "bg-slate-50/90"
                          : isDoneThisWeek
                            ? "bg-emerald-50/40"
                            : undefined
                  }
                >
                  <TableCell className="truncate" title={d.assigneeUserId ? nameById[d.assigneeUserId] : undefined}>
                    {d.assigneeUserId ? nameById[d.assigneeUserId] ?? "—" : "—"}
                  </TableCell>
                  <TableCell className="truncate" title={d.attorneyUserId ? nameById[d.attorneyUserId] : undefined}>
                    {d.attorneyUserId ? nameById[d.attorneyUserId] ?? "—" : "—"}
                  </TableCell>
                  <TableCell className="align-middle">
                    {origin === "new" ? (
                      <Badge
                        variant="outline"
                        className="h-5 justify-center border-sky-500 bg-sky-50 px-1.5 py-0 text-[10px] font-medium leading-none text-sky-900"
                        title={`Created after the prior Monday noon and before Monday noon of ${freshnessWeek}`}
                      >
                        New
                      </Badge>
                    ) : origin === "late_add" ? (
                      <Badge
                        variant="outline"
                        className="h-5 justify-center border-amber-500 bg-amber-50 px-1.5 py-0 text-[10px] font-medium leading-none text-amber-900"
                        title={`Created after Monday noon of ${freshnessWeek} — identified after the meeting`}
                      >
                        Late add
                      </Badge>
                    ) : (
                      <span
                        className="text-[11px] text-muted-foreground"
                        title="Created before the prior Monday noon, or imported from a goals sheet"
                      >
                        Carryover
                      </span>
                    )}
                  </TableCell>
                  <TableCell
                    className={cn(isEditing ? "overflow-visible" : "truncate")}
                    title={
                      isEditing
                        ? undefined
                        : isNotCompleted
                          ? d.cancelReason || d.notes || "Marked not completed — does not count"
                          : isTrialSet
                            ? "Trial setting — tracked as Set Trial, not Lit Events"
                            : category
                    }
                  >
                    {isEditing ? (
                      <div className="flex min-w-[10rem] flex-col gap-1">
                        <select
                          className="h-8 w-full rounded-md border px-1.5 text-xs"
                          value={draftCategory}
                          disabled={busyId === d.id}
                          onChange={(e) => {
                            setDraftCategory(
                              e.target.value as
                                | ParalegalCategoryKey
                                | AttorneyIdentifyCategoryKey
                                | PerformanceDeliverableType,
                            );
                            setDraftLitEventKind("");
                            setDraftSubType("");
                          }}
                        >
                          {!(isAttorney ? ATTORNEY_IDENTIFY_CATEGORIES : PARALEGAL_CATEGORIES).some(
                            (t) => t.key === draftCategory,
                          ) ? (
                            <option value={draftCategory}>
                              {DELIVERABLE_TYPE_LABELS[draftCategory as PerformanceDeliverableType] ??
                                draftCategory}
                            </option>
                          ) : null}
                          {(isAttorney ? ATTORNEY_IDENTIFY_CATEGORIES : PARALEGAL_CATEGORIES).map(
                            (t) => (
                              <option key={t.key} value={t.key}>
                                {t.label}
                              </option>
                            ),
                          )}
                        </select>
                        {isLitEventIdentifyCategory(draftCategory) ? (
                          <select
                            className="h-8 w-full rounded-md border px-1.5 text-xs"
                            value={draftLitEventKind}
                            disabled={busyId === d.id}
                            onChange={(e) => {
                              setDraftLitEventKind(e.target.value as LitEventKind | "");
                              setDraftSubType("");
                            }}
                          >
                            <option value="">Type…</option>
                            {LIT_EVENT_KINDS.map((t) => (
                              <option key={t.key} value={t.key}>
                                {t.label}
                              </option>
                            ))}
                          </select>
                        ) : null}
                        {isLitEventIdentifyCategory(draftCategory) &&
                        draftLitEventKind === "deposition" ? (
                          <select
                            className="h-8 w-full rounded-md border px-1.5 text-xs"
                            value={draftSubType}
                            disabled={busyId === d.id}
                            onChange={(e) => setDraftSubType(e.target.value)}
                          >
                            <option value="">Sub-type…</option>
                            {DEPOSITION_PARTY_ROLES.map((role) => (
                              <option key={role} value={role}>
                                {role}
                              </option>
                            ))}
                          </select>
                        ) : null}
                        {isLitEventIdentifyCategory(draftCategory) &&
                        draftLitEventKind === "hearing" ? (
                          <Input
                            className="h-8 text-xs"
                            value={draftSubType}
                            disabled={busyId === d.id}
                            placeholder="Hearing sub-type"
                            onChange={(e) => setDraftSubType(e.target.value)}
                          />
                        ) : null}
                        {isSetTrialIdentifyCategory(draftCategory) ? (
                          <p className="text-[10px] leading-tight text-muted-foreground">
                            Tracked as Set Trial
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 font-medium">
                        {isHold ? (
                          <span className="inline-flex h-5 shrink-0 items-center rounded-full border border-solid border-amber-600 bg-amber-200 px-2 text-[11px] font-semibold leading-none text-amber-950">
                            HOLD
                          </span>
                        ) : null}
                        <span
                          className={cn(
                            "inline-flex h-5 max-w-full items-center justify-center truncate rounded-full px-2 text-[11px] font-semibold leading-none",
                            boardCategoryBubbleClass(d),
                            (isDoneThisWeek || isNotCompleted) && "opacity-60 line-through",
                          )}
                          title={
                            isTrialSet
                              ? "Trial setting — tracked as Set Trial, not Lit Events"
                              : undefined
                          }
                        >
                          {category}
                        </span>
                      </div>
                    )}
                  </TableCell>
                  {showTypeCol ? (
                    <TableCell className="truncate text-xs text-muted-foreground" title={typeText ?? undefined}>
                      {isEditing && isLitEventIdentifyCategory(draftCategory)
                        ? litEventKindLabel(draftLitEventKind) || "—"
                        : (typeText ?? "—")}
                    </TableCell>
                  ) : null}
                  {showSubtypeCol ? (
                    <TableCell className="truncate text-xs text-muted-foreground" title={subtypeText ?? undefined}>
                      {isEditing ? draftSubType.trim() || "—" : (subtypeText ?? "—")}
                    </TableCell>
                  ) : null}
                  <TableCell className="truncate">
                    {d.caseId ? (
                      <Link className="font-medium text-pink-700 hover:underline" href={`/cases/${d.caseId}`}>
                        {d.caseNumber}
                      </Link>
                    ) : (
                      d.caseNumber
                    )}
                  </TableCell>
                  <TableCell className="truncate" title={d.clientNameSnapshot ?? undefined}>
                    {d.clientNameSnapshot ?? "—"}
                  </TableCell>
                  <TableCell
                    className="text-xs tabular-nums font-medium"
                    title={
                      createdDay
                        ? `Days since created (${formatExpectedMd(createdDay)}) — today minus created date`
                        : undefined
                    }
                  >
                    {ageDays != null ? `${ageDays}d` : "—"}
                  </TableCell>
                  <TableCell className="relative z-10 overflow-visible text-center text-xs tabular-nums">
                    {isEditing ? (
                      <div className="space-y-0.5">
                        <Input
                          type="date"
                          className={cn(
                            "mx-auto h-8 w-[9.5rem] min-w-0 text-xs",
                            draftExpectedDate && draftExpectedDate < chicagoTodayYmd()
                              ? "border-rose-400 text-rose-800"
                              : "",
                          )}
                          value={draftExpectedDate}
                          disabled={busyId === d.id}
                          onChange={(e) => setDraftExpectedDate(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void saveEditRow(d.id);
                            }
                            if (e.key === "Escape") {
                              e.preventDefault();
                              cancelEditRow();
                            }
                          }}
                        />
                        {originalYmd ? (
                          <p className="text-[10px] leading-tight text-muted-foreground">
                            Original {formatExpectedMd(originalYmd)}
                          </p>
                        ) : null}
                        {draftExpectedDate && draftExpectedDate < chicagoTodayYmd() ? (
                          <p className="text-[10px] font-medium leading-tight text-rose-700">
                            Pick a future date
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <div
                        className="text-center"
                        title={
                          expectedPast
                            ? `${expectedYmd ?? ""} — expected date is in the past; update to a future date`
                            : originalDiffers
                              ? `Expected ${expectedYmd}; original ${originalYmd}`
                              : (expectedYmd ?? undefined)
                        }
                      >
                        <span
                          className={cn(
                            "block",
                            expectedPast ? "font-semibold text-rose-700" : undefined,
                          )}
                        >
                          {formatExpectedMd(expectedYmd) ?? "—"}
                        </span>
                        {originalDiffers ? (
                          <span className="mt-0.5 block text-[10px] leading-tight text-muted-foreground">
                            Orig {formatExpectedMd(originalYmd)}
                          </span>
                        ) : null}
                        {expectedPast ? (
                          <span className="mt-0.5 block text-[10px] font-medium leading-tight text-rose-700">
                            Update to a future date
                          </span>
                        ) : null}
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="align-middle">
                    {isDoneThisWeek ? (
                      <Badge
                        variant="success"
                        className="h-5 justify-center gap-0.5 px-1.5 py-0 text-[10px] font-medium leading-none"
                      >
                        <Check className="h-2.5 w-2.5" aria-hidden />
                        Done
                      </Badge>
                    ) : isNotCompleted ? (
                      <Badge
                        variant="outline"
                        className="h-5 w-full justify-center border-rose-400 bg-rose-100 px-1.5 py-0 text-center text-[10px] font-medium leading-none text-rose-950"
                        title={d.cancelReason || d.notes || "Does not count toward weekly goals"}
                      >
                        Removed
                      </Badge>
                    ) : (
                      <Badge
                        variant="outline"
                        className="h-5 justify-center px-1.5 py-0 text-[10px] font-medium leading-none"
                      >
                        {d.workflowStatus === "backlog"
                          ? "In progress"
                          : d.workflowStatus === "committed"
                            ? isCommittedCurrentWeek
                              ? "This week"
                              : "Committed"
                            : d.workflowStatus}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell className="min-w-0 align-middle">
                    {isEditing ? (
                      <Input
                        autoFocus
                        className="h-8 text-xs"
                        value={draftNotes}
                        disabled={busyId === d.id}
                        placeholder="Add notes…"
                        onChange={(e) => setDraftNotes(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void saveEditRow(d.id);
                          }
                          if (e.key === "Escape") {
                            e.preventDefault();
                            cancelEditRow();
                          }
                        }}
                      />
                    ) : (
                      <div className="flex min-w-0 items-start gap-1">
                        {canAct ? (
                          <button
                            type="button"
                            className={cn(
                              "min-w-0 flex-1 rounded px-1 py-0.5 text-left text-xs leading-snug hover:bg-slate-50",
                              notesExpanded ? "whitespace-pre-wrap break-words" : "truncate",
                            )}
                            title={d.notes ? `${d.notes} (click to edit)` : "Click to add notes"}
                            onClick={() => startEditRow(d)}
                          >
                            {d.notes ?? <span className="text-muted-foreground">Add notes…</span>}
                          </button>
                        ) : (
                          <span
                            className={cn(
                              "min-w-0 flex-1 text-xs leading-snug",
                              notesExpanded ? "whitespace-pre-wrap break-words" : "block truncate",
                            )}
                            title={notesExpanded ? undefined : (d.notes ?? undefined)}
                          >
                            {d.notes ?? "—"}
                          </span>
                        )}
                        {noteNeedsExpand ? (
                          <button
                            type="button"
                            className="mt-0.5 shrink-0 rounded px-1 py-0.5 text-[10px] font-medium text-pink-700 hover:bg-pink-50"
                            aria-expanded={notesExpanded}
                            aria-label={notesExpanded ? "Collapse note" : "Expand note"}
                            onClick={(event) => {
                              event.stopPropagation();
                              setExpandedNoteIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(d.id)) next.delete(d.id);
                                else next.add(d.id);
                                return next;
                              });
                            }}
                          >
                            {notesExpanded ? "Collapse" : "Expand"}
                          </button>
                        ) : null}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {isSyntheticBoardDeliverable(d.id) ? (
                      <div className="flex flex-col items-start gap-1">
                        <span className="text-[10px] leading-tight text-muted-foreground">
                          {d.id.startsWith("docket:")
                            ? "DocketFlow"
                            : d.id.startsWith("disbursement-plan:")
                              ? "Results plan"
                              : "Case Tracker"}
                        </span>
                        {d.id.startsWith("docket:") ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 min-w-0 px-1.5 text-xs"
                            disabled={busyId === d.id}
                            onClick={() => void removeSyntheticDocket(d)}
                          >
                            Remove
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                    {canAct && isEditing ? (
                      <div className="flex flex-col gap-1">
                        <Button
                          size="sm"
                          className="h-7 min-w-0 px-1.5 text-xs"
                          disabled={busyId === d.id}
                          onClick={() => void saveEditRow(d.id)}
                        >
                          Save
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 min-w-0 px-1.5 text-xs"
                          disabled={busyId === d.id}
                          onClick={cancelEditRow}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : null}
                    {canAct && !isEditing ? (
                      <div className="flex flex-col gap-1">
                        {canManualComplete ? (
                          <Button
                            size="sm"
                            className="h-7 min-w-0 px-1.5 text-xs"
                            disabled={busyId === d.id}
                            onClick={() => void complete(d.id)}
                          >
                            Complete
                          </Button>
                        ) : null}
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 min-w-0 px-1.5 text-xs"
                          disabled={busyId === d.id}
                          onClick={() => startEditRow(d)}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 min-w-0 px-1.5 text-xs"
                          disabled={busyId === d.id}
                          onClick={() => void cancelItem(d.id)}
                        >
                          Remove
                        </Button>
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
            {sorted.length === 0 ? (
              <TableRow>
                <TableCell colSpan={colCount} className="text-muted-foreground">
                  No items.
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>
    );
  }

  const creating = busyId?.startsWith("create:") ?? false;

  const identifyFormFields = (layout: "page" | "float") => (
    <>
      <div className={layout === "page" ? "md:col-span-2 lg:col-span-1" : undefined}>
        <CasePicker
          cases={visibleCases}
          value={form.caseId}
          onChange={(caseId) => setForm((f) => ({ ...f, caseId }))}
          coverOthers={coverOthers}
          onCoverOthersChange={(next) => {
            setCoverOthers(next);
            setForm((f) => ({ ...f, caseId: "" }));
          }}
          mineLabel="Showing my cases"
          coverLabel="Showing all cases (cover)"
        />
      </div>
      <label className="space-y-1 text-sm">
        <span className="font-medium">Category</span>
        <select
          className="w-full rounded-md border px-3 py-2"
          value={form.category}
          onChange={(e) =>
            setForm((f) => ({
              ...f,
              category: e.target.value as ParalegalCategoryKey | AttorneyIdentifyCategoryKey,
              litEventKind: "",
              subType: "",
            }))
          }
        >
          {(isAttorney ? ATTORNEY_IDENTIFY_CATEGORIES : PARALEGAL_CATEGORIES).map((t) => (
            <option key={t.key} value={t.key}>
              {t.label}
            </option>
          ))}
        </select>
      </label>
      {isLitEventIdentifyCategory(form.category) ? (
        <div className="space-y-1 text-sm">
          <label className="block space-y-1">
            <span className="font-medium">Type</span>
            <select
              className="w-full rounded-md border px-3 py-2"
              value={form.litEventKind}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  litEventKind: e.target.value as LitEventKind | "",
                  subType: "",
                }))
              }
            >
              <option value="">Select…</option>
              {LIT_EVENT_KINDS.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
      {isSetTrialIdentifyCategory(form.category) ? (
        <p
          className={cn(
            "text-xs text-slate-600",
            layout === "page" && "md:col-span-2 lg:col-span-3",
          )}
        >
          Tracked as Set Trial on the board — not Lit Events (not reported on firm weekly totals).
        </p>
      ) : null}
      {isLitEventIdentifyCategory(form.category) && form.litEventKind === "deposition" ? (
        <label className="space-y-1 text-sm">
          <span className="font-medium">Sub-type</span>
          <select
            className="w-full rounded-md border px-3 py-2"
            value={form.subType}
            onChange={(e) => setForm((f) => ({ ...f, subType: e.target.value }))}
          >
            <option value="">Select…</option>
            {DEPOSITION_PARTY_ROLES.map((role) => (
              <option key={role} value={role}>
                {role}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {isLitEventIdentifyCategory(form.category) && form.litEventKind === "hearing" ? (
        <label className="space-y-1 text-sm">
          <span className="font-medium">Sub-type</span>
          <Input
            value={form.subType}
            onChange={(e) => setForm((f) => ({ ...f, subType: e.target.value }))}
            placeholder="Type of hearing"
          />
        </label>
      ) : null}
      <label className="space-y-1 text-sm">
        <span className="inline-flex items-center gap-1.5 font-medium">
          Expected Completion Date
          <span
            className="inline-flex text-muted-foreground"
            title="Required. A date in the current week commits the item for this week; a later date puts it in progress for future weeks."
          >
            <CircleHelp className="h-3.5 w-3.5" aria-hidden />
            <span className="sr-only">
              Required. A date in the current week commits the item for this week; a later date puts it in
              progress for future weeks.
            </span>
          </span>
        </span>
        <Input
          type="date"
          required
          value={form.requestedCompletionDate}
          onChange={(e) => setForm((f) => ({ ...f, requestedCompletionDate: e.target.value }))}
        />
        {form.requestedCompletionDate ? (
          <p className="text-xs text-muted-foreground">
            ({requestedDatePlacementNote(form.requestedCompletionDate, weekStart, isIdentifyFutureWeek)})
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">Required — chooses this week vs in progress.</p>
        )}
      </label>
      <label
        className={cn("space-y-1 text-sm", layout === "page" && "md:col-span-2 lg:col-span-3")}
      >
        <span className="font-medium">Notes</span>
        <Input
          value={form.notes}
          onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          placeholder="Further details"
        />
      </label>
      <div
        className={cn(
          "flex flex-wrap items-end gap-2",
          layout === "page" && "md:col-span-2 lg:col-span-3",
        )}
      >
        <Button
          disabled={creating || !form.caseId || !form.requestedCompletionDate}
          onClick={() => {
            const dest = destinationFromRequestedDate(form.requestedCompletionDate, weekStart);
            void createItem(dest);
          }}
        >
          {busyId === "create:this_week" || busyId === "create:backlog" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : null}
          {form.requestedCompletionDate
            ? destinationFromRequestedDate(form.requestedCompletionDate, weekStart) === "this_week"
              ? isIdentifyFutureWeek
                ? "Add to next week"
                : "Add to this week"
              : "Add to in progress"
            : "Add"}
        </Button>
      </div>
    </>
  );

  const identifyForm = (
    <Card>
      <CardHeader>
        <CardTitle>Identify work</CardTitle>
        <CardDescription>
          {isAttorney ? "Attorney" : "Paralegal"} entry for{" "}
          {selectedPerson?.name ?? "selected person"}. Duplicate check runs across everyone — if the same item
          already exists, creation is blocked. New items show on the Paralegal / Attorney boards (not listed
          here).
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {identifyFormFields("page")}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-navy-950">
            {viewingAll
              ? isAttorney
                ? "All attorneys"
                : "All paralegals"
              : (selectedPerson?.name ?? (isAttorney ? "Attorney" : "Paralegal"))}
            {viewerContactId && selectedPerson?.id === viewerContactId ? " (you)" : ""}
          </h2>
          <p className="text-sm text-muted-foreground">
            {panel === "identify"
              ? isAttorney
                ? "attorney identify"
                : "paralegal identify"
              : isAttorney
                ? "attorney board"
                : "paralegal board"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {identifyWeekNav}
          {canBrowsePeople ? (
            <PersonSwitcher
              people={people}
              selectedId={selectedPerson?.id ?? null}
              basePath={switcherPath}
              label={switcherLabel}
              query={panel === "identify" ? { week: weekStart } : undefined}
              includeAll={panel === "board"}
              allSelected={viewingAll}
            />
          ) : null}
        </div>
      </div>

      {similarDuplicate ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-2xl rounded-lg border bg-white p-4 shadow-xl">
            <h2 className="text-base font-semibold">Possible duplicate</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              These entries match except for the notes. Confirm this is not a duplicate.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {[
                { title: "Existing entry", row: similarDuplicate.existing },
                { title: "This entry", row: similarDuplicate.proposed },
              ].map((item) => (
                <div key={item.title} className="rounded-md border p-3 text-sm">
                  <div className="font-medium">{item.title}</div>
                  <div>Case {item.row.caseNumber ?? "—"}</div>
                  <div>{item.row.deliverableType ?? "—"}</div>
                  <div>{item.row.hearingType || item.row.documentLabel || "—"}</div>
                  <div>Expected {item.row.requestedCompletionDate ?? "—"}</div>
                  <div className="mt-1 whitespace-pre-wrap">{item.row.notes || "No notes"}</div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setSimilarDuplicate(null)}>
                Cancel
              </Button>
              <Button type="button" onClick={() => similarDuplicate.confirm()}>
                Not a duplicate
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {panel === "identify" ? (
        <>
          {identifyForm}
          {error ? <p className="text-sm text-rose-700">{error}</p> : null}
        </>
      ) : (
        <>
          {scorecard && (selectedPerson || viewingAll) ? (
            <PersonScorecardView
              bundle={scorecard}
              deliverables={scorecardDeliverables ?? initialDeliverables}
              nameById={viewingAll ? nameById : undefined}
              personName={
                viewingAll
                  ? isAttorney
                    ? "All attorneys"
                    : "All paralegals"
                  : (selectedPerson?.name ?? "")
              }
            />
          ) : null}

          {selectedPerson && !viewingAll ? (
            <AutoProgressPanel
              role={isAttorney ? "attorney" : "paralegal"}
              personId={selectedPerson.id}
              weekStart={weekStart}
              onApplied={() => router.refresh()}
            />
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Columns:</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => setShowTypeCol((v) => !v)}
              >
                {showTypeCol ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                Type {showTypeCol ? "(shown)" : "(hidden)"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2 text-xs"
                onClick={() => setShowSubtypeCol((v) => !v)}
              >
                {showSubtypeCol ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                Subtype {showSubtypeCol ? "(shown)" : "(hidden)"}
              </Button>
            </div>
          </div>

          <Card>
            <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1.5">
                <CardTitle>
                  {isCommittedCurrentWeek
                    ? "Committed for this week"
                    : `Committed for ${formatWeekRangeLabel(committedViewWeek)}`}
                </CardTitle>
                <CardDescription>
                  {isCommittedCurrentWeek
                    ? boardBuckets && isAttorney
                      ? "Open commitments from any week, plus lit events / settlements for the current week, and backlog items whose expected date falls this week. Completions count in the week of the signal or complete date. Origin is based only on when the item was created: “New” = created in the week before this Monday noon meeting and not already past due, “Late add” = created after that meeting with expected this week (or completed this week with no expected), “Carryover” = created earlier (goals-sheet imports always Carryover). Post-meeting creates due after this week are omitted here and show as New next week. Column filters are shared with In progress below."
                      : "All open commitments (any original week), plus items completed in the current week, and backlog items expected this week. Confirmations count on the Slack/signal date, not the day you click Confirm. Origin is based only on when the item was created: “New” = created in the week before this Monday noon meeting and not already past due, “Late add” = created after that meeting with expected this week (or completed this week with no expected), “Carryover” = created earlier (goals-sheet imports always Carryover). Post-meeting creates due after this week are omitted here and show as New next week. Column filters are shared with In progress below."
                  : isCommittedFutureWeek
                    ? "Planning ahead: everything still open from this week carries over automatically and drops off once it's marked complete, plus items committed to next week or expected in it. Nothing counts until the week starts. Column filters are shared with In progress below."
                    : "Items committed for this week (still open), plus items completed in this week (by Slack/DF trigger date). Done work from other weeks stays on those weeks. Origin is based only on when the item was created: “New” = created in the week before this Monday noon meeting and not already past due, “Late add” = created after it with expected this week (or completed this week with no expected), “Carryover” = created earlier (goals-sheet imports always Carryover). Post-meeting creates due after this week are omitted here and show as New next week. Column filters are shared with In progress below."}
                </CardDescription>
              </div>
              {committedWeekNav}
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {renderWorkTable(thisWeekCommitted, "thisWeek", {
                filterOptionRows: [...thisWeekCommitted, ...backlog],
              })}
            </CardContent>
          </Card>

          {error ? <p className="text-sm text-rose-700">{error}</p> : null}

          <Card>
            <CardHeader>
              <CardTitle>In progress for future weeks</CardTitle>
              <CardDescription>
                {boardBuckets && isAttorney
                  ? "Lit events on the DocketFlow calendar for the next two weeks (week +1 and +2), excluding anything already expected this week (those sit under Committed). Origin is based only on when the item was created: “New” = created in the week before this Monday noon meeting and not already past due, “Late add” = created after it with expected this week (or completed this week with no expected), “Carryover” = created earlier (goals-sheet imports always Carryover). Post-meeting creates due after this week are omitted here and show as New next week. Column filters are shared with Committed above."
                  : "Active work whose expected completion is after this week. Items expected this week move up to Committed automatically. Origin is based only on when the item was created: “New” = created in the week before this Monday noon meeting and not already past due, “Late add” = created after it with expected this week (or completed this week with no expected), “Carryover” = created earlier (goals-sheet imports always Carryover). Post-meeting creates due after this week are omitted here and show as New next week. Column filters are shared with Committed above."}
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {renderWorkTable(backlog, "backlog", {
                filterOptionRows: [...thisWeekCommitted, ...backlog],
              })}
            </CardContent>
          </Card>

          {selectedPerson && !viewingAll ? (
            addWorkOpen ? (
              <div className="fixed bottom-4 right-4 z-50 w-[min(100vw-2rem,24rem)] sm:bottom-6 sm:right-6">
                <Card className="max-h-[min(85vh,40rem)] overflow-y-auto border-navy-200 shadow-2xl">
                  <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-3">
                    <div className="space-y-1">
                      <CardTitle className="text-base">Add work</CardTitle>
                      <CardDescription>
                        Adding for {selectedPerson.name}
                        {viewerContactId && selectedPerson.id === viewerContactId ? " (you)" : ""}.
                        Stay open to add more, then close when done.
                      </CardDescription>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 shrink-0"
                      aria-label="Close add work"
                      onClick={() => setAddWorkOpen(false)}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </CardHeader>
                  <CardContent className="grid gap-3">
                    {identifyFormFields("float")}
                    {error ? <p className="text-sm text-rose-700">{error}</p> : null}
                  </CardContent>
                </Card>
              </div>
            ) : (
              <Button
                type="button"
                variant="pink"
                className="fixed bottom-4 right-4 z-50 h-12 gap-2 rounded-full px-5 shadow-lg sm:bottom-6 sm:right-6"
                onClick={() => {
                  setError(null);
                  setAddWorkOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden />
                Add work
              </Button>
            )
          ) : null}
        </>
      )}
    </div>
  );
}
