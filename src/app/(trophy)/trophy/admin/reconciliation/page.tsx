import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ArrowLeft, History, ReceiptText } from "lucide-react";
import { requireSessionUser } from "@/lib/auth/session";
import { canViewSubmissionHistory } from "@/lib/trophy/access";
import { hasAcceptedTerms } from "@/lib/trophy/terms-access";
import { CATALOG, CATEGORIES } from "@/lib/trophy/catalog";
import { periodLabel } from "@/lib/trophy/achievements";
import { fmt } from "@/lib/trophy/bank";
import { submissionTime } from "@/lib/trophy/submissions";
import { trophyDb } from "@/lib/trophy/repository";
import { trophyStaff } from "@/lib/trophy/staff";
import { pages } from "@/lib/trophy/paging";

export const dynamic = "force-dynamic";
const path = "/trophy/admin/reconciliation";
const panel = "rounded-2xl border border-slate-200 bg-white p-4 text-sm text-[#121e43] sm:p-6";
const link = "inline-block py-2 text-sm font-bold text-pink-700 underline underline-offset-4";
const pageSize = 30;

async function markReviewed(input: FormData) {
  "use server";
  const user = await requireSessionUser();
  if (!canViewSubmissionHistory(user.role) || process.env.VERCEL_ENV !== "production" ||
    !await hasAcceptedTerms(user.id)) redirect("/trophy");
  const note = String(input.get("note") ?? "").trim();
  if (!note || note.length > 500) redirect(path + "?error=note");
  const { error } = await trophyDb().from("trophy_redemption_reviews").update({
    reviewed_at: new Date().toISOString(), reviewed_by: user.id, review_note: note,
  }).eq("id", String(input.get("review"))).is("reviewed_at", null).select("id").single();
  if (error) redirect(path + "?error=save");
  revalidatePath("/trophy/admin", "layout");
  redirect(path + "?saved=1");
}

