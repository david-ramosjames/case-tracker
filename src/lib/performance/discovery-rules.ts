import type { StageSuggestion } from "@/lib/types";

// Pulse uses IDs for initial disclosures. Bates ranges, attachments and the
// generic "Discovery responses" category are not proof that answers were served.
const DISCLOSURE = /\b(?:disclosures?|discls?|ids|(?:initial|required|amended|supp(?:lemental)?)\.?\s+disc)\b/i;
const RESPONSE = /\b(?:resp(?:s|onses?)?|answers?|answered)\b/i;

function hasResponseWork(text: string) {
  const work = text
    .replace(/\b(?:resp(?:s|onses?)?|answers?)\s+to\s+(?:(?:a|the|requests?|for|initial|supplemental|amended)\s+)*(?:disclosures?|ids)\b/gi, "")
    .replace(/\b(?:awaiting|pending|waiting for|no|without|drafting|working on)\s+(?:a\s+)?(?:disc(?:overy)?\s+)?responses?\b/gi, "")
    .replace(/\bresponses?\s+(?:are\s+)?(?:pending|due|from|not yet|still)\b/gi, "");
  return RESPONSE.test(work);
}

export function isExcludedDiscoveryWork(text: string | null | undefined): boolean {
  const hay = (text ?? "").replace(/[’‘]/g, "'");
  if (DISCLOSURE.test(hay)) return !hasResponseWork(hay);
  return /\b(?:reqs?|requests?)\b/i.test(hay) && !RESPONSE.test(hay);
}

// Use the actual excerpt for mixed messages. A recap may contain only an
// unrelated snippet, with the disclosure identified in its reason or label.
export function isExcludedDiscoverySignal(
  signal: Pick<StageSuggestion, "metadata"> & { excerpt?: string | null },
): boolean {
  const m = signal.metadata;
  if (m?.performance_deliverable !== "discovery_responses") return false;
  const excerpt = signal.excerpt?.trim() || "";
  const context = [m.pulse_label, m.reason].filter(v => typeof v === "string").join(" ");
  if (DISCLOSURE.test(context) || DISCLOSURE.test(excerpt)) {
    return !hasResponseWork(excerpt || String(m.reason ?? ""));
  }
  return isExcludedDiscoveryWork(excerpt || context);
}

export function isExcludedDiscoveryCredit(item: {
  deliverableType: string;
  notes?: string | null;
  documentLabel?: string | null;
  identityLabel?: string | null;
}): boolean {
  if (item.deliverableType !== "discovery_responses") return false;
  // A default title must not override a specific disclosure note.
  const evidence = [item.notes, item.documentLabel, item.identityLabel]
    .filter(value => value && !/^(?:doc:)?discovery[ _-]+responses?$/i.test(value.trim()));
  return isExcludedDiscoveryWork(evidence.join(" "));
}
