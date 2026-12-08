"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ExternalLink, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  compareAutoProgressForDisplay,
  isConfirmableAutoProgress,
  type AutoProgressCandidate,
} from "@/lib/performance/auto-progress";
import { performanceCategoryBubbleClass } from "@/lib/performance/deliverable-categories";
import { titleLooksLikeHold, titleLooksLikePretrial } from "@/lib/performance/hold-events";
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
      return "Schedule Lit Event";
    case "deposition":
    case "mediation":
    case "hearing":
    case "hearing_trial":
      return "Completed Lit Event";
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
  const signal = candidate.signalDate?.trim() || "";
  const event = candidate.eventDate?.trim() || "";
  const source = candidate.evidenceSource ? ` · ${candidate.evidenceSource}` : "";

  if (candidate.deliverableType === "lit_event_scheduled") {
    if (signal && event && signal !== event) {
      return `Scheduled ${signal} · Event ${event}${source}`;
    }
    if (signal) return `Scheduled ${signal}${source}`;
  }
  if (
    candidate.deliverableType === "deposition" ||
    candidate.deliverableType === "mediation" ||
    candidate.deliverableType === "hearing" ||
    candidate.deliverableType === "hearing_trial"
  ) {
    if (event || signal) return `Event ${event || signal}${source}`;
  }
  if (
    candidate.deliverableType === "demand_sent" ||
    candidate.deliverableType === "lawsuit_filed" ||
    candidate.deliverableType === "discovery_responses"
  ) {
    if (signal) return `Slack signal ${signal}${source}`;
  }
  return `${signal}${source}`.trim();
}

function evidenceLinkLabel(candidate: AutoProgressCandidate) {
  if (candidate.evidenceSource === "slack") return "Slack post ↗";
  if (candidate.evidenceSource === "docketflow") return "DocketFlow ↗";
  if (candidate.evidenceSource === "case_tracker") return "Open case ↗";
  return "View ↗";
}

export function AutoProgressPanel({ role, personId, weekStart, onApplied }: Props) {
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [needsConfirm, setNeedsConfirm] = useState<AutoProgressCandidate[]>([]);
  const [applied, setApplied] = useState<Array<{ kind: string; caseNumber: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const sync = useCallback(async () => {
    if (!personId) return;
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/performance/sync-progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personId, role, weekStart, applyAutoCompletes: true }),
      });
      const body = (await res.json()) as {
        error?: string;
        needsConfirm?: AutoProgressCandidate[];
        applied?: Array<{ kind: string; caseNumber: string }>;
      };
      if (!res.ok) throw new Error(body.error ?? "Sync failed");
      // Server already filters durable dismissals; localStorage is only a same-tab backup.
      const dismissed = readDismissedIds(personId);
      setNeedsConfirm((body.needsConfirm ?? []).filter((c) => !dismissed.has(c.id)));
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
      setLoading(false);
    }
  }, [personId, role, weekStart, onApplied]);

  useEffect(() => {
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

  async function dismiss(candidate: AutoProgressCandidate) {
    if (!personId) return;
    const earlySignal =
      !isConfirmableAutoProgress(candidate) && candidate.timing === "upcoming";
    const confirmText = earlySignal
      ? "Remove this early signal from the list? It won’t show again after refresh. Source data stays in the database."
      : "Mark this as not completed? It won’t count toward weekly goals, but it will stay on that week’s board as Not completed.";
    if (!window.confirm(confirmText)) {
      return;
    }
    setBusyId(candidate.id);
    setError(null);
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
          earlySignal,
          reason: earlySignal
            ? "Dismissed early signal from weekly goal progress"
            : "Dismissed from weekly goal progress — not completed",
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? "Dismiss failed");

      const dismissed = readDismissedIds(personId);
      dismissed.add(candidate.id);
      writeDismissedIds(personId, dismissed);

      setNeedsConfirm((prev) => prev.filter((c) => c.id !== candidate.id));
      setMessage(
        earlySignal
          ? `Removed ${candidate.label} on ${candidate.caseNumber} from the list.`
          : `Marked ${candidate.label} on ${candidate.caseNumber} as not completed — visible on the week board, not counted.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dismiss failed");
    } finally {
      setBusyId(null);
    }
  }

  if (!personId) return null;

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>Weekly goal progress</CardTitle>
          <CardDescription>
            Each row shows its type (Demand, Lawsuit, Discovery, Schedule Lit, Completed Lit, …).
            Confirm scheduled = put on the calendar (counts in the week of the Scheduled date, not
            the Event date or when you click). Confirm completed = the event actually took place
            (counts on the Event date). Early signal rows are not ready to count — Dismiss marks
            them not completed on that week’s board. Unconfirmed items from recent weeks stay until
            Confirm or Dismiss.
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
          <p className="text-sm text-muted-foreground">No progress signals waiting for confirm or dismiss.</p>
        ) : null}

        {orderedNeedsConfirm.map((candidate) => {
          const busy = busyId === candidate.id;
          const canConfirm = isConfirmableAutoProgress(candidate);
          const upcoming = !canConfirm && candidate.timing === "upcoming";
          const excerpt = candidate.evidenceExcerpt?.trim() || "";
          const evidenceText = excerpt || candidate.reason;
          const showReasonUnderExcerpt =
            upcoming && excerpt && candidate.reason && candidate.reason !== excerpt;
          const isHold = titleLooksLikeHold(candidate.label) || titleLooksLikeHold(candidate.evidenceExcerpt);
          const isPretrial = !canConfirm && titleLooksLikePretrial(candidate.label);
          return (
            <div
              key={candidate.id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-slate-200 px-3 py-2"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex h-6 items-center justify-center rounded-full px-2.5 text-xs font-semibold leading-none shadow-sm",
                      confirmTypePillClass(candidate),
                    )}
                  >
                    {confirmTypeLabel(candidate)}
                  </span>
                  {canConfirm ? (
                    <Badge variant="success">{confirmActionLabel(candidate)}</Badge>
                  ) : isPretrial ? (
                    <Badge variant="outline" className="border-slate-400 bg-slate-100 text-slate-900">
                      Pre-trial · doesn’t count
                    </Badge>
                  ) : upcoming ? (
                    <Badge variant="outline" className="border-sky-400 bg-sky-50 text-sky-950">
                      Early signal
                    </Badge>
                  ) : null}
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
                <p className="text-sm text-navy-900">{candidate.label}</p>
                <p className="text-xs text-muted-foreground">{confirmDateSummary(candidate)}</p>
                {evidenceText ? (
                  <p className="text-xs text-muted-foreground">
                    {evidenceText}
                    {candidate.evidenceUrl ? (
                      <>
                        {" "}
                        <Link
                          href={candidate.evidenceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 font-medium text-pink-700 hover:underline"
                        >
                          {evidenceLinkLabel(candidate)}
                          <ExternalLink className="h-3 w-3" aria-hidden />
                        </Link>
                      </>
                    ) : null}
                  </p>
                ) : null}
                {showReasonUnderExcerpt ? (
                  <p className="text-xs text-muted-foreground">{candidate.reason}</p>
                ) : null}
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {canConfirm ? (
                  <Button size="sm" disabled={busy} onClick={() => void confirm(candidate)}>
                    {confirmActionLabel(candidate)}
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void dismiss(candidate)}
                >
                  Dismiss
                </Button>
              </div>
            </div>
          );
        })}

        {message && applied.length === 0 ? (
          <p className="text-sm text-emerald-700">{message}</p>
        ) : null}
        {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      </CardContent>
    </Card>
  );
}
