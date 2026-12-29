import Link from "next/link";
import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, Clock3, History } from "lucide-react";
import { formatWeekRangeLabel } from "@/lib/performance/weeks";
import {
  HISTORY_PAGE_SIZE, historyUrl, submissionStatus, submissionTime,
  type historyQuery, type Submission, type SubmissionFilter,
} from "@/lib/trophy/submissions";
import { Figurine } from "./sticker";
import "./submission-history.css";

const filters: [SubmissionFilter, string][] = [
  ["all", "All entries"], ["spotlight", "Spotlights"], ["review", "Five-star reviews"],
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
          <h2>{review ? "Five-star review" : "Bud Light Spotlight"}</h2>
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

export function SubmissionHistory({ week, query, result }: {
  week: string;
  query: ReturnType<typeof historyQuery>;
  result: { entries: Submission[]; total: number } | null;
}) {
  const { filter, number, from } = query;
  const totalPages = Math.ceil((result?.total ?? 0) / HISTORY_PAGE_SIZE);
  return (
    <article className="tr-submissions">
      <header>
        <Link href={"/trophy/admin?week=" + week} prefetch={false}><ArrowLeft size={16} aria-hidden />Admin Awards</Link>
        <div className="tr-submissions-title">
          <h1><History size={26} aria-hidden />Submission history</h1>
          <span><Clock3 size={15} aria-hidden />Central time</span>
        </div>
        <p>All weeks, newest first. Select an award week to open its entries.</p>
      </header>
      <section aria-label="Manual award submissions">
        <div className="tr-submissions-tools">
          <nav aria-label="Filter submission history">
            {filters.map(([key, label]) => <Link key={key} href={historyUrl(week, key)} prefetch={false}
              aria-current={key === filter ? "page" : undefined}>{label}</Link>)}
          </nav>
          {result && <span>{result.total} {result.total === 1 ? "entry" : "entries"}</span>}
        </div>
        {!result ? <p className="tr-submissions-empty" role="alert">Submission history couldn’t load. <a href={historyUrl(week, filter, number)}>Try again</a></p>
          : !result.entries.length ? <p className="tr-submissions-empty">{number > 1
            ? <>No more entries. <Link href={historyUrl(week, filter)}>Return to the latest</Link></>
            : "No submissions to show yet."}</p>
          : <>
            <div className="tr-submissions-head" aria-hidden="true"><span>Award and staff</span><span>Submission</span><span>Award week</span><span>Status</span></div>
            <ol>{result.entries.map(row => <Entry key={row.id} row={row} />)}</ol>
            {totalPages > 1 && <footer>
              <span>{from + 1}–{from + result.entries.length} of {result.total}</span>
              <div>
                {number > 1 && <Link prefetch={false} href={historyUrl(week, filter, number - 1)}><ChevronLeft size={16} aria-hidden />Newer</Link>}
                {number < totalPages && <Link prefetch={false} href={historyUrl(week, filter, number + 1)}>Older<ChevronRight size={16} aria-hidden /></Link>}
              </div>
            </footer>}
          </>}
      </section>
      <p className="tr-submissions-note">A five-star review counts toward weekly progress as soon as it’s recorded. Streaks and points update when the week closes.</p>
    </article>
  );
}
