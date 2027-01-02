import { earnsDuringWeek, METRICS, periodThresholds, ROLE_LABEL, type Definition, type Metric, type Period } from "./catalog";
import { formatPct, weekLabel } from "./compute";

export type Fact = {
  start: string; // first calendar day, or reporting Monday
  open?: boolean;
  /** Confirmed volume, including completed work from a verified open week. */
  confirmed?: number;
  live?: boolean;
  value?: number;
  goal?: number;
  /** Case Tracker's quarter-end forecast, for display only. */
  projectedRatio?: number;
  eligible?: boolean;
  note?: string;
  holder?: string;
};

export type Win = {
  start: string;
  value: number;
  /** Reconcile this event if the underlying work is corrected before close. */
  live?: true;
  milestone?: number;
  note?: string;
  target?: number;
  holder?: string;
};

export type Sticker = {
  def: Definition;
  history: Win[];
  roleHistory: Win[];
  periodStart?: string;
  current?: number;
  target?: number;
  highest?: number;
  run?: number;
  longest?: number;
  /** Latest confirmed restart. A reveal uses the existing qualifying period's credit. */
  restartedAt?: string;
  pending?: boolean;
  unavailable?: boolean;
  met?: boolean;
  active?: boolean;
  progress: string;
  criteria: string;
  next?: string;
  remaining?: number;
};

