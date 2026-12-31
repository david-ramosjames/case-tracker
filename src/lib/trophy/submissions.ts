export type Submission = {
  id: number;
  kind: "spotlight" | "review";
  action: "imported" | "submitted" | "updated" | "removed";
  occurred_at: string;
  submitted_by: string | null;
  week_start: string;
  recipients: string[];
  reviewed_on: string | null;
  case_number: string | null;
  status: "live" | "counted" | "open" | "pending" | "saved" | "check" | "superseded" | "removed";
};

export const HISTORY_PAGE_SIZE = 10;
export type SubmissionFilter = "all" | Submission["kind"];

export function historyQuery(kind?: string, page?: string) {
  const filter: SubmissionFilter = kind === "spotlight" || kind === "review" ? kind : "all";
  const number = page && /^[1-9]\d{0,5}$/.test(page) ? Number(page) : 1;
  const offset = (number - 1) * HISTORY_PAGE_SIZE;
  return { filter, number, from: offset, to: offset + HISTORY_PAGE_SIZE - 1 };
}

export function historyUrl(week: string, filter: SubmissionFilter = "all", page = 1) {
  return "/trophy/admin?week=" + week + "&history=" + filter + (page > 1 ? "&page=" + page : "");
}

// Pin scrolling to the first row of this visit. Keep the database's timestamp
// precision so a new submission can't shift the next page by one entry.
export function olderHistoryQuery(params: URLSearchParams) {
  const query = historyQuery(params.get("history") ?? undefined, params.get("page") ?? undefined);
  const through = params.get("through");
  if (query.number < 2 || !through || through.length > 40 || !Number.isFinite(Date.parse(through))) return null;
  return { ...query, through };
}

export function submissionTime(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Chicago", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit",
  }).format(new Date(value));
}

export function submissionStatus(entry: Submission) {
  switch (entry.status) {
    case "live": return { label: "Live", tone: "green", detail: "Spotlight awarded" };
    case "open": return { label: "Week open", tone: "blue", detail: "Counts toward review goals" };
    case "counted": return { label: "Counted", tone: "green", detail: "Weekly results finalized" };
    case "pending": return { label: "Under review", tone: "blue", detail: "Waiting for weekly results" };
    case "saved": return { label: "Saved", tone: "blue", detail: "Waiting for the next refresh" };
    case "superseded": return { label: "Earlier version", tone: "gray", detail: "See the newer entry" };
    case "removed": return { label: "Removed", tone: "gray", detail: "No longer active" };
    case "check": return { label: "Check credit", tone: "amber", detail: "Saved entry and results differ" };
  }
}
