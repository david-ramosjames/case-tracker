"use client";

import { History, PartyPopper } from "lucide-react";
import Link from "next/link";
import { useRoom } from "./trophy-shell";
import { FIRST_REPORTING_WEEK, ROLE_LABEL } from "@/lib/trophy/catalog";
import { historyUrl } from "@/lib/trophy/submissions";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { chicagoTodayYmd, formatWeekRangeLabel, shiftWeekStart, weekStartMondayCt } from "@/lib/performance/weeks";
import type { TrophyFiveStarReview, TrophySpotlight } from "@/lib/trophy/repository";
import type { TrophyPerson } from "@/lib/trophy/wall";
import { Figurine, heading, link, panel } from "./sticker";

const field = "mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium";
const primary = "rounded-xl bg-pink-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50";
const empty = { id: "", caseNumber: "", reviewedOn: "", platform: "Google", note: "", url: "" };

async function submit(endpoint: string, body: object, method = "POST") {
  const response = await fetch("/api/trophy/" + endpoint, {
    method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Could not save this change.");
  return result;
}

export function TrophyAdminView({ weekStart, weekLabel, people, closingId, spotlight, fiveStars, operations, slack, showHistory }: {
  showHistory: boolean;
  closingId?: string;
  slack?: React.ReactNode;
  operations: React.ReactNode;
  weekStart: string; weekLabel: string; people: TrophyPerson[];
  spotlight: TrophySpotlight | null; fiveStars: TrophyFiveStarReview[];
}) {
  const { previewReveals } = useRoom();
  const router = useRouter();
  const params = useSearchParams();
  const [contactId, setContactId] = useState(spotlight?.contactId ?? "");
  const [note, setNote] = useState(spotlight?.note ?? "");
  const [review, setReview] = useState(empty);
  const [ids, setIds] = useState<string[]>();
  const [automaticId, setAutomaticId] = useState(closingId);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const current = weekStartMondayCt();
  const reviewStaff = people;
  const changeWeek = (date: string) => {
    const next = new URLSearchParams(params);
    next.set("week", date);
    router.push("/trophy/admin?" + next);
  };

  async function run(action: () => Promise<string>) {
    setMessage("");
    setBusy(true);
    try {
      setMessage(await action());
      router.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Could not save changes.");
    } finally {
      setBusy(false);
    }
  }

  function reset() {
    setReview(empty);
    setIds(undefined);
    setConfirmed(false);
  }

  function edit(row: TrophyFiveStarReview) {
    setReview({
      id: row.id, caseNumber: row.caseNumber, reviewedOn: row.reviewedOn ?? "",
      platform: row.platform ?? "Google", url: row.url ?? "", note: row.note ?? "",
    });
    setIds(row.contactIds);
    setAutomaticId(closingId);
    setConfirmed(false);
    setMessage("");
    document.getElementById("review-form")?.scrollIntoView({ block: "start" });
  }

  return (
    <div className="space-y-5">
      <header className="rounded-2xl bg-[#121e43] p-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-extrabold">Admin Awards</h1>
          <div className="flex flex-wrap items-center gap-2">
            {showHistory && <Link href={historyUrl(weekStart)} prefetch={false}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-amber-100 px-3 py-2 text-sm font-extrabold text-[#121e43] hover:bg-amber-200">
              <History size={17} aria-hidden />Submission history
            </Link>}
            {previewReveals && <button type="button" onClick={previewReveals}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-amber-200/50 px-3 py-2 text-sm font-bold text-amber-100 hover:bg-white/10">
              <PartyPopper size={16} aria-hidden />Preview reveals
            </button>}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-4 text-sm font-bold">
          <button className="disabled:opacity-40" disabled={weekStart <= FIRST_REPORTING_WEEK}
            onClick={() => changeWeek(shiftWeekStart(weekStart, -1))}>← Older</button>
          <span>{weekLabel}</span>
          <button className="disabled:opacity-40" disabled={weekStart >= current} onClick={() => changeWeek(shiftWeekStart(weekStart, 1))}>Newer →</button>
        </div>
      </header>
      {slack}
      {message && <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm">{message}</p>}
      <section className={panel + " scroll-mt-20"} id="spotlight">
        <h2 className={heading + " flex items-center gap-2"}><Figurine index="spotlight" />Bud Light Spotlight</h2>
        {weekStart === current ? <p>Choose a recipient when the week closes.</p> :
          <div className="mt-3 flex flex-wrap items-end gap-4 text-sm font-bold">
            <label>Recipient<select className={field} value={contactId} onChange={(e) => setContactId(e.target.value)}>
              <option value="">Choose staff</option>
              {people.filter(p => p.id !== closingId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></label>
            <label className="min-w-48 flex-1">Leadership note (optional)
              <input className={field} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
            <button className={primary} disabled={busy || !contactId} onClick={() => run(async () => {
              await submit("spotlight", { weekStart, contactId, note });
              return "Spotlight saved for " + weekLabel + ".";
            })}>Save spotlight</button>
            {spotlight && <button disabled={busy} className={link + " p-2"} onClick={() => {
              if (window.confirm("Clear the Spotlight for this week?")) void run(async () => {
                await submit("spotlight", { weekStart, clear: true });
                setContactId(""); setNote("");
                return "Spotlight cleared.";
              });
            }}>Clear</button>}
          </div>}
      </section>

      <section className={panel + " scroll-mt-20"} id="review-form">
        <h2 className={heading}>{review.id ? "Correct a five-star review" : "Log a five-star review"}</h2>
        <p className="mt-1 text-sm text-slate-600">The review date determines the reporting week. One entry per case per week.</p>
        <form className="mt-4 space-y-4" onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            if (!ids) {
              const data = await submit("five-star", { ...review, preview: true });
              setIds(data.ids);
              setAutomaticId(data.closingId);
              setConfirmed(false);
              return "Check the suggested team against the review date.";
            }
            const saved = await submit("five-star", { ...review, contactIds: ids, confirmed });
            reset();
            if (saved.weekStart !== weekStart) changeWeek(saved.weekStart);
            return "Review saved for " + formatWeekRangeLabel(saved.weekStart) + ".";
          });
        }}>
          <fieldset disabled={busy} className="grid gap-3 text-sm font-bold sm:grid-cols-3">
            {(["caseNumber", "reviewedOn", "platform", "note", "url"] as const).map((key) => (
              <label key={key} className={key === "note" ? "sm:col-span-2" : ""}>
                {{ caseNumber: "Case number", reviewedOn: "Review date", platform: "Platform", url: "Review URL (optional)", note: "Review text (optional)" }[key]}
                <input className={field} type={key === "reviewedOn" ? "date" : key === "url" ? "url" : "text"}
                  min={key === "reviewedOn" ? FIRST_REPORTING_WEEK : undefined}
                  max={key === "reviewedOn" ? chicagoTodayYmd() : undefined} required={key !== "note" && key !== "url"}
                  value={review[key]} onChange={(e) => {
                    setReview({ ...review, [key]: e.target.value });
                    if (key === "caseNumber" || key === "reviewedOn") { setIds(undefined); setConfirmed(false); }
                  }} />
              </label>
            ))}
          </fieldset>
          {ids && <fieldset className="rounded-xl bg-slate-50 p-4 text-sm" disabled={busy}>
            <legend className="font-extrabold">Review credit</legend>
            <p>Confirm the attorney, paralegal and legal assistant assigned on the review date. Each selected person
              earns credit. The firm counts the review once.</p>
            <div className="my-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {reviewStaff.map((person) => <label key={person.id} className="flex items-center gap-2">
                <input type="checkbox" disabled={person.id === automaticId} checked={ids.includes(person.id)} onChange={(e) => {
                  setIds(e.target.checked ? [...ids, person.id] : ids.filter((id) => id !== person.id));
                  setConfirmed(false);
                }} /><span>{person.name}<small className="block text-slate-600">{person.id === automaticId
                  ? "Automatic for reviews dated after settlement"
                  : person.roles.map(role => ROLE_LABEL[role]).join(" · ")}</small></span>
              </label>)}
            </div>
            <label className="flex items-center gap-2 font-bold">
              <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              I verified the credited staff for this date.
            </label>
          </fieldset>}
          <button className={primary} disabled={busy || (ids != null && (!ids.length || !confirmed))}>
            {ids ? "Save review" : "Check attribution"}
          </button>
          <button className={link + " ml-3"} type="button" disabled={busy} onClick={reset}>Cancel</button>
        </form>
        <h3 id="reviews" className="mt-6 scroll-mt-20 font-bold">Reviews for {weekLabel}</h3>
        {!fiveStars.length && <p className="mt-2 text-sm text-slate-600">No reviews logged this week.</p>}
        {fiveStars.map((row) => (
          <div key={row.id} className="mt-2 flex flex-wrap items-center gap-3 border-t py-2 text-sm">
            <div className="flex-1">
              <p className="font-bold">Case {row.caseNumber} · {row.reviewedOn ?? "Date needed"} · {row.platform ?? "Google"}</p>
              <p>{row.contactIds?.map((id) => people.find((p) => p.id === id)?.name ?? "Former staff").join(", ") || "Attribution needs confirmation"}</p>
            </div>
            <button className={link} disabled={busy} onClick={() => edit(row)}>Edit</button>
            <button className={link} disabled={busy} onClick={() => {
              if (window.confirm("Remove this review and its credit?")) void run(async () => {
                await submit("five-star", { id: row.id }, "DELETE");
                if (review.id === row.id) reset();
                return "Review removed.";
              });
            }}>Remove</button>
          </div>
        ))}
      </section>
      {operations}
    </div>
  );
}
