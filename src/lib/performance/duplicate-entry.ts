export type DuplicateComparable = {
  caseId?: string | null;
  caseNumber?: string | null;
  deliverableType: string;
  hearingType?: string | null;
  documentLabel?: string | null;
  roundNumber?: number | null;
  recipientLabel?: string | null;
  litPersonName?: string | null;
  requestedCompletionDate?: string | null;
  attorneyUserId?: string | null;
  assigneeUserId?: string | null;
  docketEventId?: string | null;
  notes?: string | null;
};

function norm(value: string | null | undefined) {
  return (value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

function sameCase(a: DuplicateComparable, b: DuplicateComparable) {
  if (a.caseId && b.caseId) return a.caseId === b.caseId;
  return norm(a.caseNumber) === norm(b.caseNumber) && Boolean(norm(a.caseNumber));
}

/** Same entry fields other than notes. */
export function sameEntryExceptNotes(a: DuplicateComparable, b: DuplicateComparable) {
  return (
    sameCase(a, b) &&
    a.deliverableType === b.deliverableType &&
    norm(a.hearingType) === norm(b.hearingType) &&
    norm(a.documentLabel) === norm(b.documentLabel) &&
    (a.roundNumber ?? null) === (b.roundNumber ?? null) &&
    norm(a.recipientLabel) === norm(b.recipientLabel) &&
    norm(a.litPersonName) === norm(b.litPersonName) &&
    (a.requestedCompletionDate ?? "").slice(0, 10) === (b.requestedCompletionDate ?? "").slice(0, 10) &&
    (a.attorneyUserId ?? "") === (b.attorneyUserId ?? "") &&
    (a.assigneeUserId ?? "") === (b.assigneeUserId ?? "") &&
    (a.docketEventId ?? "") === (b.docketEventId ?? "")
  );
}

export function sameEntryIncludingNotes(a: DuplicateComparable, b: DuplicateComparable) {
  return sameEntryExceptNotes(a, b) && norm(a.notes) === norm(b.notes);
}

export function findDuplicateEntry<T extends DuplicateComparable>(
  proposed: DuplicateComparable,
  existing: T[],
): { kind: "exact" | "notes"; match: T } | null {
  const notesOnly = existing.find(
    (row) => sameEntryExceptNotes(proposed, row) && norm(proposed.notes) !== norm(row.notes),
  );
  const exact = existing.find((row) => sameEntryIncludingNotes(proposed, row));
  if (exact) return { kind: "exact", match: exact };
  if (notesOnly) return { kind: "notes", match: notesOnly };
  return null;
}
