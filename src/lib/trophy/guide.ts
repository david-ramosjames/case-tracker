import { periodLabel, type Sticker } from "./achievements";
import { progressLabel, revealWin, STREAK_TIERS, streakProgress } from "./showcase";

export type Topic = "close" | "streak" | "win";

// Start with goals that can still advance this period. Retired, manual,
// perfect-period and already capped awards have no countable next step.
export function guidePicks(items: Sticker[], pending: Sticker[]) {
  const close = items.filter(s => s.def.kind === "award" && s.def.rule === "atLeast" &&
    !s.def.goal && !s.unavailable && s.current != null && s.target != null && s.remaining != null && s.remaining > 0);
  close.sort((a, b) => a.remaining! - b.remaining! || b.current! - a.current!);

  const streak = items.filter(s => s.def.kind === "streak" && s.target != null && !s.pending && !s.unavailable);
  // Prioritize an active run that needs attention over a longer one already on track.
  const priority = (s: Sticker) => s.active ? s.met ? 1 : 2 : 0;
  streak.sort((a, b) => priority(b) - priority(a) || (b.run ?? 0) - (a.run ?? 0));

  const ready = new Set(pending);
  const past = items.filter(s => !ready.has(s) && revealWin(s));
  past.sort((a, b) => revealWin(b)!.start.localeCompare(revealWin(a)!.start));
  return { close, streak, win: [...pending, ...past] };
}

export function guideLine(topic: Topic, item: Sticker, firm: boolean, ready: boolean, visiting?: string) {
  const who = firm ? "We’re" : visiting ? visiting + " is" : "You’re";
  const { def, current, target, remaining } = item;
  if (topic === "close") {
    return who + " at " + current + " of " + target + " this " + def.period + ". " +
      (current ? "Just " : "") + remaining + " more to " + (item.met ? "upgrade" : "reach the goal") + "!";
  }
  if (topic === "streak") {
    const { run, next } = streakProgress(item);
    if (!run) return visiting ? visiting + " has no active streak yet. " + progressLabel(item) + "." : "Let’s start a streak. " + item.criteria;
    const gem = def.period === "week" && STREAK_TIERS.find(tier => tier.weeks === next);
    const count = run + " " + def.period + (run === 1 ? "" : "s") + " in a row!";
    const goal = gem ? " " + gem.name + " at " + next + " weeks." : "";
    return count + " " + progressLabel(item) + "." + goal;
  }
  const win = revealWin(item)!;
  const date = periodLabel(win.start, def.period);
  if (visiting) return visiting + " earned this trophy. " + date + ".";
  if (ready) return date + ". " + (firm ? "One claim lights this up for the whole firm!" : "This one’s yours to claim!");
  return date + ". " + (firm ? "Look what we did together!" : "Look how far you’ve come!");
}
