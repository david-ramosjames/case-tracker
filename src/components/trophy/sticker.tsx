"use client";

import { Check, ChevronRight, Coins, Flame, History as HistoryIcon, LockKeyhole, RotateCcw, Shuffle, Sparkles, X } from "lucide-react";
import Image from "next/image";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { fmt, plaquePoints } from "@/lib/trophy/bank";
import { pointLevels } from "@/lib/trophy/points-guide";
import { PointCounter } from "./trophy-account";
import { presenterLine, REVEALS, type RevealStyle } from "@/lib/trophy/reveals";
import { CATEGORIES, METRICS, ROLE_LABEL } from "@/lib/trophy/catalog";
import { displayValue, periodLabel, type Sticker, type Win } from "@/lib/trophy/achievements";
import {
  currentAward, figure, type Figure, hasStreakUpgrades, isLit, isStreakRestart, progressLabel, revealWin, shelfLit, shelves,
  STREAK_TIERS, streakMilestone, streakProgress, streakTier, type StreakTier, valueFor, VALUES,
} from "@/lib/trophy/showcase";

export const panel = "min-w-0 rounded-2xl border border-[#e5e2db] bg-white p-4 shadow-[0_3px_0_rgba(25,34,70,.045)] sm:px-5";
export const heading = "text-[17px] font-extrabold tracking-tight text-[#121f46]";
export const link = "inline-flex items-center gap-1 rounded-md text-xs font-extrabold text-pink-700 hover:underline";

export function Figurine({ index, tier, id }: { index: Figure; tier?: StreakTier; id?: string }) {
  const art = index === "reviews" ? " tr-review-stars" : index === "spotlight" ? " tr-spotlight-can" : "";
  return <span aria-hidden className={"tr-figure" + art} data-tier={tier?.name} data-award-id={id}
    style={typeof index === "number" ? {
      backgroundPosition: (index % 4) * 100 / 3 + "% " + Math.floor(index / 4) * 100 / 3 + "%",
    } : undefined}>
    {tier && <span className="tr-jewel" />}
  </span>;
}

function StreakUpgrades({ item }: { item: Sticker }) {
  const best = streakTier(item, "best");
  const current = streakTier(item);
  return (
    <section className="tr-upgrades" aria-label="Streak upgrades">
      <h3>Streak upgrades</h3>
      <ol>{STREAK_TIERS.map(tier => {
        const earned = (best?.weeks ?? 0) >= tier.weeks;
        const active = current === tier;
        return <li key={tier.name} data-tier={tier.name} data-earned={earned} aria-current={active}>
          <span className="tr-jewel" aria-hidden />
          <strong>{tier.name}</strong>
          <small>{tier.weeks} weeks</small>
          <span>{active ? "Current" : earned ? <><Check aria-hidden size={12} /> Earned</> : <><LockKeyhole aria-hidden size={11} /> Locked</>}</span>
        </li>;
      })}</ol>
    </section>
  );
}

export function Meter({ value, max }: { value: number; max: number }) {
  const fraction = max > 0 ? Math.min(100, Math.max(0, value / max * 100)) : 0;
  return <span className="tr-meter" aria-hidden><i style={{ width: fraction + "%" }} /></span>;
}

export function streakLength(item: Sticker) {
  const run = item.run ?? 0;
  if (!run && item.pending) return "Run unconfirmed";
  return `${run}${item.pending ? "+" : ""} ${item.def.period}${run === 1 ? "" : "s"}`;
}

function StreakMeter({ item }: { item: Sticker }) {
  const { run, next } = streakProgress(item);
  if (!run && item.pending) return null;
  return (
    <span className="tr-streak-track" role="progressbar" aria-label={item.def.title + " streak"}
      aria-valuemin={0} aria-valuenow={run} aria-valuemax={next}
      aria-valuetext={run + " of " + next + " " + item.def.period + "s"}>
      <Meter value={run} max={next} />
    </span>
  );
}

function status(item: Sticker) {
  if (isLit(item)) {
    if (item.def.kind === "streak") return "Active";
    if (item.def.kind === "record") return "Record set";
    if (item.def.kind === "champion" || item.def.rule === "manual") return item.progress;
    return "Earned this " + item.def.period;
  }
  if (item.unavailable || item.pending) return "Pending";
  if (item.def.kind === "streak") return "Inactive";
  if (item.def.kind === "award" && item.def.rule !== "manual") {
    return item.met ? "Awaiting confirmation" : "Locked this " + item.def.period;
  }
  return "Locked";
}

