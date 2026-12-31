"use client";

import { LivePulse } from "@/components/dashboard/live-pulse";
import type { WorkEvidence } from "@/lib/performance/live-work";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronRight, ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  compareAutoProgressForDisplay,
  isConfirmableAutoProgress,
  type AutoProgressCandidate,
} from "@/lib/performance/auto-progress";
import { performanceCategoryBubbleClass } from "@/lib/performance/deliverable-categories";
import { titleLooksLikeHold, titleLooksLikePretrial } from "@/lib/performance/hold-events";
import { mondayMeetingCutoffLabel } from "@/lib/performance/weeks";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

type Props = {
  role: "attorney" | "paralegal";
  personId: string | null;
  weekStart: string;
  /** Called after sync auto-completes planned items so the board can refresh. */
  onApplied?: (applied: Array<{ kind: string; caseNumber: string }>) => void;
};

/** Local backup only — server performance_progress_dismissals is the source of truth. */
function dismissStorageKey(personId: string) {
  return `perf-progress-dismissed:${personId}`;
}

function readDismissedIds(personId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(dismissStorageKey(personId));
    const parsed = raw ? (JSON.parse(raw) as string[]) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function writeDismissedIds(personId: string, ids: Set<string>) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(dismissStorageKey(personId), JSON.stringify([...ids]));
}

/** Trial setting from DF title (pre-trial excluded). */
function isTrialScheduleConfirm(candidate: AutoProgressCandidate): boolean {
  if (candidate.deliverableType !== "lit_event_scheduled") return false;
  const hay = `${candidate.label ?? ""} ${candidate.evidenceExcerpt ?? ""}`;
  if (/\bpre[-\s]?trial\b/i.test(hay)) return false;
  return /\btrial\b/i.test(hay);
}

/** Short type label shown on every Weekly goal progress row. */
function confirmTypeLabel(candidate: AutoProgressCandidate): string {
  if (isTrialScheduleConfirm(candidate)) return "Trial Set";
  switch (candidate.deliverableType) {
    case "lit_event_scheduled":
      return "Event scheduling";
    case "deposition":
    case "mediation":
    case "hearing":
    case "hearing_trial":
      return "Event attendance";
    case "demand_sent":
      return "Demand";
    case "lawsuit_filed":
      return "Lawsuit";
    case "discovery_responses":
      return "Discovery Responses";
    case "aso":
      return "ASO";
    case "settlement":
      return "Settlement";
    case "disbursement":
      return "Disbursement";
    case "disengagement":
      return "Disengagement";
    default:
      return candidate.kind.replace(/_/g, " ");
  }
}

/** Match board Category column colors — yellow Schedule Lit, gray Trial Set, etc. */
function confirmTypePillClass(candidate: AutoProgressCandidate): string {
  if (isTrialScheduleConfirm(candidate)) {
    return performanceCategoryBubbleClass("lit_event_scheduled", { trialSet: true });
  }
  return performanceCategoryBubbleClass(candidate.deliverableType);
}

/**
 * Confirm button / badge: which credit is being confirmed.
 * Scheduled = put on the calendar; completed = the event actually happened.
 */
function confirmActionLabel(candidate: AutoProgressCandidate): string {
  switch (candidate.deliverableType) {
    case "lit_event_scheduled":
      return "Confirm scheduled";
    case "deposition":
    case "mediation":
    case "hearing":
    case "hearing_trial":
      return "Confirm completed";
    case "demand_sent":
      return "Confirm demand";
    case "lawsuit_filed":
      return "Confirm lawsuit";
    case "discovery_responses":
      return "Confirm discovery";
    case "aso":
      return "Confirm ASO";
    case "disengagement":
      return "Confirm disengage";
    case "settlement":
      return "Confirm settlement";
    case "disbursement":
      return "Confirm disbursement";
    default:
      return "Confirm complete";
  }
}

/** One line: when it was scheduled vs when the event is / was. */
function confirmDateSummary(candidate: AutoProgressCandidate): string {
  const signal = candidate.signalDate;
  const event = candidate.eventDate;
  if (candidate.deliverableType === "lit_event_scheduled") {
    return event && event !== signal ? `Scheduled ${signal} · Event ${event}` : `Scheduled ${signal}`;
  }
  if (candidate.evidenceSource === "docketflow") return `Event ${event || signal}`;
  return signal;
}

