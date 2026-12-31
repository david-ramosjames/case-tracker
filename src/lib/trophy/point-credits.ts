import type { Sticker, Win } from "./achievements";
import { milestoneKey, periodThresholds } from "./catalog";
import { pointLevels } from "./points-guide";
import { reportingStart, weeklyFacts, type Week } from "./wall";

export type PointCredit = {
  owner_key: string;
  achievement: string;
  period_start: string;
  step: number;
  week_start: string;
  points: number;
  win_key: string;
};

function recordPoints(item: Sticker, win: Win, prices: number[]) {
  // The first personal and group highs establish baselines. A shared new
  // group high pays each matching record holder once, including the personal high.
  if (!item.history.some(earlier => earlier.start < win.start)) return 0;
  const groupHigh = item.roleHistory.some(h => h.start === win.start && h.value === win.value) &&
    item.roleHistory.some(h => h.start < win.start);
  return groupHigh && prices[1] ? prices[1] : prices[0];
}

// Rebuild entitlements from confirmed results, never from clicks or the day of a refresh.
// A tier is keyed separately so a mid-month launch cannot pay out an earlier tier.
export function pointCredits(owner: string, items: Sticker[], weeks: Week[], current: string, first: string): PointCredit[] {
  const credits: PointCredit[] = [];
  if (!owner || owner === "firm") return credits;
  for (const item of items) {
    const { def } = item;
    const prices = pointLevels(def).map(level => level.points);
    if (!prices.length) continue;
    const earliest = reportingStart(first, def.period);
    const facts = def.period === "week" ? [] : weeklyFacts(def, weeks, current)
      .filter(w => (!w.open || w.live) && w.start >= earliest).sort((a, b) => a.start.localeCompare(b.start));
    for (const win of item.history) {
      if (win.start < earliest) continue;
      const credit = (week: string, points: number, step = 0, milestone = win.milestone ?? 0) => {
        if (points <= 0 || week < first || week > current || (week === current && !win.live)) return;
        credits.push({ owner_key: owner, achievement: def.id, period_start: win.start, step: milestoneKey(def, win.start, step),
          week_start: week, points, win_key: [def.id, win.start, milestoneKey(def, win.start, milestone)].join("/") });
      };
      if (def.kind === "record") {
        credit(win.start, recordPoints(item, win, prices));
      } else if (def.period === "week") {
        if (def.kind === "champion" && ((def.metric === "overall" && win.value <= 1) ||
          (def.metric === "lit_event_scheduled" && win.value < 4))) continue;
        // Each qualifying streak week counts, including weeks without a new jewel.
        // Weekly milestones pay the highest level reached, once.
        const index = def.kind === "award" && win.milestone ? def.thresholds?.indexOf(win.milestone) : 0;
        credit(win.start, prices[index ?? 0] ?? prices[0]);
      } else {
        const period = facts.filter(w => reportingStart(w.start, def.period) === win.start);
        if (def.rule === "perfect") {
          const last = period.at(-1);
          if (last) credit(last.start, prices[0]);
          continue;
        }
        let total = 0;
        const targets = periodThresholds(def, win.start, win.start === reportingStart(current, def.period)) ?? [];
        for (const week of period) {
          if (week.eligible === false || week.value == null) continue;
          const before = total;
          total += week.value;
          const level = targets.filter(t => t <= total && t <= (win.milestone ?? 0)).at(-1);
          if (!level) continue;
          targets.forEach((threshold, i) => {
            if (threshold > before && threshold <= level) {
              credit(week.start, prices[i] - (prices[i - 1] ?? 0), threshold, level);
            }
          });
        }
      }
    }
  }
  return credits;
}
