import { displayValue, milestoneAfter, type Sticker, type Win } from "./achievements";
import { milestoneKey, type Metric } from "./catalog";
import { chicagoDateParts } from "@/lib/performance/weeks";

export const SEASONS = ["winter", "spring", "summer", "autumn"] as const;
export type Season = typeof SEASONS[number];
export const TOUR_KEY = "tour:room:v1";

export function seasonVisit(date: Date) {
  const { month, year } = chicagoDateParts(date);
  const season = SEASONS[Math.floor((month % 12) / 3)];
  // Winter starts in December and keeps the same key through February.
  // Colons keep this outside the achievement/period/milestone key format.
  return { season, key: `welcome:${season}:${month < 3 ? year - 1 : year}` };
}

export function newInvitations(visit: ReturnType<typeof seasonVisit>, inserted: string[]) {
  return { entrance: inserted.includes(visit.key) ? visit.season : null, tour: inserted.includes(TOUR_KEY) };
}

export function austinSeason(date: Date): Season {
  return seasonVisit(date).season;
}

export function collectionTotals(items: Sticker[]) {
  const runs = items.filter(s => s.def.kind === "streak");
  return {
    earned: items.filter(s => s.history.length > 0).length,
    active: runs.filter(s => s.active).length,
    streaks: runs.length,
  };
}

export const VALUES = {
  Integrity: "Be honest about what we know and clear about what comes next.",
  Compassion: "Take time to listen. Every client deserves care and respect.",
  Trust: "Keep clients informed and follow through on every promise.",
  Advocacy: "Stand up for our clients at every step of their case.",
  Results: "Help clients move forward with outcomes that matter to them.",
};
export type Value = keyof typeof VALUES;
export const valueFor: Record<Metric, Value> = {
  spotlight: "Integrity", overall: "Integrity", contact: "Trust", sentiment: "Compassion",
  coverage: "Trust", reviews: "Compassion", calls: "Compassion", texts: "Trust", signed: "Trust",
  demand_sent: "Advocacy", lawsuit_filed: "Advocacy", discovery_responses: "Integrity",
  lit_event_scheduled: "Trust", lit_completed_combined: "Advocacy", settlement: "Results",
  disbursement: "Results", fees: "Results",
};

// The sheet is numbered across each row. The Spotlight and reviews have separate illustrations.
export type Figure = number | "spotlight" | "reviews";
const figures: Record<Metric, Figure> = {
  overall: 14, demand_sent: 4, lawsuit_filed: 2, discovery_responses: 5, lit_event_scheduled: 6,
  lit_completed_combined: 1, settlement: 9, disbursement: 15, reviews: "reviews", contact: 11,
  sentiment: 3, coverage: 7, calls: 10, texts: 11, signed: 14, fees: 0, spotlight: "spotlight",
};

export function figure(item: Sticker) {
  return figureForDefinition(item.def);
}

export function figureForDefinition(def: Sticker["def"]) {
  if (def.kind === "champion") return def.metric === "overall" ? 13 : figures[def.metric];
  if (def.rule === "perfect") return def.period === "month" ? 7 : 13;
  if (def.metric === "overall") return def.kind === "streak" ? 12 : 0;
  if (def.kind === "award" && def.period === "week") {
    if (def.metric === "signed") return 12;
    if (def.metric === "lit_completed_combined") return 5;
  }
  if (def.metric === "fees" && def.kind === "streak") return 14;
  return figures[def.metric];
}

export function progressLabel(item: Sticker) {
  const { current, target, def } = item;
  if (def.metric === "fees") return item.progress;
  if (def.rule === "atLeast" && current != null && target && current > target) {
    return displayValue(def.metric, current) + " this " + def.period + " · goal " + displayValue(def.metric, target) + "+";
  }
  return item.progress;
}

