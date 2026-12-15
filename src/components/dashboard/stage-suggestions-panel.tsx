"use client";

import { slackMentionFormatter } from "@/lib/slack/display-mentions";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ExternalLink, Sparkles } from "lucide-react";
import { CaseNumberLink } from "@/components/cases/case-number-link";
import {
  DisengageConfirmDialog,
  type DisengageConfirmResult,
} from "@/components/cases/disengage-confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { HeaderMultiFilter } from "@/components/ui/header-filter";
import { type ViewerContext } from "@/lib/auth/access";
import { getOpenStageSuggestionItems } from "@/lib/calculations";
import {
  partitionStageSuggestionsByTiming,
  type StageSuggestionTiming,
} from "@/lib/stage-suggestion-timing";
import { type AppUser, type CaseRecord, type CaseStage } from "@/lib/types";

const STAGE_LABELS: Record<CaseStage, string> = {
  Onboarding: "Onboarding",
  Txt: "Treatment",
  Dmd: "Demand",
  Lit: "Litigation",
  Settled: "Settled",
  Disengaged: "Disengaged",
  Referred: "Referred",
  Terminated: "Terminated",
};

export function StageSuggestionsPanel({
  records,
  users,
  viewer,
  showEmpty = false,
}: {
  records: CaseRecord[];
  users?: AppUser[];
  viewer?: ViewerContext;
  showEmpty?: boolean;
}) {
  const router = useRouter();
  const formatMention = useMemo(() => slackMentionFormatter(users ?? []), [users]);
  const serverItems = useMemo(() => getOpenStageSuggestionItems(records), [records]);
  const [items, setItems] = useState(serverItems);
  const [attorneyIds, setAttorneyIds] = useState<string[]>([]);
  const [actionId, setActionId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [disengageTarget, setDisengageTarget] = useState<{
    suggestionId: string;
    caseNumber: string;
    clientName: string;
  } | null>(null);

  const attorneys = useMemo(() => (users ?? []).filter((user) => user.role === "attorney"), [users]);
  const canFilterByAttorney = Boolean(viewer?.canViewAllCases && attorneys.length > 0);

  const filteredItems = useMemo(() => {
    if (attorneyIds.length === 0) return items;
    return items.filter((item) => attorneyIds.includes(item.record.shared.attorneyId));
  }, [attorneyIds, items]);

  const { completed: completedItems, upcoming: upcomingItems } = useMemo(
    () => partitionStageSuggestionsByTiming(filteredItems),
    [filteredItems],
  );

  useEffect(() => {
    setItems(serverItems);
  }, [serverItems]);

  if (items.length === 0) {
    if (!showEmpty) return null;

    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-muted-foreground">
          No stage suggestions waiting for confirmation.
        </CardContent>
      </Card>
    );
  }

  function requestConfirm(item: (typeof items)[number]) {
    if (
      item.signal.suggestedStage === "Disengaged" &&
      item.record.tracker.caseStage !== "Disengaged"
    ) {
      setDisengageTarget({
        suggestionId: item.signal.id,
        caseNumber: item.record.shared.caseNumber,
        clientName: item.record.shared.clientName,
      });
      return;
    }
    void confirmSuggestion(item.signal.id);
  }

  async function confirmSuggestion(suggestionId: string, disengage?: DisengageConfirmResult) {
    setActionId(suggestionId);
    setErrorMessage(null);
    try {
      const response = await fetch(`/api/stage-suggestions/${suggestionId}/confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          disengage
            ? { disengagementReason: disengage.reason, writtenNoticeSent: true }
            : {},
        ),
      });
      const payload = (await response.json()) as { error?: string; clearedSuggestionIds?: string[] };
      if (!response.ok) throw new Error(payload.error ?? "Unable to confirm stage suggestion.");

      // Confirming one clears duplicate suggestions for the same case + stage.
      const cleared = new Set([suggestionId, ...(payload.clearedSuggestionIds ?? [])]);
      setItems((current) => current.filter((item) => !cleared.has(item.signal.id)));
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to confirm stage suggestion.");
    } finally {
      setActionId(null);
    }
  }

  async function dismissSuggestion(suggestionId: string) {
    setActionId(suggestionId);
    setErrorMessage(null);
    try {
      const response = await fetch(`/api/stage-suggestions/${suggestionId}/dismiss`, { method: "POST" });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Unable to dismiss stage suggestion.");

      setItems((current) => current.filter((item) => item.signal.id !== suggestionId));
      router.refresh();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to dismiss stage suggestion.");
    } finally {
      setActionId(null);
    }
  }

  const emptyFilteredMessage =
    attorneyIds.length > 0 ? "No stage suggestions match the selected attorney filter." : null;

  function renderSuggestionCard(item: (typeof items)[number], timing: StageSuggestionTiming) {
    const { record, signal } = item;
    const busy = actionId === signal.id;
    const stageLabel = STAGE_LABELS[signal.suggestedStage] ?? signal.suggestedStage;
    const pulseLabel =
      typeof signal.metadata?.pulse_label === "string" ? signal.metadata.pulse_label : null;

    return (
      <div key={signal.id} className="rounded-lg border bg-white p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <CaseNumberLink caseId={record.shared.id} caseNumber={record.shared.caseNumber} />
              <span className="text-sm font-medium text-navy-950">{record.attorney.name}</span>
              <span className="text-sm text-muted-foreground">{record.shared.clientName}</span>
              <Badge variant={timing === "completed" ? "pink" : "outline"}>
                {timing === "completed" ? "Completed change" : "Upcoming"}
              </Badge>
              <Badge variant="outline">{signal.source}</Badge>
              <Badge variant="outline">{signal.confidence} confidence</Badge>
            </div>
            <p className="text-sm font-semibold text-navy-950">
              Suggested stage: {stageLabel}
              {record.tracker.caseStage !== signal.suggestedStage ? (
                <span className="font-normal text-muted-foreground">
                  {" "}
                  (currently {STAGE_LABELS[record.tracker.caseStage] ?? record.tracker.caseStage})
                </span>
              ) : null}
            </p>
            {pulseLabel ? <p className="text-xs text-muted-foreground">{pulseLabel}</p> : null}
            {signal.excerpt || signal.sourceUrl ? (
              <p className="text-sm leading-6 text-muted-foreground">
                {formatMention(signal.excerpt || "")}
                {signal.sourceUrl ? (
                  <>
                    {signal.excerpt ? " " : null}
                    <a
                      href={signal.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="whitespace-nowrap font-medium text-pink-600 hover:underline"
                    >
                      Slack post ↗
                    </a>
                  </>
                ) : null}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              variant="pink"
              size="sm"
              disabled={busy}
              onClick={() => requestConfirm({ record, signal })}
            >
              {busy ? "Saving…" : "Confirm"}
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void dismissSuggestion(signal.id)}>
              Dismiss
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link href={`/cases/${record.shared.id}`}>
                <ExternalLink className="h-4 w-4" />
                Open case
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  function renderSection(
    title: string,
    description: string,
    sectionItems: typeof filteredItems,
    timing: StageSuggestionTiming,
  ) {
    if (sectionItems.length === 0) return null;
    return (
      <Card className={timing === "completed" ? "border-pink-200 bg-pink-50/30" : "border-amber-200 bg-amber-50/25"}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className={`h-5 w-5 ${timing === "completed" ? "text-pink-500" : "text-amber-600"}`} />
            {title}
            <Badge variant="outline">{sectionItems.length}</Badge>
          </CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {sectionItems.map((item) => renderSuggestionCard(item, timing))}
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <DisengageConfirmDialog
        open={Boolean(disengageTarget)}
        caseNumber={disengageTarget?.caseNumber ?? ""}
        clientName={disengageTarget?.clientName ?? ""}
        onCancel={() => setDisengageTarget(null)}
        onConfirm={(result) => {
          const suggestionId = disengageTarget?.suggestionId;
          setDisengageTarget(null);
          if (suggestionId) void confirmSuggestion(suggestionId, result);
        }}
      />
      {showEmpty && canFilterByAttorney ? (
        <div className="flex flex-wrap items-end gap-2 rounded-lg border bg-white px-3 py-2">
          <HeaderMultiFilter
            label="Attorney"
            selected={attorneyIds}
            onChange={setAttorneyIds}
            options={attorneys.map((attorney) => ({ value: attorney.id, label: attorney.name }))}
            className="w-44"
          />
          {attorneyIds.length > 0 ? (
            <>
              <Badge variant="pink" className="mb-1">
                {attorneyIds.length}
              </Badge>
              <Button variant="ghost" size="sm" className="mb-0.5 h-8 px-2" onClick={() => setAttorneyIds([])}>
                Clear
              </Button>
            </>
          ) : null}
          <p className="mb-1 ml-auto text-xs text-muted-foreground">
            {filteredItems.length} of {items.length} open
          </p>
        </div>
      ) : null}

      {errorMessage ? <p className="text-sm text-rose-700">{errorMessage}</p> : null}

      {filteredItems.length === 0 ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            {emptyFilteredMessage ?? "No stage suggestions waiting for confirmation."}
          </CardContent>
        </Card>
      ) : (
        <>
          {renderSection(
            "Completed status changes",
            "Pulse says the work already happened (sent, filed, completed). Confirm to update Case Tracker stage.",
            completedItems,
            "completed",
          )}
          {renderSection(
            "Upcoming status changes",
            "Early signals only — drafted, preparing, or not done yet (e.g. demand drafted, lawsuit drafted, preparing disengagement letter).",
            upcomingItems,
            "upcoming",
          )}
        </>
      )}
    </div>
  );
}
