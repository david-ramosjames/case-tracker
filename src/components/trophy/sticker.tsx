"use client";

import {
  BadgeCheck, BriefcaseBusiness, CalendarCheck, Check, ChevronRight, CircleDollarSign, CircleHelp,
  ClipboardCheck, Crown, FileCheck2, Flame, Gavel, Handshake, Heart, Landmark, LockKeyhole,
  Mail, MessagesSquare, PhoneCall, ShieldCheck, Star, Trophy, X, Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { CATEGORIES, ROLE_LABEL, type Kind, type Metric } from "@/lib/trophy/catalog";
import { displayValue, milestoneAfter, periodLabel, type Sticker, type Win } from "@/lib/trophy/achievements";

const icons = {
  overall: Zap, demand_sent: Mail, lawsuit_filed: Gavel, discovery_responses: ClipboardCheck,
  lit_event_scheduled: CalendarCheck, lit_completed_combined: FileCheck2,
  settlement: Handshake, disbursement: CircleDollarSign, reviews: Star, contact: MessagesSquare,
  sentiment: Heart, coverage: ShieldCheck, calls: PhoneCall, texts: MessagesSquare, signed: BriefcaseBusiness,
  fees: Landmark, spotlight: Star,
} satisfies Record<Metric, typeof Star>;

const kindStyle: Record<Kind, string> = {
  champion: "bg-[#ffedac] text-[#975810] shadow-[#e7b350]",
  record: "bg-[#dce9ff] text-[#2655b0] shadow-[#9ebaf5]",
  award: "bg-[#ffddee] text-[#b51363] shadow-[#f6a2c8]",
  streak: "bg-[#ffe3cf] text-[#c04d11] shadow-[#f3af7d]",
};

export const panel = "min-w-0 rounded-2xl border border-[#e5e2db] bg-white p-4 shadow-[0_3px_0_rgba(25,34,70,.045)] sm:px-5";
export const heading = "text-[17px] font-extrabold tracking-tight text-[#121f46]";
export const link = "inline-flex items-center gap-1 rounded-md text-xs font-extrabold text-pink-700 hover:underline";

export function Emblem({ item, small = false, locked = false }: { item: Sticker; small?: boolean; locked?: boolean }) {
  const { kind, metric } = item.def;
  const Icon = kind === "champion" ? Crown : kind === "record" ? Trophy :
    item.def.rule === "perfect" ? BadgeCheck : icons[metric];
  return (
    <span aria-hidden className={cn("relative inline-grid shrink-0 -rotate-3 place-items-center rounded-[32%] border-2 border-white shadow-[0_3px_0]",
      small ? "h-9 w-9" : "h-[50px] w-[50px]",
      locked ? "bg-slate-100 text-slate-400 shadow-slate-200" : kindStyle[kind])}>
      <Icon size={small ? 19 : 28} strokeWidth={2.3} />
      {!small && <span className={cn("absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full border-2 border-white text-white",
        locked ? "bg-slate-500" : kind === "streak" ? "bg-orange-600" : "bg-emerald-600")}>
        {locked ? <LockKeyhole size={10} /> : kind === "streak" ? <Flame size={12} /> : <Check size={12} strokeWidth={3} />}
      </span>}
    </span>
  );
}

export function Meter({ value, max, gold }: { value: number; max: number; gold?: boolean }) {
  return (
    <div aria-hidden className="h-2 overflow-hidden rounded-full bg-[#eaeef7] shadow-inner">
      <div className={cn("h-full rounded-full bg-gradient-to-r", gold ? "from-amber-400 to-orange-400" : "from-[#ca286f] to-[#ff71ad]")}
        style={{ width: `${Math.min(100, Math.max(0, value / max * 100))}%` }} />
    </div>
  );
}

export function streakLength(item: Sticker) {
  const run = item.run ?? 0;
  if (!run && item.pending) return "Run unconfirmed";
  return `${run}${item.pending ? "+" : ""} ${item.def.period}${run === 1 ? "" : "s"}`;
}

function status(item: Sticker) {
  const owned = item.history.length > 0;
  if (item.unavailable || (item.pending && !item.run)) return owned ? "Collected · Pending" : "Pending";
  if (!owned) return "Locked";
  if (item.def.kind === "streak" && !item.active) return "Collected · Inactive";
  return item.active ? "Active" : "Collected";
}

function valueLabel(item: Sticker) {
  const { def, history } = item;
  if (def.kind === "streak") return item.unavailable && !item.history.length ? "Unavailable" : streakLength(item);
  if (def.kind === "record") return item.progress;
  if (def.kind === "champion" || def.rule === "manual") {
    return history.length ? `${history.length} win${history.length === 1 ? "" : "s"}` : item.progress;
  }
  if (item.highest) return `${item.highest}+ · ${history.length}× earned`;
  if (history.length) return `${history.length}× earned`;
  return item.progress;
}

function subtitle(item: Sticker) {
  const { kind, period, rule } = item.def;
  if (rule === "manual") return "Recognition";
  if (kind === "award") return (period === "week" ? "Weekly" : period === "month" ? "Monthly" : "Quarterly") + " award";
  return { champion: "Champion", record: "Record", streak: "Streak" }[kind];
}

export function StickerTile({ item, onOpen }: { item: Sticker; onOpen: (item: Sticker) => void }) {
  const locked = !item.history.length;
  const streak = item.def.kind === "streak";
  return (
    <button type="button" onClick={() => onOpen(item)} aria-haspopup="dialog"
      className={cn("group flex h-full min-w-0 flex-col items-center rounded-2xl border px-2 py-2.5 text-center shadow-[0_4px_0_#e3dfd6] hover:border-pink-400 focus-visible:ring-2 focus-visible:ring-pink-600",
        locked ? "border-dashed border-slate-300 bg-[#f9fafb]" : "border-[#e5e2da] bg-white")}>
      <span className="mb-1.5 text-[10px] font-extrabold uppercase tracking-[.11em] text-slate-500">{subtitle(item)}</span>
      <Emblem item={item} locked={locked} />
      <span className="mt-2 flex min-h-9 items-center text-sm font-extrabold leading-[1.15rem]">{item.def.title}</span>
      <span className={cn("text-[13px] font-bold", locked ? "text-slate-600" : "text-indigo-800")}>{valueLabel(item)}</span>
      {streak && (!item.unavailable || item.history.length > 0) && <span className="mt-0.5 text-xs font-medium leading-4 text-slate-600">{item.progress}</span>}
      <span className="mt-auto pt-1.5">
        <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold",
          locked ? "bg-slate-200/80 text-slate-600" : item.active ? "bg-orange-50 text-orange-800" : "bg-emerald-50 text-emerald-800")}>
          {item.unavailable && <CircleHelp size={12} />}{status(item)}
        </span>
      </span>
    </button>
  );
}

