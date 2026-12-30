"use client";

import { useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight, CircleHelp, Coins, Gift, History, ShoppingBag, Trophy, Wallet } from "lucide-react";
import { shiftWeekStart } from "@/lib/performance/weeks";
import { CATALOG, CATEGORIES, type TrophyViewId } from "@/lib/trophy/catalog";
import { fmt, totals, weekSeries, type Bank, type StoreAction, type StoreItem } from "@/lib/trophy/bank";
import { weekLabel } from "@/lib/trophy/compute";
import { periodLabel } from "@/lib/trophy/achievements";
import { figureForDefinition } from "@/lib/trophy/showcase";
import { Figurine, Modal } from "./sticker";
import { useTrophyWall } from "./trophy-wall-context";
import { PointCounter, useAccount } from "./trophy-account";
import { RewardPreviews } from "./reward-previews";
import { TermsLink } from "./terms-link";

const day = (ymd: string) => new Date(ymd + "T12:00:00Z").toLocaleDateString("en-US", {
  month: "short", day: "numeric", timeZone: "UTC",
});
const receiptDate = (value: string) => new Date(value).toLocaleDateString("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "America/Chicago",
});

function Balance({ bank, visit }: { bank: Bank; visit: (view: TrophyViewId) => void }) {
  const { earned, spent, balance } = totals(bank);
  return <section className="tb-balance tb-panel" data-long={fmt(balance).length > 6} aria-label="Points balance">
    <div className="tb-coin-art" aria-hidden><i /><i /><i /><b>★</b></div>
    <h2 className="tr-label">Available balance</h2>
    <strong><PointCounter value={balance} /> <small>pts</small></strong>
    <dl>
      <div><dt>Earned</dt><dd>{fmt(earned)}</dd></div>
      <div><dt>Spent</dt><dd>{fmt(spent)}</dd></div>
    </dl>
    <button type="button" className="tr-gold" onClick={() => visit("store")}>
      <ShoppingBag size={17} aria-hidden />Points Store<ArrowRight size={16} aria-hidden />
    </button>
  </section>;
}

