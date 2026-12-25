import { isExcludedDiscoverySignal } from "@/lib/performance/discovery-rules";
import { pulseSuggestions } from "@/lib/slack/pulse-identity";
import type { StageSuggestion } from "@/lib/types";
import { classifyStageSuggestionTiming } from "@/lib/stage-suggestion-timing";

export function workDay(s: StageSuggestion) {
  const day = s.metadata?.signal_day;
  return typeof day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

export function activityOnly(s: StageSuggestion) {
  return Boolean(s.metadata?.pulse_event && s.metadata.performance_deliverable);
}

// A later completed action supersedes a live draft without overwriting the
// draft, its Slack thread or any staff decision. Corrections restore the draft.
export function currentSignals(signals: StageSuggestion[]) {
  // Filter before deduplication so a disclosure cannot hide a valid response on the same post.
  const unique = pulseSuggestions(signals.filter(s => !isExcludedDiscoverySignal(s)));
  return unique.filter(s => {
    if ((!s.metadata?.pulse_event && !s.metadata?.recap_key) || s.metadata.performance_deliverable === "discovery_responses" ||
        classifyStageSuggestionTiming(s) !== "upcoming") return true;
    return !unique.some(other => other.id !== s.id && !other.dismissedAt &&
      other.suggestedStage === s.suggestedStage && Date.parse(other.detectedAt) >= Date.parse(s.detectedAt) &&
      !other.metadata?.stage_only && other.metadata?.performance_deliverable !== "discovery_responses" &&
      classifyStageSuggestionTiming(other) === "completed");
  });
}

export type WorkEvidence = {
  id: string; caseNumber: string; clientName?: string | null; day: string; label: string;
  quote: string; url: string | null; upcoming: boolean;
};