function valueLabel(item: Sticker) {
  const { def, history } = item;
  if (def.kind === "streak") return item.unavailable && !item.history.length ? "Unavailable" : streakLength(item);
  if (def.kind === "record") return item.progress;
  if (def.kind === "champion" || def.rule === "manual") {
    return history.length ? `${history.length} win${history.length === 1 ? "" : "s"}` : item.progress;
  }
  return progressLabel(item);
}

function comparisonLabel(item: Sticker) {
  const { def } = item;
  if (def.metric === "signed") return "Firm signing";
  if (def.roles.includes("intake")) return "Legal assistant and intake";
  return def.compareRole ? ROLE_LABEL[def.compareRole] : "";
}

function pathToWin(item: Sticker) {
  const { def, history } = item;
  if (def.kind === "streak") return progressLabel(item);
  if (def.kind === "record") return history.length
    ? periodLabel(history[0].start, def.period) : "Set a " + def.period + "ly high";
  if (def.kind === "champion") return item.active ? "Current champion" :
    def.metric === "lit_event_scheduled" ? "Schedule the most this week" :
    def.metric === "calls" ? "Answer the most this week" : def.metric === "texts" ?
      "Send the most this week" : "Lead your role this week";
  if (def.rule === "manual") return "Chosen by leadership";
  if (def.rule === "perfect") return item.next ?? "Every week above 100%";
  if (item.met && !currentAward(item)) return "Goal met · awaiting confirmation";
  if (!item.current && item.unavailable && def.thresholds?.length) return def.thresholds[0] + "+ in a " + def.period;
  if (item.next) return item.next;
  if (item.unavailable && def.metric === "fees") return "Reach the quarterly goal";
  return item.met ? "Target reached" : item.criteria;
}

export function StickerTile({ item, onOpen, onClaim, onPractice, saving, claimed = false }: {
  item: Sticker; onOpen: () => void; onClaim?: () => void; onPractice?: () => void; saving?: boolean; claimed?: boolean;
}) {
  const { def, history, target, current } = item;
  const locked = !isLit(item);
  const lit = shelfLit(item, claimed);
  const collected = locked && lit;
  const repeatable = def.kind === "award" || def.kind === "champion";
  const confirmedTier = currentAward(item)?.milestone ?? 0;
  const pastClaim = locked && repeatable && history.length > 0;
  const streak = def.kind === "streak";
  const tier = streakTier(item);
  const claimFor = def.roles.includes("firm") ? " for everyone" : "";
  const progress = def.rule === "manual" || def.kind === "champion" ? item.progress :
    streak && !item.pending && !item.unavailable ? "Current streak · " + streakLength(item) : valueLabel(item);
  const tiers = def.thresholds ?? [];
  const roleHigh = item.roleHistory[0];
  const points = plaquePoints(item);
  return (
    <div className="tr-piece" data-locked={!lit} data-award-id={def.id} data-tier={tier?.name}>
      <button type="button" className="tr-examine" onClick={onOpen}>
        <span className="tr-niche" data-lit={streak && item.active}>
          <Figurine index={figure(item)} tier={tier} />
          {tier && <span className="tr-rank">{tier.name}</span>}
          {repeatable && history.length > 1 && <span className="tr-win-count" title={history.length + " wins"}>
            <span aria-hidden>×{history.length}</span>
            <span className="sr-only">{history.length} wins</span>
          </span>}
          <span className="tr-seal">
            {collected ? <Check /> : locked ? <LockKeyhole /> : streak && item.active ? <Flame /> : <Check />}
            <span className="sr-only">{status(item)}</span>
          </span>
        </span>
        <span className="tr-plaque">
          <strong>{def.title}</strong>
          {points && <span className="tb-point-tag"><Coins size={13} aria-hidden />{points}</span>}
          <b>{progress}</b>
          {streak ? <>
            <StreakMeter item={item} />
            <small className="tr-streak-goal">{streakMilestone(item)}</small>
          </> : target != null && target > 0 && current != null && <Meter value={current} max={target} />}
          {pathToWin(item) !== progress && <span>{pathToWin(item)}</span>}
          {def.compareRole && <span className="tr-personal-high">
            <small>Firm individual best</small>
            {roleHigh ? <><strong>{displayValue(def.metric, roleHigh.value)}</strong>
              <small>{roleHigh.holder}</small></> : <small>Awaiting results</small>}
          </span>}
          {def.kind === "award" && tiers.length > 0 && <span className="tr-tiers">
            <small>This {def.period}</small>
            {tiers.map(t => <small key={t} data-earned={confirmedTier >= t}>
              {confirmedTier >= t ? <Check size={11} /> : null}{t}+
            </small>)}
          </span>}
          {collected && <small className="tr-claimed-period">Claimed · {periodLabel(revealWin(item)!.start, def.period)}</small>}
          <span className="tr-history-link">
            {history.length > 0 ? <Figurine index={figure(item)} tier={streakTier(item, "best")} /> : <HistoryIcon size={14} />}
            {!history.length ? "How to earn" : streak ?
              "Best streak · " + item.longest + " " + def.period + (item.longest === 1 ? "" : "s") :
              def.kind === "record" ? "Record history" :
                (locked ? "Past wins" : "Win history") + (item.highest ? " · Best " + item.highest + "+" : "")}
            <ChevronRight size={14} aria-hidden />
          </span>
        </span>
      </button>
      {onPractice && <button type="button" className="tr-claim" onClick={onPractice}><Sparkles size={12} />Practice claim</button>}
      {onClaim && <button type="button" className="tr-claim" disabled={saving} onClick={onClaim}
        title={claimFor ? "Claim for everyone at the firm" : undefined} aria-label={"Claim " + def.title + claimFor + " · " + CATEGORIES[def.kind] + " · " + periodLabel(revealWin(item)!.start, def.period)}>
        <Sparkles size={12} />{pastClaim ? "Claim past win" : "Claim"}
      </button>}
    </div>
  );
}

