"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { ArrowUpRight, History } from "lucide-react";
import { formatWeekRangeLabel } from "@/lib/performance/weeks";
import {
  HISTORY_PAGE_SIZE, historyUrl, submissionStatus, submissionTime,
  type historyQuery, type Submission, type SubmissionFilter,
} from "@/lib/trophy/submissions";
import { Figurine } from "./sticker";
import "./submission-history.css";

const filters: [SubmissionFilter, string, string][] = [
  ["all", "All entries", "All"], ["spotlight", "Spotlights", "Spotlights"], ["review", "Five-star reviews", "Reviews"],
];

const action = { imported: "Saved", submitted: "Submitted", updated: "Updated", removed: "Removed" };

function Entry({ row }: { row: Submission }) {
  const review = row.kind === "review";
  const status = submissionStatus(row);
  const reviewDate = row.reviewed_on && new Date(row.reviewed_on + "T12:00:00Z").toLocaleDateString("en-US", {
    timeZone: "UTC", month: "short", day: "numeric", year: "numeric",
  });
  return (
    <li className="tr-submissions-entry">
      <div className="tr-submissions-award">
        <span className="tr-submissions-icon"><Figurine index={review ? "reviews" : "spotlight"} /></span>
        <div>
          <h3>{review ? "Five-star review" : "Bud Light Spotlight"}</h3>
          <p>{row.recipients.join(", ") || "Credit not recorded"}</p>
          {review && <small>Case {row.case_number}{reviewDate && " · Reviewed " + reviewDate}</small>}
        </div>
      </div>
      <div>
        <span className="tr-submissions-caption">Submission</span>
        <time dateTime={row.occurred_at}>{submissionTime(row.occurred_at)}</time>
        <small>{row.submitted_by
          ? <>{action[row.action]} by <strong>{row.submitted_by}</strong></>
          : row.action === "imported" ? "Submitter not recorded" : action[row.action] + " · Name not recorded"}</small>
      </div>
      <div>
        <span className="tr-submissions-caption">Award week</span>
        <Link className="tr-submissions-week" prefetch={false}
          href={"/trophy/admin?week=" + row.week_start + (review ? "#reviews" : "#spotlight")}>
          {formatWeekRangeLabel(row.week_start)}<ArrowUpRight aria-hidden size={15} />
        </Link>
      </div>
      <div className="tr-submissions-state">
        <span data-tone={status.tone}>{status.label}</span>
        <small>{status.detail}</small>
      </div>
    </li>
  );
}

type HistoryPage = { entries: Submission[]; total: number };

function HistoryList({ first, total, filter }: { first: Submission[]; total: number; filter: SubmissionFilter }) {
  const [older, setOlder] = useState<Submission[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const pending = useRef(false);
  const entries = first.concat(older);
  const more = entries.length < total;

  async function loadOlder() {
    if (pending.current || !more) return;
    pending.current = true;
    setState("loading");
    try {
      const params = new URLSearchParams({
        history: filter, page: String(1 + entries.length / HISTORY_PAGE_SIZE), through: first[0].occurred_at,
      });
      const response = await fetch("/api/trophy/submissions?" + params, { cache: "no-store" });
      if (!response.ok) throw new Error();
      const batch: HistoryPage = await response.json();
      if (!batch.entries.length) throw new Error();
      setOlder(rows => rows.concat(batch.entries));
      setState("idle");
    } catch {
      setState("error");
    } finally {
      pending.current = false;
    }
  }

  return (
    <div className="tr-submissions-scroll" role="region" aria-label="Submissions across all weeks" tabIndex={0}
      onScroll={({ currentTarget: list }) => {
        if (state === "idle" && list.scrollHeight - list.scrollTop - list.clientHeight < 180) void loadOlder();
      }}>
      <div className="tr-submissions-head" aria-hidden="true">
        <span>Award and staff</span><span>Submission</span><span>Award week</span><span>Status</span>
      </div>
      <ol>{entries.map(row => <Entry key={row.id} row={row} />)}</ol>
      {more && <div className="tr-submissions-more" aria-live="polite">
        {state === "error" && <span>Couldn’t load older entries.</span>}
        <button type="button" disabled={state === "loading"} onClick={loadOlder}>
          {state === "error" ? "Try again" : state === "loading" ? "Loading…" : "Load older entries"}
        </button>
      </div>}
    </div>
  );
}

export function SubmissionHistory({ week, query, result }: {
  week: string;
  query: ReturnType<typeof historyQuery>;
  result: HistoryPage | null;
}) {
  const { filter, number, from } = query;
  const router = useRouter();
  return (
    <section className="tr-submissions tr-submissions-inline" id="submission-history" aria-labelledby="submission-title" tabIndex={-1}>
      <div className="tr-submissions-tools">
        <div>
          <h2 id="submission-title"><History size={19} aria-hidden />Submission history
            {result && <span>{result.total} {result.total === 1 ? "entry" : "entries"}</span>}
          </h2>
          <p>All weeks · Newest first · Central time</p>
        </div>
        <nav aria-label="Filter submission history">
          {filters.map(([key, label, short]) => <Link key={key} href={historyUrl(week, key) + "#submission-history"}
            prefetch={false} scroll={false} aria-label={label} aria-current={key === filter ? "true" : undefined}>
            <span>{label}</span><span>{short}</span>
          </Link>)}
        </nav>
      </div>
      {number > 1 && <Link className="tr-submissions-latest" prefetch={false}
        href={historyUrl(week, filter) + "#submission-history"}>Return to latest entries</Link>}
      {!result ? <p className="tr-submissions-empty" role="alert">Submission history couldn’t load.{" "}
        <button type="button" onClick={() => router.refresh()}>Try again</button></p>
        : !result.entries.length ? <p className="tr-submissions-empty">{number > 1
          ? "No more entries." : "No submissions to show yet."}</p>
        : <HistoryList key={filter + "-" + result.entries[0].id} filter={filter} first={result.entries} total={result.total - from} />}
    </section>
  );
}
