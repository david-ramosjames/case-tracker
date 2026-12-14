/** Discovery Responses credit excludes disclosures and discovery requests. */
const RESPONSE_WORK_RE =
  /\b(respons(?:e|es)|rogs?|rfps?|interrogator(?:y|ies)|requests?\s+for\s+(?:production|admission)|ch\.?\s*18|chapter\s*18|affidavits?)\b/i;

export function isExcludedDiscoveryWork(text: string | null | undefined): boolean {
  const hay = (text ?? "").replace(/[’‘]/g, "'");
  if (!hay.trim()) return false;
  const describesResponses = RESPONSE_WORK_RE.test(hay);
  if (/\bdiscovery\s+requests?\b/i.test(hay) && !/\brespons(?:e|es)\b/i.test(hay)) return true;
  if (/\b(reqs?|requests?)\b/i.test(hay) && !/\b(resps?|responses?)\b/i.test(hay)) return true;
  if (/\b(initial|amended|supplemental)\s+disclosures?\b/i.test(hay) && !describesResponses) {
    return true;
  }
  if (/\bdisclosures?\b/i.test(hay) && !describesResponses) return true;
  return false;
}

export function isExcludedDiscoveryCredit(item: {
  deliverableType: string;
  notes?: string | null;
  documentLabel?: string | null;
  identityLabel?: string | null;
}): boolean {
  if (item.deliverableType !== "discovery_responses") return false;
  return isExcludedDiscoveryWork(
    [item.notes, item.documentLabel, item.identityLabel].filter(Boolean).join(" "),
  );
}