export function resultText(item: Sticker, win: Win) {
  const { def } = item;
  if (def.rule === "manual") return "Leadership recognition";
  if (def.kind === "champion") return win.note ? "Shared weekly title" : "Weekly winner";
  if (def.rule === "perfect") return `${win.value} qualifying weeks`;
  if (def.rule === "zero") return win.milestone ? win.milestone + "-week milestone · Goal met" : "Goal met";
  const actual = displayValue(def.metric, win.value);
  const value = def.goal && win.target ? `${actual} · goal ${displayValue(def.metric, win.target)}` : actual;
  if (win.milestone) return def.kind === "streak" ? `${win.milestone}-${def.period} milestone · ${value}` : win.value === win.milestone ? `${win.milestone}+ earned` : `${value} · ${win.milestone}+ earned`;
  return value;
}

function History({ item, entries, role = false }: { item: Sticker; entries: Win[]; role?: boolean }) {
  const title = role ? "Firm individual records · " + comparisonLabel(item)
    : item.def.kind === "record" ? "Record history" : item.def.kind === "streak" ? "Qualifying " + item.def.period + "s" : "Win history";
  return (
    <section className="tr-history">
      <h3>{title} <small>({entries.length})</small></h3>
      {entries.length === 0 && <p>No confirmed wins yet.</p>}
      <ol>{entries.map(win => (
        <li key={win.start}>
          <span>{periodLabel(win.start, item.def.period)}</span>
          <b>{resultText(item, win)}</b>
          {win.holder && <strong>{win.holder}</strong>}
          {win.note && item.def.kind !== "champion" && <p>{win.note}</p>}
        </li>
      ))}</ol>
    </section>
  );
}