export function periodLabel(start: string, period: Period) {
  if (period === "week") return weekLabel(start);
  if (period === "quarter") return `Q${Math.ceil(Number(start.slice(5, 7)) / 3)} ${start.slice(0, 4)}`;
  return new Date(start + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function displayValue(metric: Metric, value: number) {
  if (metric === "overall") return formatPct(value);
  if (metric === "fees") return value.toLocaleString("en-US", {
    style: "currency", currency: "USD", minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
  });
  return Number.isInteger(value) ? String(value) : `${Number(value.toFixed(3))} credits`;
}

export function milestoneAfter(run: number) {
  return (Math.floor(run / 5) + 1) * 5;
}

export function criteria(def: Definition) {
  const metric = METRICS[def.metric].toLowerCase();
  if (def.closingOnly) {
    const source = def.metric === "reviews"
      ? "Every five-star review dated after the case’s settlement counts, whoever handled the case."
      : "You get credit for every completed firm disbursement, whoever handled the case.";
    if (def.kind === "record") return source + " Beat your previous weekly high to set a personal record.";
    const [target, upgrade] = def.thresholds!;
    return source + (def.kind === "streak"
      ? ` Keep your streak going with at least ${target} each week.`
      : ` Earn this trophy at ${target} in a ${def.period}${upgrade ? " and upgrade it at " + upgrade : ""}.`);
  }
  if (def.rule === "manual") return "Chosen by leadership for Bud Light Spotlight.";
  if (def.kind === "champion") {
    const role = def.roles[0];
    const group = def.roles.includes("intake") ? "legal assistant and intake" : role === "firm" ? "firm" : ROLE_LABEL[role].toLowerCase();
    return `Lead the ${group} group in ${metric} for a completed week. Ties share the title.`;
  }
  if (def.kind === "record") return earnsDuringWeek(def)
    ? `Beat your previous ${def.period}ly high for ${metric}. Your best updates as more work counts.` +
      (def.compareRole ? " The group record is decided on Monday." : "")
    : `Set a new high for ${metric} in a completed ${def.period}. Equal results keep the existing record.`;
  if (def.kind === "streak" && def.metric === "signed") {
    return `Sign at least ${def.thresholds![0]} cases each week. Only cases naming you in Intake Manager’s Intake field count.`;
  }
  if (def.kind === "streak" && def.metric === "reviews") return "Earn at least one five-star review each week.";
  if (def.rule === "perfect") return `Finish every eligible reporting week above 100% in a closed ${def.period}.`;
  if (def.metric === "fees") return `${def.rule === "above" ? "Exceed" : "Reach"} the quarterly Case Tracker goal for disbursed attorney fees.`;
  if (def.metric === "overall") return "Finish each reporting week strictly above 100% on the Case Tracker scorecard.";
  if (def.metric === "coverage") return "Finish every assigned day with five or fewer available missed calls in Quo’s daily report.";
  if (def.metric === "contact") return "Have no assigned clients at 30+ days without contact at Monday’s check.";
  if (def.metric === "sentiment") return "Have no assigned clients with negative sentiment at Monday’s check.";
  if (def.goal) return `Meet your Case Tracker goal for ${metric} each week.`;
  const targets = def.thresholds ?? [];
  return `Reach ${targets[0]}+ ${metric} ${def.kind === "streak" ? "each" : "in a"} ${def.period}.` +
    (targets.length > 1 ? ` Upgrade this sticker at ${targets[1]} in the same ${def.period}.` : "");
}

export function recordHistory(facts: Fact[]) {
  const history: Win[] = [];
  let high = 0;
  for (const fact of facts) {
    if ((fact.open && !fact.live) || !isKnown(fact) || fact.value <= high) continue;
    high = fact.value;
    history.push({ start: fact.start, value: high, holder: fact.holder, ...(fact.live && { live: true }) });
  }
  return history.reverse();
}

function isKnown(fact: Fact | undefined): fact is Fact & { value: number } {
  return fact != null && fact.eligible !== false && fact.value != null && Number.isFinite(fact.value);
}

function threshold(def: Definition, fact: Fact) {
  // The signing threshold is shared by all credited handlers, even in older snapshots.
  if (def.goal || def.rule === "perfect") return fact.goal && fact.goal > 0 ? fact.goal : undefined;
  return periodThresholds(def, fact.start, fact.open)?.[0];
}

function qualifies(def: Definition, fact: Fact) {
  if (!isKnown(fact)) return undefined;
  const target = threshold(def, fact);
  if (target == null) return undefined;
  if (def.rule === "zero") return fact.value === 0;
  if (def.rule === "above") return fact.value > target;
  return fact.value >= target;
}

function openProgress(sticker: Sticker, fact?: Fact) {
  const { def } = sticker;
  sticker.periodStart = fact?.start;
  const current = fact?.value;
  const met = fact && qualifies(def, fact);
  const target = fact && threshold(def, fact);
  if (current == null || target == null || met == null) {
    sticker.unavailable = true;
    sticker.progress = fact?.note ?? (def.goal && !target ? "Goal unavailable" : "Progress unavailable");
    return;
  }
  sticker.current = current;
  sticker.met = met;
  sticker.target = def.kind === "streak" ? target : def.thresholds?.find((n) => n > current) ?? def.thresholds?.at(-1) ?? target;
  const time = `this ${def.period}`;
  if (def.rule === "zero") {
    const label = def.metric === "coverage" ? "days over limit" : def.metric === "contact" ? "at 30+ days" : "negative";
    sticker.progress = `${current} ${label} ${time}`;
    return;
  }
  if (def.metric === "fees") {
    const pace = fact?.projectedRatio != null ? "Pacing at " + formatPct(fact.projectedRatio) : "Pace pending";
    sticker.progress = formatPct(current / target) + " of goal";
    if (def.kind === "streak") sticker.progress += " · " + pace;
    else sticker.next = pace;
    return;
  }
  if (def.metric === "overall" && def.kind === "streak") {
    sticker.progress = `${formatPct(current)} this week · goal >100%`;
    return;
  }
  if (def.rule === "perfect") {
    sticker.progress = `${current} of ${target} weeks above 100%`;
    sticker.next = fact?.note;
    return;
  }
  const display = (n: number) => displayValue(def.metric, n);
  sticker.progress = `${display(current)} of ${display(sticker.target)} ${time}`;
  if (def.rule === "above") {
    sticker.next = met ? "Above goal so far" : "Finish above goal";
    return;
  }
  if (sticker.target > current) {
    sticker.remaining = Number((sticker.target - current).toFixed(3));
    sticker.next = `${display(sticker.remaining)} more${met ? " to upgrade" : ""}`;
  }
}

// Input has one entry for every reporting period, oldest first, including unknowns.
// Replaying a corrected period replaces that result instead of appending another win.
export function evaluate(def: Definition, input: Fact[], comparison: Fact[] = []): Sticker {
  const facts = [...new Map(input.map((fact) => [fact.start, fact])).values()]
    .sort((a, b) => a.start.localeCompare(b.start));
  const last = facts.at(-1);
  // Keep the shelf, drawer and progress bar on the open period's actual goals.
  const targets = last?.open ? periodThresholds(def, last.start, true) : def.thresholds;
  const displayDef = targets === def.thresholds ? def : { ...def, thresholds: targets };
  const sticker: Sticker = {
    def: displayDef, criteria: criteria(displayDef), history: [], roleHistory: [], progress: "",
  };
  if (def.kind === "record") {
    sticker.history = recordHistory(facts);
    sticker.roleHistory = recordHistory(comparison);
    const best = sticker.history[0];
    sticker.unavailable = !best && !facts.some((f) => !f.open && isKnown(f));
    sticker.progress = best ? displayValue(def.metric, best.value)
      : sticker.unavailable ? "Awaiting results" : "No record yet";
    return sticker;
  }
  if (def.kind === "champion" || def.rule === "manual") {
    sticker.history = facts.filter(isKnown).filter((f) => !f.open && f.value > 0)
      .map((f) => ({ start: f.start, value: f.value, note: f.note })).reverse();
    sticker.active = !!last && !last.open && (last.value ?? 0) > 0;
    sticker.pending = !isKnown(last);
    sticker.progress = sticker.active ? (def.rule === "manual" ? "In the spotlight" : "Current champion")
      : sticker.pending ? "Selection pending" : "No title this week";
    return sticker;
  }
  let run = 0;
  let longest = 0;
  let uncertain = false;
  let observed = false;
  let openGap = false;
  let missed = false;
  for (const period of facts) {
    if (period.eligible === false) continue;
    if (period.open && !period.live && (def.kind === "streak" || def.rule === "perfect" || def.period === "week")) continue;
    const fact = period.open && "confirmed" in period ? { ...period, value: period.confirmed } : period;
    const hit = qualifies(def, fact);
    // An unfinished week cannot break a run. If Monday's review and the new
    // week overlap, a new hit must not bridge an unearned intervening week.
    if (period.open && def.kind === "streak" && !hit) {
      openGap = true;
      missed = false;
      continue;
    }
    if (openGap) { run = 0; uncertain = false; openGap = false; }
    if (hit == null) {
      // A gap proves neither a break nor a continuation. Only count verifiable runs.
      missed = false;
      uncertain = observed;
      run = 0;
      continue;
    }
    observed = true;
    if (!hit) {
      missed = true;
      uncertain = false;
      run = 0;
      continue;
    }
    const value = fact.value!;
    const win: Win = { start: fact.start, value, target: threshold(def, fact), ...(fact.live && { live: true }) };
    if (def.kind === "streak") {
      // Keep pre-rollout claims unchanged. Only a confirmed miss after an
      // earlier win can restart a streak. Ineligible periods remain paused.
      if (missed && sticker.history.length && fact.start >= "2026-12-28") sticker.restartedAt = fact.start;
      missed = false;
      run += 1;
      longest = Math.max(longest, run);
      if (run % 5 === 0 && !uncertain) win.milestone = run;
    } else if (def.thresholds?.length) {
      win.milestone = periodThresholds(def, fact.start, fact.open)?.filter((t) => t <= value).at(-1);
      sticker.highest = Math.max(sticker.highest ?? 0, win.milestone ?? 0);
    }
    sticker.history.push(win);
  }
  sticker.history.reverse();
  if (def.kind === "streak") {
    sticker.run = run;
    sticker.longest = longest;
    sticker.pending = uncertain || (!observed && facts.some((f) => !f.open && f.eligible !== false));
    sticker.active = run > 0;
  }
  openProgress(sticker, last?.open ? last : undefined);
  return sticker;
}
