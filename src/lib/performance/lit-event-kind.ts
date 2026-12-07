import { type PerformanceDeliverable } from "@/lib/performance/types";

/** Trial setting / trial date — not a depo, mediation, or ordinary hearing. */
const TRIAL_TITLE_RE = /(?:^|[^-\w])trials?\b/i;
const PRETRIAL_TITLE_RE = /\bpre[-\s]?trial\b/i;

/**
 * True when a Schedule Lit Event row is a trial setting (hearing_type=trial, or an
 * untyped row whose label is clearly a trial). These stay tracked, but they do not
 * count toward the firm LIT EVENTS goal of 15 (depo / mediation / hearing only).
 */
export function isTrialScheduledDeliverable(
  d: Pick<PerformanceDeliverable, "deliverableType" | "hearingType" | "documentLabel" | "identityLabel">,
): boolean {
  if (d.deliverableType !== "lit_event_scheduled") return false;
  const kind = (d.hearingType ?? "").trim().toLowerCase();
  if (kind === "trial") return true;
  if (kind) return false;
  const hay = `${d.documentLabel ?? ""} ${d.identityLabel ?? ""}`.trim();
  if (!hay) return false;
  if (PRETRIAL_TITLE_RE.test(hay)) return false;
  return TRIAL_TITLE_RE.test(hay);
}