export function Modal({ children, close, reveal, theme }: {
  children: ReactNode; close: () => void; reveal?: boolean; theme?: RevealStyle;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Restore the scrollbar before the landing effect measures the shelves.
  useLayoutEffect(() => {
    const el = dialog.current!;
    const opener = document.activeElement;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    el.showModal();
    return () => {
      el.close();
      document.body.style.overflow = oldOverflow;
      const focusTarget = opener instanceof HTMLElement && opener.isConnected && opener !== document.body
        ? opener : document.getElementById("shelves");
      focusTarget?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={dialog} data-theme={theme} aria-labelledby="tr-title" onCancel={close}
      onClick={e => { if (e.target === dialog.current) close(); }}
      className={reveal ? "tr-dialog tr-reveal" : "tr-dialog tr-drawer"}>
      <div>
        <button type="button" className="tr-close" aria-label="Close" onClick={close}><X size={21} /></button>
        {children}
      </div>
    </dialog>
  );
}

export function StickerDetail({ item, close, since, claim, replay, saving, error }: {
  item: Sticker; close: () => void; since: string; claim?: () => void; replay?: () => void; saving?: boolean; error?: string;
}) {
  const { def } = item;
  const value = valueFor[def.metric];
  return (
    <Modal close={close}>
      <div className="tr-detail-head" data-locked={!shelfLit(item, !!replay)}>
        <Figurine index={figure(item)} tier={streakTier(item)} />
        <p className="tr-label">{CATEGORIES[def.kind]} · {status(item)}</p>
        <h2 id="tr-title">{def.title}</h2>
        {replay && !isLit(item) && <p className="tr-claimed-period">
          Claimed · {periodLabel(revealWin(item)!.start, def.period)}
        </p>}
        <p>{item.criteria.replace("Upgrade this sticker", "Upgrade this trophy")}</p>
        {plaquePoints(item) && <div className="tb-detail-prices">
          {pointLevels(def).map(level => <div key={level.rule}>
            <span>{level.rule}</span><b><Coins size={14} aria-hidden />{fmt(level.points)} pts</b>
          </div>)}
          <small>{def.kind === "record" ? "Your first result sets a baseline." :
            def.thresholds && def.thresholds.length > 1 ? "Upgrades pay the difference." :
            "Points post when results are confirmed."} Past trophies and replays earn no points.</small>
        </div>}
        {claim && <button disabled={saving} className="tr-gold" onClick={claim}><Sparkles size={16} />{saving ? "Saving…" : "Claim · " + periodLabel(revealWin(item)!.start, def.period)}</button>}
        {claim && def.roles.includes("firm") && <p className="mt-2 text-xs">Claim once for the firm. Everyone can replay it.</p>}
        {replay && <button type="button" className="tr-gold" onClick={replay}>
          <RotateCcw size={16} />Replay celebration
        </button>}
        {error && <p role="alert">{error}</p>}
      </div>
      <section className="tr-summary">
        {item.periodStart && <p>{periodLabel(item.periodStart, def.period)}</p>}
        <b>{valueLabel(item)}</b>
        {def.kind === "streak" ? <>
          <StreakMeter item={item} />
          <p>{item.pending ? "Missing history. The full run is unconfirmed." : streakMilestone(item)}</p>
          <p>{progressLabel(item)}</p>
          <p>Longest verified run · {item.longest} {def.period}{item.longest === 1 ? "" : "s"}</p>
          <small>The counter updates when the {def.period} closes.</small>
        </> : <>
          {progressLabel(item) !== valueLabel(item) && <p>{progressLabel(item)}</p>}
          {item.target && item.current != null ? <Meter value={item.current} max={item.target} /> : null}
          {item.next && <p>{item.next}</p>}
        </>}
      </section>
      {hasStreakUpgrades(item) && <StreakUpgrades item={item} />}
      <p className="tr-principle"><b>{value}</b> · {VALUES[value]}</p>
      {item.highest && <p className="tr-best-tier"><Figurine index={figure(item)} /> All-time best · {item.highest}+</p>}
      <History item={item} entries={item.history} />
      {def.compareRole && <History item={item} entries={item.roleHistory} role />}
      <small>Results since {since}. Missing periods are unconfirmed.</small>
    </Modal>
  );
}

function revealCopy(item: Sticker, win: Win) {
  const { def } = item;
  if (isStreakRestart(item, win)) return { title: def.title, detail: "Streak restarted" };
  if (def.kind === "streak") {
    const detail = win.milestone ? win.milestone + " " + def.period + "s in a row" : "First qualifying " + def.period;
    const tier = streakTier(item, "reveal");
    return { title: def.title, detail: tier ? tier.name + " · " + detail : detail };
  }
  if (def.kind === "award" && win.milestone) {
    const title = displayValue(def.metric, win.value) + " " + METRICS[def.metric].toLowerCase();
    const detail = win.value === win.milestone
      ? (def.period === "week" ? "Weekly" : "Monthly") + " milestone unlocked"
      : win.milestone + "+ milestone unlocked";
    return { title, detail };
  }
  return { title: def.title, detail: resultText(item, win) };
}

const revealTitles = {
  award: "Trophy claimed", streak: "Streak unlocked", record: "Record set", champion: "Weekly title claimed",
};

export function AwardReveal({ items, close, next, firm, theme, preview, replay, place, saving, error, points }: {
  points?: number;
  items: Sticker[]; close: () => void; next?: () => void; firm: boolean;
  theme: RevealStyle; saving?: boolean; error?: string;
  replay?: () => void;
  place?: () => void;
  preview?: { shuffle: () => void; back: () => void; unavailable: boolean; practice?: boolean };
}) {
  const item = items[0];
  const win = revealWin(item)!;
  const value = valueFor[item.def.metric];
  const batch = items.length > 1;
  const label = replay ? "Celebration replay" : batch ? "Trophies claimed" :
    isStreakRestart(item, win) ? "Back on track" : revealTitles[item.def.kind];
  const copy = revealCopy(item, win);
  const art = items.filter((s, i) => items.findIndex(other => figure(other) === figure(s)) === i).slice(0, 3);
  return (
    <Modal reveal theme={theme} close={close}>
      <div className="tr-celebrate">
        <figure className="tr-presenter">
          <span className="tr-applause" aria-hidden>
            <Image src="/trophy/laura-applause.webp" width={1024} height={1024} alt="" unoptimized loading="eager"
              onLoad={event => { event.currentTarget.dataset.ready = "true"; }} />
          </span>
          <Image className="tr-laura" src="/trophy/laura.webp" width={900} height={900} alt="" unoptimized loading="eager" />
          <div className="tr-stage" aria-hidden>
            <div className="tr-orbit" />
            {theme === "fiesta" && <><div className="tr-firework" /><div className="tr-firework" /></>}
            {Array.from({ length: 36 }, (_, i) => <i key={i} style={{
              transform: "rotate(" + (i * 10) + "deg)", animationDelay: (i % 6) * 0.045 + "s",
            }} />)}
            <div className="tr-podium">
              {art.map(s => <Figurine key={s.def.id} id={s.def.id} index={figure(s)} tier={streakTier(s, "reveal")} />)}
            </div>
          </div>
          <figcaption>
            <b>Laura Ramos James</b>
            <span>{presenterLine(item.def, firm, batch, theme)}</span>
          </figcaption>
        </figure>
        <div className="tr-result">
          {preview && <p className="tr-sample-tag">{preview.practice ? "Practice only · No trophy saved" : "Preview · " + REVEALS[theme]}</p>}
          <p className="tr-label">{firm && "Firm · "}{label}</p>
          {!!points && !replay && !preview && !firm && <div className="tb-earned" role="status">
            <Coins size={22} aria-hidden /><b>+<PointCounter value={points} delay={300} /> pts</b> earned
          </div>}
          {batch ? <>
            <h2 id="tr-title">{items.length} trophies claimed</h2>
            <div className="tr-recap">{shelves(items).map(group => (
              <span key={group.kind}>{group.kind === "champion" ? "Weekly titles" : CATEGORIES[group.kind]} <b>{group.items.length}</b></span>
            ))}</div>
            <p className="tr-principle">Sí se puede. Let’s do it together.</p>
          </> : <>
            <h2 id="tr-title">{copy.title}</h2>
            <strong>{copy.detail}</strong>
            <p>{periodLabel(win.start, item.def.period)}</p>
            <p className="tr-principle"><b>{value}</b> · {VALUES[value]}</p>
          </>}
          {error && <p role="alert">{error}</p>}
          {replay ? <>
            <button type="button" className="tr-gold" onClick={replay}><RotateCcw size={16} />Play again</button>
            {place && <button type="button" className="tr-back" onClick={place}>See on shelf</button>}
            <button type="button" className="tr-back" onClick={close}>Back to trophy</button>
          </> : preview ? <>
            {preview.unavailable && <small role="status">Audio is unavailable in this browser.</small>}
            {preview.practice
              ? <button type="button" className="tr-gold" onClick={close}>Finish tour</button>
              : <button type="button" className="tr-gold" onClick={preview.shuffle}><Shuffle size={16} />Play again</button>}
            <button type="button" className="tr-back" onClick={preview.back}>{preview.practice ? "Back to tour" : "Try another award"}</button>
          </> : <>
            <button type="button" className="tr-gold" disabled={saving} onClick={close}>
              {batch ? "Place on shelves" : "Place on shelf"}
            </button>
            {next && <button type="button" className="tr-back" disabled={saving} onClick={next}>Claim next trophy</button>}
          </>}
        </div>
      </div>
    </Modal>
  );
}
