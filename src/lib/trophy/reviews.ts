type Review = {
  platform: string;
  url?: string;
  contactIds: string[];
  note?: string | null;
};

// The trophy review table has just one free-text field. Keep a versioned snapshot
// there until dedicated attribution columns are available. Never infer old credits
// by joining today's case team. Plain pre-snapshot notes remain editable.
const prefix = "rjl-trophy-review/v1:";
export function encodeReview({ platform, url, contactIds, note }: Review) {
  return prefix + JSON.stringify({ platform, url, contactIds: [...new Set(contactIds)], note: note ?? null });
}

export function decodeReview(raw: string | null) {
  if (raw?.startsWith(prefix)) {
    try {
      const data = JSON.parse(raw.slice(prefix.length));
      if (Array.isArray(data.contactIds) && data.contactIds.every((id: unknown) => typeof id === "string")) {
        return {
          platform: String(data.platform ?? "Google"), contactIds: data.contactIds as string[],
          url: data.url ? String(data.url) : undefined, note: data.note == null ? null : String(data.note),
        };
      }
    } catch { /* Treat malformed or older notes as plain text. */ }
  }
  return { note: raw };
}

export function reviewCount(rows: { id: string; contactIds?: string[] }[] | undefined, personId?: string) {
  if (!rows) return undefined;
  const unique = new Map(rows.map((row) => [row.id, row]));
  if (!personId) return unique.size;
  let count = 0;
  for (const row of unique.values()) {
    if (!row.contactIds) return undefined;
    if (row.contactIds.includes(personId)) count++;
  }
  return count;
}