// Only a confirmed win for this reporting period lights a recurring award.
// A previous win stays in the drawer, and can still be claimed exactly once.
export function currentAward(item: Sticker) {
  return item.periodStart ? item.history.find(win => win.start === item.periodStart) : undefined;
}

export function isLit(item: Sticker) {
  if (item.def.kind === "record") return item.history.length > 0;
  if (item.def.kind === "award" && item.def.rule !== "manual") return !!currentAward(item);
  return !!item.active;
}

// The figure belongs to the collection. Progress, streak counters and tier
// checkmarks still reflect only the reporting period, even after a past claim.
export function shelfLit(item: Sticker, claimed: boolean) {
  return isLit(item) || (claimed && !!revealWin(item));
}

// The bar tracks consecutive qualifying periods. Current activity is shown separately.
export function streakProgress(item: Sticker) {
  const run = item.run ?? 0;
  return { run, next: milestoneAfter(run) };
}

export const STREAK_TIERS = [
  { weeks: 5, name: "Sapphire" },
  { weeks: 10, name: "Emerald" },
  { weeks: 15, name: "Diamond" },
] as const;
export type StreakTier = typeof STREAK_TIERS[number];

export function hasStreakUpgrades(item: Sticker) {
  return item.def.kind === "streak" && item.def.period === "week";
}

// A gap can leave a minimum run without a verified milestone. Use the same
// closed-week wins as the reveal ledger. A new run starts with a plain base.
export function streakTier(item: Sticker, view: "current" | "best" | "reveal" = "current"): StreakTier | undefined {
  if (!hasStreakUpgrades(item)) return;
  if (view === "current" && (!item.active || item.pending)) return;
  const weeks = view === "current" ? item.run ?? 0 : view === "reveal" ? revealWin(item)?.milestone ?? 0
    : item.history.reduce((best, win) => Math.max(best, win.milestone ?? 0), 0);
  return STREAK_TIERS.findLast(tier => weeks >= tier.weeks);
}

export function streakMilestone(item: Sticker) {
  const { run, next } = streakProgress(item);
  const left = next - run;
  return item.pending ? "Awaiting confirmation" :
    left + " more " + item.def.period + (left === 1 ? "" : "s") + " to reach " + next;
}

export function shelves(items: Sticker[]) {
  return (["award", "streak", "record", "champion"] as const).map(kind => ({
    kind,
    items: items.filter(item => item.def.kind === kind).sort((a, b) =>
      Number(isLit(b)) - Number(isLit(a)) || Number(!!b.history.length) - Number(!!a.history.length) ||
      (b.run ?? 0) - (a.run ?? 0)),
  })).filter(s => s.items.length);
}

// A restart remains claimable while the new streak grows. The next milestone
// supersedes it without replacing the previous run's personal best.
export function revealWin(item: Sticker): Win | undefined {
  return item.def.kind === "streak"
    ? item.history.find(win => win.milestone != null || win.start === item.restartedAt) ?? item.history.at(-1)
    : item.history[0];
}

export function isStreakRestart(item: Sticker, win = revealWin(item)) {
  return item.def.kind === "streak" && !!win && win.start === item.restartedAt;
}

export function winKey(item: Sticker) {
  const win = revealWin(item);
  return win ? [item.def.id, win.start, milestoneKey(item.def, win.start, win.milestone ?? 0)].join("/") : undefined;
}

export function claimScope(viewer: string, person: string, firm: boolean, preview: boolean) {
  if (!viewer || (!firm && viewer !== person)) return;
  const mode = preview ? "demo" : "live";
  return firm ? "rjl-reveals-v1:" + mode + ":firm" : "rjl-reveals-v1:" + mode + ":" + viewer + ":personal";
}

export function pendingWins(items: Sticker[], seen: Set<string>) {
  return items.filter(item => {
    const key = winKey(item);
    return !!key && !seen.has(key);
  }).sort((a, b) => revealWin(b)!.start.localeCompare(revealWin(a)!.start));
}
