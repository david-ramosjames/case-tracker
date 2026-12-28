/** Party named on a demand, when the note distinguishes more than one send. */
export type DemandParty = "1p" | "3p" | "pip";

export function demandPartyKey(text: string | null | undefined): DemandParty | null {
  const value = text ?? "";
  if (/(?:^|[^a-z0-9])3\s*p(?:[^a-z]|$)|third[- ]party|3pdemand/i.test(value)) return "3p";
  if (/(?:^|[^a-z0-9])pip(?:[^a-z]|$)/i.test(value)) return "pip";
  if (/(?:^|[^a-z0-9])1\s*p(?:[^a-z]|$)|first[- ]party|\buim\b|1pdemand/i.test(value)) return "1p";
  return null;
}

/**
 * A generic "demand sent" restatement is already counted once the case has a done demand.
 * A named 1P, 3P, or PIP demand is counted only when that same party is already done.
 * An earlier generic demand does not cover a later named party.
 */
export function demandSignalCoveredByDone(
  doneTexts: Array<string | null | undefined>,
  signalText: string | null | undefined,
) {
  if (doneTexts.length === 0) return false;
  const signalParty = demandPartyKey(signalText);
  if (!signalParty) return true;
  return doneTexts.some((text) => demandPartyKey(text) === signalParty);
}

export function demandNotesText(row: {
  notes?: string | null;
  documentLabel?: string | null;
  identityLabel?: string | null;
}) {
  return [row.notes, row.documentLabel, row.identityLabel].filter(Boolean).join(" ");
}