function Earnings({ bank, visit }: { bank: Bank; visit: (view: TrophyViewId) => void }) {
  const [last, setLast] = useState(bank.currentWeek);
  const [selected, select] = useState(() => bank.credits.reduce((week, entry) =>
    entry.week > week && entry.week >= shiftWeekStart(bank.currentWeek, -7) ? entry.week : week, "") || bank.currentWeek);
  const weeks = weekSeries(bank, last, 8);
  const high = Math.max(1, ...weeks.map(w => w.value));
  const entries = bank.credits.filter(entry => entry.week === selected);
  const selectedTotal = entries.reduce((n, row) => n + row.points, 0);
  const hasPoints = bank.credits.length > 0;
  const page = (direction: number) => {
    const next = shiftWeekStart(last, direction * 8);
    const end = next < bank.currentWeek ? next : bank.currentWeek;
    setLast(end);
    select(end);
  };
  return <>
    <div className="tb-upper">
      <Balance bank={bank} visit={visit} />
      <section className="tb-panel tb-graph" aria-label="Points earned by week">
        <div className="tb-row">
          <div><h2>Points by week</h2><p>{day(weeks[0].week)}{weeks[0].week.slice(0, 4) !== last.slice(0, 4) && ", " + weeks[0].week.slice(0, 4)} – {day(last)}, {last.slice(0, 4)}</p></div>
          <div className="tb-period">
            <button type="button" aria-label="Previous eight weeks" disabled={!bank.firstWeek || weeks[0].week <= bank.firstWeek}
              onClick={() => page(-1)}><ChevronLeft /></button>
            <button type="button" aria-label="Next eight weeks" disabled={last >= bank.currentWeek}
              onClick={() => page(1)}><ChevronRight /></button>
          </div>
        </div>
        <div className="tb-chart">
          {weeks.map(({ week, value, before }) =>
            <button key={week} type="button" aria-label={weekLabel(week) + (before ? ", before points began" : ", " + fmt(value) + " points")}
              disabled={before} aria-pressed={week === selected} onClick={() => select(week)}>
              <span className="tb-bar-track">
                <span className="tb-bar" data-empty={!value} style={{ height: value ? Math.max(4, value * 77 / high) + "%" : "3px" }}>
                  <b>{before ? "–" : fmt(value)}</b>
                </span>
              </span>
              <time dateTime={week}>{day(week)}</time>
            </button>)}
        </div>
        <p className="tb-graph-hint">{hasPoints ? "Select a week to see the trophies behind your points." :
          "Your first confirmed points will appear here."}</p>
      </section>
    </div>
    <section className="tb-panel tb-activity" aria-live="polite" aria-label="Points breakdown">
      <div className="tb-row">
        <h2><Trophy size={21} aria-hidden />Week of {weekLabel(selected)}</h2>
        <strong className="tb-amount">{selectedTotal > 0 && "+"}{fmt(selectedTotal)} pts</strong>
      </div>
      {entries.length ? <ul>{entries.map((entry, i) => {
        const [id, , tier] = entry.key.split("/");
        const def = CATALOG.find(d => d.id === id);
        return <li key={entry.key + i}>
          {def && <Figurine index={figureForDefinition(def)} />}
          <div><h3>{def?.title ?? "Personal trophy"}</h3>
            <p>{def && CATEGORIES[def.kind]}{def?.kind === "award" && Number(tier) > 0 && " · " + tier + "+"}
              {def?.kind === "record" && (entry.points > 100 ? " · Firm individual best" : " · Personal best")}</p>
          </div>
          <b>+{fmt(entry.points)} pts</b>
        </li>;
      })}</ul> : <div className="tb-blank">
        <p>{selected === bank.currentWeek ? "Completed work earns points as you hit your goals. Weekly results post after Monday review." :
          "No points earned this week."}</p>
        <button type="button" className="tb-link" onClick={() => visit("home")}>View My Trophies <ArrowRight size={15} /></button>
      </div>}
    </section>
    {!!bank.adjustments?.length && <section className="tb-panel tb-activity" aria-label="Recent point corrections">
      <h2><History size={21} aria-hidden />Recent point corrections</h2>
      <p>Your balance and weekly totals already include these changes.
        {totals(bank).balance < 0 && " An administrator can review your purchases. Your receipts are still in Purchase history."}</p>
      <ul>{bank.adjustments.map(change => {
        const def = CATALOG.find(d => d.id === change.achievement);
        return <li key={change.id}>
          {def && <Figurine index={figureForDefinition(def)} />}
          <div><h3>{def?.title ?? "Personal trophy"}</h3>
            <p>{def ? CATEGORIES[def.kind] + " · " + periodLabel(change.period, def.period) : change.period}</p>
            <p>Updated {receiptDate(change.date)}</p>
          </div>
          <b data-reversal={change.delta < 0}>{change.delta > 0 && "+"}{fmt(change.delta)} pts</b>
        </li>;
      })}</ul>
    </section>}
    {bank.firstWeek && <p className="tb-foot">Points started the week of {weekLabel(bank.firstWeek)}. Earlier trophies stay in your collection.</p>}
  </>;
}

function GiftBox() {
  return <div className="tb-gift" aria-hidden>
    <i /><i /><i /><span><b /></span><em /><strong>✦</strong>
  </div>;
}

function ManageStore({ bank, submit, busy }: {
  bank: Bank; submit: (action: StoreAction) => Promise<boolean>; busy: boolean;
}) {
  return <details className="tb-panel tb-manage">
    <summary>Manage rewards</summary>
    <p>New rewards are private drafts until you list them. Listing a reward lets staff spend points on it.</p>
    <form onSubmit={async e => {
      e.preventDefault();
      const form = e.currentTarget;
      const data = new FormData(form);
      if (await submit({ action: "draft", name: String(data.get("name")), price: Number(data.get("cost")),
        description: String(data.get("description")) })) form.reset();
    }}>
      <label>Reward name<input name="name" maxLength={80} required /></label>
      <label>Points<input name="cost" type="number" min={1} max={1000000} required /></label>
      <label>Description<input name="description" maxLength={240} /></label>
      <button type="submit" className="tr-gold" disabled={busy}>Save draft</button>
    </form>
    {bank.items.map(item => <div key={item.id} className="tb-row">
      <span>{item.name} · {fmt(item.price)} pts · {item.listed ? "Listed" : "Draft"}</span>
      <button type="button" className="tb-link" disabled={busy}
        onClick={() => submit({ action: "list", item: item.id, listed: !item.listed })}>{item.listed ? "Unlist" : "List reward"}</button>
    </div>)}
  </details>;
}