export default async function ReconciliationPage({ searchParams }: {
  searchParams: Promise<{ page?: string; reviewed?: string; error?: string; saved?: string }>;
}) {
  const user = await requireSessionUser();
  if (!canViewSubmissionHistory(user.role)) redirect("/trophy");
  const params = await searchParams;
  const closed = params.reviewed === "1";
  const page = /^\d{1,5}$/.test(params.page ?? "") ? Number(params.page) : 0;
  const db = trophyDb();
  const reviews = db.from("trophy_redemption_reviews").select("*").order("created_at", { ascending: false });
  const [staff, queue, log] = await Promise.all([
    trophyStaff(),
    closed ? reviews.not("reviewed_at", "is", null).limit(30)
      : reviews.is("reviewed_at", null),
    db.from("trophy_reward_journal")
      .select("id,owner_key,entry_type,achievement,period_start,occurred_at,action,points_delta,reason,before_entry,after_entry")
      .or("action.in.(reversed,restored),and(action.eq.adjusted,points_delta.neq.0)")
      .order("id", { ascending: false }).range(page * pageSize, (page + 1) * pageSize),
  ]);
  const people = new Map(staff.map(p => [p.id, p.name]));
  const name = (id: string) => id === "firm" ? "Firm" : people.get(id) ?? "Staff member " + id;
  const owners = [...new Set(queue.data?.map(row => row.owner_key))];
  const batches = queue.data?.map(row => row.batch) ?? [];
  const [receipts, debits] = owners.length ? await Promise.all([
    pages((from, to) => db.from("trophy_purchases")
      .select("owner_key,request_id,item_name,price,purchased_at").in("owner_key", owners)
      .order("owner_key").order("request_id").range(from, to)),
    pages((from, to) => db.from("trophy_reward_journal")
      .select("id,owner_key,batch,achievement,period_start,reason,points_delta")
      .in("batch", [...new Set(batches)]).lt("points_delta", 0).order("id").range(from, to)),
  ]) : [[], []];
  return <div className="mx-auto max-w-5xl space-y-5">
    <header className="rounded-2xl bg-[#121e43] p-5 text-white">
      <Link href="/trophy/admin" className="inline-flex items-center gap-2 text-sm font-bold text-amber-100">
        <ArrowLeft size={16} aria-hidden />Admin Awards
      </Link>
      <h1 className="mt-2 text-2xl font-extrabold">Reward corrections</h1>
      <p className="mt-2 text-sm">Corrections update trophies and points. Marking a review complete leaves all purchases intact.</p>
    </header>
    <section className={panel}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-extrabold"><ReceiptText size={20} aria-hidden />
          {closed ? "Recently reviewed" : "Redemptions to review"}</h2>
        <Link className={link} href={closed ? path : path + "?reviewed=1"}>{closed ? "Open reviews" : "Recent decisions"}</Link>
      </div>
      {params.saved && <p role="status">Review saved. The reward and balance are unchanged.</p>}
      {params.error && <p role="alert" className="text-red-700">{params.error === "note" ? "Enter a short review note." :
        "Couldn’t save the review. Check whether another administrator has already reviewed it."}</p>}
      {queue.error ? <p role="alert">Couldn’t load redemption reviews.</p> : !queue.data.length ?
        <p className="mt-2 text-slate-600">{closed ? "No completed reviews yet." : "No redemptions need review."}</p> :
        queue.data.map(row => <article key={row.id} className="mt-4 space-y-2 border-t border-slate-200 pt-4">
          <h3 className="font-extrabold">{name(row.owner_key)} · {fmt(row.points_reversed)} points reversed</h3>
          <p>{submissionTime(row.created_at)} · Balance after correction <b>{fmt(row.balance_after)} pts</b></p>
          <ul className="space-y-1 text-slate-700">{debits.filter(item => item.batch === row.batch && item.owner_key === row.owner_key)
            .map(item => {
              const def = CATALOG.find(d => d.id === item.achievement);
              return <li key={item.id} className="break-words">{def?.title ?? item.achievement} · {fmt(item.points_delta)} pts · {
                def ? periodLabel(item.period_start, def.period) : item.period_start}
                <p className="text-xs">{item.reason}</p>
              </li>;
            })}</ul>
          <details>
            <summary className="cursor-pointer font-semibold">Purchases on file at the time ({row.purchase_ids.length})</summary>
            <ul className="mt-1 space-y-1 text-slate-600">{receipts.filter(receipt => receipt.owner_key === row.owner_key &&
              row.purchase_ids.includes(receipt.request_id)).map(receipt => <li key={receipt.request_id}>
              {receipt.item_name} · {fmt(receipt.price)} pts · {submissionTime(receipt.purchased_at)}
            </li>)}</ul>
          </details>
          {closed ? <p className="break-words text-slate-700">Reviewed {submissionTime(row.reviewed_at)} · {row.review_note}</p> :
            process.env.VERCEL_ENV === "production" ? <form action={markReviewed} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="review" value={row.id} />
              <label className="min-w-0 flex-auto font-bold">Review note
                <input name="note" required maxLength={500} className="mt-1 block w-full rounded-lg border border-slate-300 p-2 font-normal" />
              </label>
              <button className="rounded-lg bg-[#121e43] px-4 py-2 font-bold text-white">Mark reviewed</button>
            </form> : <p>Reviews are read-only in previews.</p>}
        </article>)}
    </section>
    <section className={panel} id="history">
      <h2 className="flex items-center gap-2 text-lg font-extrabold"><History size={20} aria-hidden />Correction history</h2>
      <p className="mt-1 text-slate-600">Trophies and points appear separately. Only the points entries change the balance.</p>
      {log.error ? <p role="alert">Couldn’t load correction history.</p> : !log.data.length ?
        <p className="mt-3">No corrections on this page.</p> :
        log.data.slice(0, pageSize).map(row => {
          const def = CATALOG.find(d => d.id === row.achievement);
          const before = row.before_entry?.milestone;
          const after = row.after_entry?.milestone;
          return <article key={row.id} className="mt-4 break-words border-t border-slate-200 pt-4">
            <div className="flex flex-wrap justify-between gap-2 font-extrabold">
              <h3>{name(row.owner_key)} · {def?.title ?? row.achievement}</h3>
              <span className={row.action === "reversed" ? "text-rose-800" : "text-teal-800"}>
                {row.entry_type === "points" ? (row.points_delta > 0 ? "+" : "") + fmt(row.points_delta) + " pts" : "Trophy"} {row.action}
              </span>
            </div>
            <p className="mt-1 text-slate-600">{def ? CATEGORIES[def.kind] + " · " + periodLabel(row.period_start, def.period) : row.period_start}
              {before !== after && (before || after) ? " · Tier " + (before ?? "—") + " → " + (after ?? "—") : ""}</p>
            <p className="mt-1">{row.reason}</p>
            <time className="text-xs text-slate-500" dateTime={row.occurred_at}>{submissionTime(row.occurred_at)}</time>
          </article>;
        })}
      <nav aria-label="Correction history" className="mt-4 flex gap-4">
        {page > 0 && <Link className={link} href={path + "?page=" + (page - 1) + "#history"}>Newer corrections</Link>}
        {!!log.data && log.data.length > pageSize && <Link className={link} href={path + "?page=" + (page + 1) + "#history"}>Older corrections</Link>}
      </nav>
    </section>
  </div>;
}