export function resultText(item: Sticker, win: Win) {
  const { def } = item;
  if (def.rule === "manual") return "Leadership recognition";
  if (def.rule === "perfect") return `${win.value} qualifying weeks`;
  if (def.rule === "zero") return "Goal met";
  const actual = displayValue(def.metric, win.value);
  const value = def.goal && win.target ? `${actual} of ${displayValue(def.metric, win.target)}` : actual;
  if (win.milestone) return def.kind === "streak" ? `${win.milestone}-${def.period} milestone · ${value}` : `${value} · ${win.milestone}+ earned`;
  return value;
}

function History({ item, entries, role = false }: { item: Sticker; entries: Win[]; role?: boolean }) {
  const [all, setAll] = useState(false);
  const record = item.def.kind === "record";
  return (
    <section className="border-t border-slate-200 pt-4">
      <h3 className={heading}>{role && item.def.compareRole ? (item.def.metric === "signed" ? "Firm signing" : item.def.roles.includes("intake") ? "Legal assistant and intake" : ROLE_LABEL[item.def.compareRole]) + " record" : record ? "Record history" : "History"}</h3>
      <p className="mt-1 text-sm text-slate-600">
        {record ? `${entries.length} record-setting result${entries.length === 1 ? "" : "s"}` : `${entries.length} qualifying ${item.def.period}${entries.length === 1 ? "" : "s"}`}
      </p>
      <ul className="mt-2 divide-y divide-slate-100">
        {(all ? entries : entries.slice(0, 6)).map((win) => (
          <li key={win.start} className="py-2 text-sm">
            <div className="flex flex-wrap justify-between gap-1">
              <span className="text-slate-600">{periodLabel(win.start, item.def.period)}</span>
              <span className="font-bold">{resultText(item, win)}</span>
            </div>
            {win.holder && <p className="font-semibold">{win.holder}</p>}
            {win.note && <p className="mt-1 break-words text-slate-600">{win.note}</p>}
          </li>
        ))}
      </ul>
      {entries.length > 6 && <button className={link} onClick={() => setAll(!all)}>{all ? "Show less" : "Show all results"}<ChevronRight size={14} /></button>}
    </section>
  );
}