function ProgressHeading({ title, count, description }: { title: string; count: number; description: string }) {
  return (
    <div className="space-y-1 pt-2">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-navy-950">
        {title}
        <span className="rounded-full bg-slate-100 px-2 text-xs leading-5 text-slate-700">{count}</span>
      </h3>
      <p className="text-xs text-muted-foreground">{description}</p>
    </div>
  );
}

function evidenceLinkLabel(candidate: AutoProgressCandidate) {
  if (candidate.evidenceSource === "slack") return "Slack post";
  if (candidate.evidenceSource === "docketflow") return "DocketFlow";
  if (candidate.evidenceSource === "case_tracker") return "Open case";
  return "View";
}

/** Schedule / completed / trial lit rows with a DocketFlow calendar id can be deleted for everyone. */
function canDeleteDocketLitEvent(candidate: AutoProgressCandidate) {
  if (!candidate.docketEventId?.trim() || !candidate.caseId?.trim()) return false;
  switch (candidate.deliverableType) {
    case "lit_event_scheduled":
    case "deposition":
    case "mediation":
    case "hearing":
    case "hearing_trial":
      return true;
    default:
      return false;
  }
}

export function AutoProgressPanel({
  role,
  personId,
  weekStart,
  onApplied,
}: Props) {
  const [work, setWork] = useState<WorkEvidence[]>([]);
  const [workUnavailable, setWorkUnavailable] = useState(false);
  const requestId = useRef(0);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  /** Row currently waiting on DocketFlow delete (can take a few seconds). */
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [needsConfirm, setNeedsConfirm] = useState<AutoProgressCandidate[]>([]);
  const [applied, setApplied] = useState<Array<{ kind: string; caseNumber: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Keep them on the page while DocketFlow finishes Google + calendar delete.
  useEffect(() => {
    if (!deletingId) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [deletingId]);

  const sync = useCallback(async (live = false) => {
    if (!personId) return;
    const request = ++requestId.current;
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/performance/sync-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personId, role, weekStart, applyAutoCompletes: !live }),
      });
      const body = (await res.json()) as {
        error?: string;
        work?: WorkEvidence[];
        workUnavailable?: boolean;
        needsConfirm?: AutoProgressCandidate[];
        applied?: Array<{ kind: string; caseNumber: string }>;
      };
      if (request !== requestId.current) return;
      if (!res.ok) throw new Error(body.error ?? "Sync failed");
      setWork(body.work ?? []);
      setWorkUnavailable(Boolean(body.workUnavailable));
      // Server dismissals are the source of truth. A HOLD that was edited into a real
      // event comes back from sync, so drop any same-tab backup id the server returned.
      const needsConfirm = body.needsConfirm ?? [];
      const dismissed = readDismissedIds(personId);
      let localChanged = false;
      for (const candidate of needsConfirm) {
        if (dismissed.delete(candidate.id)) localChanged = true;
      }
      if (localChanged) writeDismissedIds(personId, dismissed);
      setNeedsConfirm(needsConfirm);
      const nextApplied = body.applied ?? [];
      setApplied(nextApplied);
      if (nextApplied.length > 0) {
        const litScheduled = nextApplied.filter((a) => a.kind === "lit_scheduled");
        const asoScheduled = nextApplied.filter((a) => a.kind === "aso_scheduled");
        const other = nextApplied.length - litScheduled.length - asoScheduled.length;
        const parts: string[] = [];
        if (litScheduled.length > 0) {
          const cases = [...new Set(litScheduled.map((a) => a.caseNumber))];
          parts.push(
            `${litScheduled.length} Schedule Lit Event${litScheduled.length === 1 ? "" : "s"} marked done from DocketFlow creates (${cases.join(", ")})`,
          );
        }
        if (asoScheduled.length > 0) {
          const cases = [...new Set(asoScheduled.map((a) => a.caseNumber))];
          parts.push(
            `${asoScheduled.length} ASO${asoScheduled.length === 1 ? "" : "s"} marked done from DocketFlow creates (${cases.join(", ")})`,
          );
        }
        if (other > 0) {
          parts.push(`${other} item${other === 1 ? "" : "s"} from Case Tracker dates`);
        }
        setMessage(`Auto-completed ${parts.join(" and ")}.`);
        onApplied?.(nextApplied);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Sync failed");
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, [personId, role, weekStart, onApplied]);

  useEffect(() => {
    setWork([]);
    void sync();
  }, [sync]);

  const orderedNeedsConfirm = useMemo(
    () => [...needsConfirm].sort(compareAutoProgressForDisplay),
    [needsConfirm],
  );

  async function confirm(candidate: AutoProgressCandidate) {
    setBusyId(candidate.id);
    setError(null);
    try {
      const res = await fetch("/api/performance/confirm-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          caseId: candidate.caseId,
          caseNumber: candidate.caseNumber,
          clientName: candidate.clientName,
          deliverableType: candidate.deliverableType,
          deliverableId: candidate.deliverableId,
          docketEventId: candidate.docketEventId,
          stageSuggestionId: candidate.stageSuggestionId,
          eventTitle: candidate.label,
          attorneyUserId: candidate.attorneyUserId,
          assigneeUserId: candidate.assigneeUserId,
          // Schedule Lit credits the DF created/scheduled day (signalDate), never event day or click day.
          // Example: scheduled 10/28, event 12/15, confirm 12/7 → counts in the week of 10/28.
          completedAt: `${candidate.signalDate}T18:00:00.000Z`,
          notes: candidate.reason,
        }),
      });
      const body = (await res.json()) as { error?: string; caseStageUpdated?: string | null };
      if (!res.ok) throw new Error(body.error ?? "Confirm failed");
      setNeedsConfirm((prev) => prev.filter((c) => c.id !== candidate.id));
      setMessage(
        body.caseStageUpdated
          ? `Confirmed ${candidate.label} on ${candidate.caseNumber} — case stage set to ${body.caseStageUpdated}.`
          : `Confirmed ${candidate.label} on ${candidate.caseNumber}.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Confirm failed");
    } finally {
      setBusyId(null);
    }
  }

  async function dismiss(
    candidate: AutoProgressCandidate,
    opts?: { deleteDocketEvent?: boolean },
  ) {
    if (!personId) return;
    const deleteDocketEvent = Boolean(opts?.deleteDocketEvent);
    const earlySignal =
      !isConfirmableAutoProgress(candidate) && candidate.timing === "upcoming";
    const confirmText = deleteDocketEvent
      ? `Are you sure you want to delete this event?\n\n"${candidate.label}" on ${candidate.caseNumber} will be removed from DocketFlow for everyone (including Google Calendar when linked), and marked not completed on the board.`
      : earlySignal
        ? "Remove this early signal from the list? It won’t show again after refresh. Source data stays in the database."
        : `Mark this as not completed? It stays on that week’s board (pinned). After ${mondayMeetingCutoffLabel()} it still counts toward Committed; before that cutoff it drops from the locked plan.`;
    if (!window.confirm(confirmText)) {
      return;
    }
    setBusyId(candidate.id);
    if (deleteDocketEvent) setDeletingId(candidate.id);
    setError(null);
    setMessage(
      deleteDocketEvent
        ? `Deleting “${candidate.label}” from DocketFlow… stay on this page (Google Calendar cleanup can take a few seconds).`
        : null,
    );
    try {
      const res = await fetch("/api/performance/dismiss-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidateId: candidate.id,
          personId,
          role,
          caseId: candidate.caseId,
          caseNumber: candidate.caseNumber,
          clientName: candidate.clientName,
          deliverableType: candidate.deliverableType,
          deliverableId: candidate.deliverableId,
          docketEventId: candidate.docketEventId,
          stageSuggestionId: candidate.stageSuggestionId,
          eventTitle: candidate.label,
          // Schedule Lit not-completed stays on the scheduled week; attendance uses event week.
          plannedDate:
            candidate.deliverableType === "lit_event_scheduled"
              ? candidate.signalDate || null
              : candidate.eventDate || candidate.signalDate || null,
          attorneyUserId: candidate.attorneyUserId,
          assigneeUserId: candidate.assigneeUserId,
          earlySignal: deleteDocketEvent ? false : earlySignal,
          deleteDocketEvent,
          reason: deleteDocketEvent
            ? "Deleted DocketFlow event from weekly goal progress — not completed"
            : earlySignal
              ? "Dismissed early signal from weekly goal progress"
              : "Dismissed from weekly goal progress — not completed",
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? (deleteDocketEvent ? "Delete failed" : "Dismiss failed"));

      const dismissed = readDismissedIds(personId);
      dismissed.add(candidate.id);
      writeDismissedIds(personId, dismissed);

      setNeedsConfirm((prev) => prev.filter((c) => c.id !== candidate.id));
      setMessage(
        deleteDocketEvent
          ? `Deleted ${candidate.label} on ${candidate.caseNumber} from DocketFlow — removed for everyone and marked not completed.`
          : earlySignal
            ? `Removed ${candidate.label} on ${candidate.caseNumber} from the list.`
            : `Marked ${candidate.label} on ${candidate.caseNumber} as not completed — stays on the week board (pinned).`,
      );
      if (deleteDocketEvent) onApplied?.([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : deleteDocketEvent ? "Delete failed" : "Dismiss failed");
      if (deleteDocketEvent) setMessage(null);
    } finally {
      setBusyId(null);
      setDeletingId(null);
    }
  }

  if (!personId) return null;

  const ready = orderedNeedsConfirm.filter(isConfirmableAutoProgress);
  const upcoming = orderedNeedsConfirm.filter(item => !isConfirmableAutoProgress(item));

  function renderCandidate(candidate: AutoProgressCandidate) {
    const busy = busyId === candidate.id;
    const deleting = deletingId === candidate.id;
    const canConfirm = isConfirmableAutoProgress(candidate);
    const excerpt = candidate.evidenceExcerpt?.trim() || "";
    const fromSlack = candidate.evidenceSource === "slack";
    const headline = fromSlack && excerpt ? excerpt : candidate.label;
    const showExcerpt = !fromSlack && excerpt && excerpt !== headline &&
      !(candidate.evidenceSource === "docketflow" && excerpt.startsWith(headline + " · "));
    const isHold = titleLooksLikeHold(candidate.label) || titleLooksLikeHold(candidate.evidenceExcerpt);
    const isPretrial = !canConfirm && titleLooksLikePretrial(candidate.label);
    const showDeleteEvent = canDeleteDocketLitEvent(candidate);
    return (
      <div
        key={candidate.id}
        className={cn(
          "flex flex-wrap items-start justify-between gap-3 rounded-md border px-3 py-2",
          deleting ? "border-amber-300 bg-amber-50/40" : "border-slate-200",
        )}
      >
        <div className="min-w-0 flex-1 basis-64 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                "inline-flex h-6 items-center justify-center rounded-full px-2.5 text-xs font-semibold leading-none shadow-sm",
                confirmTypePillClass(candidate),
              )}
            >
              {confirmTypeLabel(candidate)}
            </span>
            {isPretrial ? <Badge variant="outline">Pre-trial · no credit</Badge> : null}
            {isHold ? (
              <Badge variant="outline" className="border-amber-500 bg-amber-100 text-amber-950">
                HOLD
              </Badge>
            ) : null}
            <p className="font-medium text-navy-950">
              {candidate.caseNumber}
              {candidate.clientName ? ` — ${candidate.clientName}` : ""}
            </p>
          </div>
          <p className="break-words text-sm text-navy-900">{headline}</p>
          {showExcerpt ? <p className="break-words text-xs text-muted-foreground">{excerpt}</p> : null}
          {!excerpt && candidate.reason ? <p className="text-xs text-muted-foreground">{candidate.reason}</p> : null}
          <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {confirmDateSummary(candidate)}
            {candidate.evidenceUrl ? (
              <Link
                href={candidate.evidenceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 font-medium text-pink-700 hover:underline"
              >
                {evidenceLinkLabel(candidate)}
                <ExternalLink className="h-3 w-3" aria-hidden />
              </Link>
            ) : null}
          </p>
          {deleting ? (
            <p className="flex items-center gap-1.5 text-xs font-medium text-amber-900">
              <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
              Deleting in DocketFlow…
            </p>
          ) : null}
        </div>
        <div className="flex max-w-full flex-wrap gap-2">
          {canConfirm ? (
            <Button size="sm" disabled={busy || Boolean(deletingId)} onClick={() => void confirm(candidate)}>
              {confirmActionLabel(candidate)}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="outline"
            disabled={busy || Boolean(deletingId)}
            onClick={() => void dismiss(candidate)}
          >
            Dismiss
          </Button>
          {showDeleteEvent ? (
            <Button
              size="sm"
              variant="outline"
              className="border-rose-300 text-rose-800 hover:bg-rose-50"
              disabled={busy || Boolean(deletingId)}
              onClick={() => void dismiss(candidate, { deleteDocketEvent: true })}
            >
              {deleting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                  Deleting…
                </>
              ) : (
                "Delete from DocketFlow"
              )}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <Card>
      <LivePulse onChange={() => void sync(true)} />
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>Weekly goal progress</CardTitle>
          <CardDescription>
            Credit goes to the week the work happened. Scheduling an event and attending it count separately.
          </CardDescription>
        </div>
        <Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => void sync()}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Refresh
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {applied.length > 0 ? (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
            {message ??
              `Marked done: ${applied
                .map((a) =>
                  a.kind === "lit_scheduled"
                    ? `Schedule Lit Event ${a.caseNumber}`
                    : `${a.kind} ${a.caseNumber}`,
                )
                .join(", ")}`}
          </div>
        ) : message ? (
          <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
            {message}
          </div>
        ) : null}

        {orderedNeedsConfirm.length === 0 && !loading ? (
          <p className="text-sm text-muted-foreground">No weekly goals need your review right now.</p>
        ) : null}

        {deletingId ? (
          <div
            className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950"
            role="status"
            aria-live="polite"
          >
            <div className="flex items-center gap-2 font-medium">
              <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
              Deleting from DocketFlow — stay on this page
            </div>
            <p className="mt-1 text-xs text-amber-900/80">
              Removing Google Calendar copies can take a few seconds. Leaving now may interrupt the
              delete.
            </p>
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-amber-100"
              aria-hidden
            >
              <div className="h-full w-1/3 animate-pulse rounded-full bg-amber-500" />
            </div>
          </div>
        ) : null}

        {ready.length > 0 && (
          <section className="space-y-2" aria-label="Needs confirmation">
            <ProgressHeading title="Needs confirmation" count={ready.length}
              description="Confirm to count the work toward your goals. Dismiss if it did not happen." />
            {ready.map(renderCandidate)}
          </section>
        )}
        {upcoming.length > 0 && (
          <section className="space-y-2" aria-label="In progress">
            <ProgressHeading title="In progress" count={upcoming.length}
              description="Drafts, requests and upcoming work have no credit yet. Dismiss an update if it no longer applies." />
            {upcoming.map(renderCandidate)}
          </section>
        )}
        {workUnavailable && <p className="text-sm text-amber-800">Slack reference notes are temporarily unavailable.</p>}
        {work.length > 0 && (
          <details key={personId} className="group/reference space-y-2">
            <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-navy-950 hover:bg-slate-100 [&::-webkit-details-marker]:hidden">
              <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-open/reference:rotate-90" aria-hidden />
              For reference
              <span className="rounded-full bg-white px-2 text-xs leading-5 text-slate-700">{work.length}</span>
            </summary>
            <p className="text-xs text-muted-foreground">
              No action needed. These Slack notes add context and do not award credit. Up to 50 from the past seven days.
            </p>
            <ul className="divide-y rounded-md border border-slate-200 bg-slate-50">
              {work.map(item => (
                <li key={item.id} className="space-y-1 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{item.label}</Badge>
                    <span className="font-medium text-navy-950">{item.caseNumber}{item.clientName ? ` — ${item.clientName}` : ""}</span>
                  </div>
                  <p className="break-words text-sm text-navy-900">{item.quote}</p>
                  <p className="flex items-center gap-2 text-xs text-muted-foreground">
                    {new Date(item.day).toLocaleDateString("sv-SE", {timeZone:"America/Chicago"})}
                    {item.url && <a className="inline-flex items-center gap-0.5 font-medium text-pink-700 hover:underline"
                      href={item.url} target="_blank" rel="noreferrer">Slack post <ExternalLink className="h-3 w-3" aria-hidden /></a>}
                  </p>
                </li>
              ))}
            </ul>
          </details>
        )}
        {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      </CardContent>
    </Card>
  );
}