function Store({ bank, visit }: { bank: Bank; visit: (view: TrophyViewId) => void }) {
  const { save } = useAccount();
  const [order, setOrder] = useState<{ item: StoreItem; request: string }>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const { balance } = totals(bank);
  const items = bank.items.filter(item => item.listed);
  async function submit(action: StoreAction) {
    if (busy) return false;
    setError(""); setMessage(""); setBusy(true);
    try {
      await save(action);
      if (action.action === "buy") {
        setMessage("You redeemed " + fmt(action.price) + " points for " + order?.item.name + ".");
        setOrder(undefined);
      }
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please check your purchase history and try again.");
      return false;
    } finally { setBusy(false); }
  }
  return <>
    <button type="button" className="tb-store-total" onClick={() => visit("bank")}>
      <Wallet size={22} aria-hidden />Available balance <strong><PointCounter value={balance} /> pts</strong>
      <ArrowRight size={17} aria-hidden />
    </button>
    {message && <p role="status" className="tb-notice">{message}</p>}
    <TermsLink separate />
    {!order && error && <p role="alert" className="tb-notice">{error}</p>}
    {items.length > 0 && <div className="tb-list">{items.map(item => (
      <section className="tb-panel tb-offer" key={item.id}>
        <Gift size={36} aria-hidden /><h2>{item.name}</h2><p>{item.description}</p>
        <b><Coins size={17} aria-hidden />{fmt(item.price)} pts</b>
        <button className="tr-gold" type="button" disabled={busy || !bank.canBuy || item.price > balance}
          onClick={() => { setMessage(""); setError(""); setOrder({ item, request: crypto.randomUUID() }); }}>
          {!bank.canBuy ? "Purchases unavailable" : item.price > balance ? fmt(item.price - balance) + " more pts needed" : "Redeem reward"}
        </button>
      </section>
    ))}</div>}
    <RewardPreviews listed={items} />
    <section className="tb-panel tb-activity">
      <h2><History size={22} aria-hidden />Purchase history</h2>
      {bank.purchases.length ? <ul>{bank.purchases.map(p => <li key={p.id}>
        <Gift size={23} aria-hidden /><div><h3>{p.name}</h3><p>{receiptDate(p.date)}</p></div><b>−{fmt(p.price)} pts</b>
      </li>)}</ul> : <p className="tb-blank">Your redeemed rewards will appear here.</p>}
    </section>
    {bank.manage && <ManageStore bank={bank} busy={busy} submit={submit} />}
    {order && <Modal close={() => { if (!busy) setOrder(undefined); }}>
      <div className="tb-confirm">
        <GiftBox />
        <h2 id="tr-title">Redeem {order.item.name}?</h2>
        <p>Spend <b>{fmt(order.item.price)} points</b> from your balance of {fmt(balance)}.</p>
        {order.item.price <= balance && <p>Remaining balance · <b>{fmt(balance - order.item.price)} pts</b></p>}
        <TermsLink separate />
        {error && <p role="alert">{error}</p>}
        <button type="button" className="tr-gold" disabled={busy || order.item.price > balance}
          onClick={() => submit({ action: "buy", item: order.item.id, price: order.item.price, request: order.request })}>
          {busy ? "Redeeming…" : "Confirm purchase"}
        </button>
        <button type="button" disabled={busy} className="tb-link" onClick={() => setOrder(undefined)}>Cancel</button>
      </div>
    </Modal>}
  </>;
}

export function TrophyBank() {
  const { bank, error, reload } = useAccount();
  const { view, navigate } = useTrophyWall();
  const store = view === "store";
  function visit(next: TrophyViewId) {
    navigate(next);
    window.scrollTo(0, 0);
  }
  return <article className="tb-page">
    <header className="tb-row">
      <div><div className="tr-label"><Coins size={16} aria-hidden />RJL Rewards</div>
        <h1>{store ? "Points Store" : "My Points"}</h1></div>
      <button type="button" className="tb-link" onClick={() => visit("points")}><CircleHelp size={17} aria-hidden />How points work</button>
    </header>
    {error ? <p className="tb-notice" role="alert">{error} <button type="button" className="tb-link" onClick={reload}>Retry</button></p>
      : !bank ? <p role="status">Loading your points…</p>
      : !bank.firstWeek ? <p className="tb-panel">Points haven’t started yet. Your existing trophies will stay in your collection.</p>
      : !bank.linked && !store ? <p className="tb-panel">Your account needs a linked staff profile to earn points.</p>
      : store ? <Store bank={bank} visit={visit} /> : <Earnings key={bank.currentWeek} bank={bank} visit={visit} />}
  </article>;
}
