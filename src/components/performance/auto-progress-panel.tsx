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
import { titleLooksLikeHold, titleLooksLikePretrial } from "@/lib/performance/hold-events";
import { Badge } from "@/components/ui/badge";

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

/**
 * Lit event confirms say which thing is being confirmed:
 * - Scheduled = the event was put on the calendar (created this week)
 * - Completed = the deposition / mediation / hearing / trial actually happened
 */
function confirmActionLabel(candidate: AutoProgressCandidate): string {
  if (candidate.deliverableType === "lit_event_scheduled") return "Confirm scheduled";
  if (
    candidate.deliverableType === "deposition" ||
    candidate.deliverableType === "mediation" ||
    candidate.deliverableType === "hearing" ||
    candidate.deliverableType === "hearing_trial"
  ) {
    return "Confirm completed";
  }
  return "Confirm complete";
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
      : "Remove this item from the list? It won’t count toward this week and won’t show again after refresh. Source data stays in the database.";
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
      setMessage(`Removed ${candidate.label} on ${candidate.caseNumber} from the list.`);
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
            Confirm scheduled = the event was put on the calendar this week. Confirm completed = the
            deposition / mediation / hearing / trial actually happened. Early signal rows are Slack
            notes that something may be coming (not a case status change yet) — Dismiss removes them
            from this list. Unconfirmed items from recent weeks stay here until Confirm or Dismiss.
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
                <p className="text-xs text-muted-foreground">
                  {candidate.signalDate}
                  {candidate.evidenceSource ? ` · ${candidate.evidenceSource}` : ""}
                </p>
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
