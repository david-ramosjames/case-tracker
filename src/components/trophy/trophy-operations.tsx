"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { METRICS } from "@/lib/trophy/catalog";
import { trophyAwardPublishLabel, trophyReviewCloseLabel } from "@/lib/trophy/clock";
import type { Correction } from "@/lib/trophy/snapshots";
import { heading, panel } from "./sticker";

type Contact = { id: string; name: string; enabled: boolean; fixed: boolean };
type Entry = { id: string; name: string; fields: { key: Correction["metric"]; value?: number }[] };
const field = "mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-medium";
const button = "rounded-xl bg-indigo-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-40";

export function TrophyOperations({ week, results, directory, missed, phones }: {
  week: string; results: Entry[]; directory: Contact[]; missed: boolean; phones: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [owner, setOwner] = useState("");
  const [metric, setMetric] = useState("");
  const [value, setValue] = useState("");
  const [reason, setReason] = useState("");
  const selected = results.find((r) => r.id === owner);
  const old = selected?.fields.find((f) => f.key === metric)?.value;
  const oldValue = old == null ? "Unavailable" : metric === "overall" ? Number((old * 100).toFixed(2)) + "%" : old;
  async function submit(body: Record<string, unknown>) {
    setBusy(true);
    setMessage("");
    try {
      const res = await fetch("/api/trophy/manage", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...body, week }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Could not save this change.");
      const info = data.diagnostics;
      const notes = info && [info.unmatched && info.unmatched + " unassigned or ambiguous signings",
        info.missingQuoTable && "Quo reports need Trophy Room migration 100",
        info.missingDays?.length && "Awaiting final Quo reports for " + info.missingDays.join(", "),
        info.missingCoverage?.length && "Quo availability missing for " + info.missingCoverage.join(", "),
        info.invalidPhoneDays?.length && "Check Quo staff matches and totals for " + info.invalidPhoneDays.join(", ")]
        .filter(Boolean).join(" · ");
      setMessage(data.pending ? "Eligibility saved. Refresh results to apply it." : "Saved. " + (notes || "Trophy Room updated."));
      setReason(""); setValue("");
      router.refresh();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Try again.");
    } finally { setBusy(false); }
  }
  return (
    <section className={panel + " space-y-4 text-sm"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className={heading}>Weekly results</h2>
          <p className="mt-1 text-slate-600">Completed work is checked every minute. Monday review closes at {trophyReviewCloseLabel(week)}. Weekly results publish at {trophyAwardPublishLabel(week)}.</p></div>
        <button className={button} disabled={busy} onClick={() => submit({ action: "refresh" })}>Refresh results</button>
      </div>
      {(message || busy) && <p role="status" className="rounded-xl bg-indigo-50 p-3">{busy ? "Updating results…" : message}</p>}
      <details className="border-t pt-3">
        <summary className="cursor-pointer font-extrabold">Intake eligibility</summary>
        <p className="my-2 text-slate-600">Give dedicated Intake staff access to these shelves. Anyone named in the Intake field
          on a signed case gets credit automatically. The streak requires five signed cases per week, regardless of job title.</p>
        <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {directory.map((contact) => <label key={contact.id} className="flex items-center gap-2">
            <input type="checkbox" disabled={contact.fixed} checked={contact.fixed || contact.enabled}
              onChange={(e) => submit({ action: "intake", contactId: contact.id, enabled: e.target.checked })} />
            {contact.name}
          </label>)}
        </fieldset>
      </details>
      {phones && <details className="border-t pt-3">
        <summary className="cursor-pointer font-extrabold">Recover phone awards</summary>
        <p className="my-2 text-slate-600">Check Intake eligibility above first. Use all seven final Quo reports
          to restore last week’s calls, texts and coverage. Other weekly results stay frozen.</p>
        <button className={button} disabled={busy} onClick={() => {
          if (window.confirm("Recover missing phone results for last week using the confirmed Intake roster and save an audit record?")) {
            void submit({ action: "phones", reason: "Recovered missing phone awards from seven final Quo reports with verified staff matches and Intake eligibility." });
          }
        }}>Recover phone results</button>
      </details>}
      {(results.length > 0 || missed) && <details className="border-t pt-3">
        <summary className="cursor-pointer font-extrabold">{missed ? "Recover a missed close" : "Correct a finalized result"}</summary>
        <p className="my-2 text-slate-600">{missed
          ? "Rebuild this week from available records. Missing service checks stay unverified."
          : "Change a Trophy Room result for this week. Update the weekly score separately if production changes it."}
          {" "}The original result, your name and the reason will be saved.</p>
        <form onSubmit={(e) => {
          e.preventDefault();
          if (window.confirm("Recalculate affected awards and record this change?")) {
            void submit({ action: missed ? "recover" : "correct", owner, metric, value: Number(value), reason });
          }
        }} className="space-y-3">
          {!missed && <div className="grid items-end gap-3 sm:grid-cols-3">
            <label>Whose result<select className={field} required value={owner} onChange={(e) => {
              setOwner(e.target.value); setMetric(""); setValue("");
            }}><option value="">Choose a person or firm</option>
              {results.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
            <label>Metric<select className={field} required value={metric} onChange={(e) => {
              setMetric(e.target.value); setValue("");
            }}><option value="">Choose a metric</option>
              {selected?.fields.map(({ key }) => <option key={key} value={key}>
                {key === "responses" ? "Responses due" : key === "coverage" ? "Days over five missed" : METRICS[key]}
              </option>)}</select></label>
            <label>New {metric === "overall" ? "score (%)" : "value"} · Was {oldValue}
              <input className={field} required type="number" min="0" step="any" value={value} onChange={(e) => setValue(e.target.value)} />
            </label>
          </div>}
          <label className="block">Reason<input className={field} required maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          <button className={button} disabled={busy || !reason.trim()}>{missed ? "Recover week" : "Save correction"}</button>
        </form>
      </details>}
    </section>
  );
}
