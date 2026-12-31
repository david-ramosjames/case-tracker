import Link from "next/link";
import { ArrowLeft, Clock3, FileCheck2 } from "lucide-react";
import { trophyDb } from "@/lib/trophy/repository";
import { historyQuery, submissionTime } from "@/lib/trophy/submissions";
import type { rewardsTerms } from "@/lib/trophy/rewards-terms";
import "./submission-history.css";

// Render only inside the admin-only history branch. Show the archived copy
// rather than substituting the currently published version.
export async function TermsLog({ week, page }: { week: string; page?: string }) {
  const { number, from, to } = historyQuery("all", page);
  const url = (n: number) => "/trophy/admin?agreements=1&week=" + week + "&page=" + n;
  const { data, count, error } = await trophyDb().from("trophy_terms_acceptances")
    .select("display_name,email,terms_version,terms_snapshot,accepted_at", { count: "exact" })
    .order("accepted_at", { ascending: false }).order("user_id").range(from, to);
  return <article className="tr-submissions">
    <header>
      <Link href={"/trophy/admin?week=" + week} prefetch={false}><ArrowLeft size={16} aria-hidden />Admin Awards</Link>
      <div className="tr-submissions-title">
        <h1><FileCheck2 size={26} aria-hidden />Terms log</h1>
        <span><Clock3 size={15} aria-hidden />Central time</span>
      </div>
      <p>First acceptance for each account. Select a name to read the terms they accepted.</p>
    </header>
    <section aria-label="Terms accepted">
      {error || count == null ? <p className="tr-submissions-empty" role="alert">Couldn’t load agreements. <a href={url(number)}>Try again</a></p> :
        !data?.length ? <p className="tr-submissions-empty">{number > 1 ? <Link href={url(1)}>Return to latest agreements</Link> :
          "No one has accepted the terms yet."}</p> : <>
          {data.map(row => {
            const terms: typeof rewardsTerms = row.terms_snapshot;
            return <details key={row.email + row.accepted_at} className="border-b border-slate-200 px-5 py-4">
              <summary className="cursor-pointer">
                <span className="font-extrabold">{row.display_name}</span>
                <span className="ml-2 break-all text-slate-600">{row.email}</span>
                <span className="mt-1 block text-sm text-slate-600">
                  Accepted {submissionTime(row.accepted_at)} · Version {row.terms_version}
                </span>
              </summary>
              <div className="mt-4 max-w-3xl space-y-3 rounded-xl bg-slate-50 p-4 leading-relaxed">
                <p className="font-extrabold">{terms.agreement}</p>
                {terms.sections.map(section => <div key={section.title}>
                  <h2 className="font-extrabold">{section.title}</h2><p>{section.text}</p>
                </div>)}
              </div>
            </details>;
          })}
          <footer>
            <span>{from + 1}–{from + data.length} of {count} accepted</span>
            <div>
              {number > 1 && <Link prefetch={false} href={url(number - 1)}>Newer</Link>}
              {to + 1 < count && <Link prefetch={false} href={url(number + 1)}>Older</Link>}
            </div>
          </footer>
        </>}
    </section>
  </article>;
}