export function StickerDetail({ item, close, since }: { item: Sticker; close: () => void; since: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    const opener = document.activeElement;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    return () => {
      el.close();
      document.body.style.overflow = oldOverflow;
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);
  const { def } = item;
  const next = milestoneAfter(item.run ?? 0);
  return (
    <dialog ref={dialog} aria-labelledby="sticker-heading" onCancel={close}
      onClick={(e) => { if (e.target === dialog.current) close(); }}
      className="fixed inset-0 mb-0 mt-auto max-h-[90dvh] w-full max-w-none overflow-auto rounded-t-3xl text-[#142142] shadow-2xl backdrop:bg-[#071334]/55 sm:ml-auto sm:mr-0 sm:h-dvh sm:max-h-dvh sm:w-[440px] sm:rounded-none sm:rounded-l-3xl">
      <div className="min-h-full space-y-5 bg-white p-6">
        <div className="flex items-start justify-between">
          <Emblem item={item} locked={!item.history.length} />
          <button type="button" className="rounded-full bg-slate-100 p-2" aria-label="Close details" onClick={close}><X size={21} /></button>
        </div>
        <div>
          <p className="text-xs font-extrabold uppercase tracking-wider text-pink-700">{CATEGORIES[def.kind]} · {status(item)}</p>
          <h2 id="sticker-heading" className="mt-1 text-2xl font-extrabold">{def.title}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">{item.criteria}</p>
        </div>
        <div className="space-y-2 rounded-2xl bg-[#f4f6fb] p-4">
          <p className="text-lg font-extrabold">{valueLabel(item)}</p>
          {item.progress !== valueLabel(item) && <p className="text-sm">{item.progress}</p>}
          {item.target && item.current != null ? <Meter value={item.current} max={item.target} /> : null}
          {item.next && <p className="text-sm font-bold">{item.next}</p>}
          {def.kind === "streak" && <>
            <p className="text-sm">Longest verified run · {item.longest} {def.period}{item.longest === 1 ? "" : "s"}</p>
            <p className="text-sm">{item.pending ? "Missing history. The full run is unconfirmed." :
              `${next - (item.run ?? 0)} more to celebrate ${next} ${def.period}s.`}</p>
            <p className="text-xs text-slate-600">This {def.period} is still open. The counter updates at close.</p>
          </>}
        </div>
        <History item={item} entries={item.history} />
        {def.compareRole && <History item={item} entries={item.roleHistory} role />}
        <p className="text-xs text-slate-500">Limited to available results since {since}. Missing periods are unconfirmed.</p>
      </div>
    </dialog>
  );
}
