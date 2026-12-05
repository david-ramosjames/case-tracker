/** Recognizable silhouette family for a collectible set. */
export type UnlockEmblem = "envelope" | "star" | "calendar" | "gavel" | "file" | "trophy" | "check";

export type UnlockPeriod = "week" | "month";

export type UnlockScope =
  | "individual"
  | "paralegal"
  | "attorney"
  | "legal_assistant"
  | "intake"
  | "team";

export type UnlockLadderDef = {
  /** Stable identity: metric + period + owner scope (personal | team). */
  collectionKey: string;
  title: string;
  metricNoun: string;
  period: UnlockPeriod;
  start: number;
  increment: number;
  /** Award id builder — target is always the unlock number. */
  awardId: (target: number) => string;
  scope: UnlockScope;
  emblem: UnlockEmblem;
  /** How many locked tiers beyond the next one to keep generated for browse. */
  aheadTiers?: number;
  art?: string;
};

export type UnlockRuntimeState = {
  earned: boolean;
  detail: string;
  current?: number;
  target?: number;
};

export type LadderAwardSeed = {
  id: string;
  title: string;
  scope: UnlockScope;
  kind: "unlock";
  thresholdLabel: string;
  tierGroup: string;
  collectionKey: string;
  tierLabel: string;
  metricNoun: string;
  unlockTarget: number;
  emblem: UnlockEmblem;
  art?: string;
};

/** Recurring count collections: start at configured threshold, then +5. */
export const UNLOCK_LADDERS: UnlockLadderDef[] = [
  {
    collectionKey: "demands|month|personal",
    title: "Demands sent",
    metricNoun: "demands",
    period: "month",
    start: 10,
    increment: 5,
    awardId: (t) => `para-unlock-demands-${t}`,
    scope: "paralegal",
    emblem: "envelope",
  },
  {
    collectionKey: "lawsuits|month|personal",
    title: "Lawsuits sent",
    metricNoun: "lawsuits",
    period: "month",
    start: 10,
    increment: 5,
    awardId: (t) => `para-unlock-lawsuits-${t}`,
    scope: "paralegal",
    emblem: "gavel",
  },
  {
    collectionKey: "five-star-reviews|month|personal",
    title: "Five-star reviews",
    metricNoun: "five-star reviews",
    period: "month",
    start: 5,
    increment: 5,
    awardId: (t) => `ind-unlock-5star-${t}`,
    scope: "individual",
    emblem: "star",
  },
  {
    collectionKey: "lit-scheduled|month|personal",
    title: "Lit events scheduled",
    metricNoun: "lit events scheduled",
    period: "month",
    start: 15,
    increment: 5,
    awardId: (t) => `para-unlock-lit-${t}`,
    scope: "paralegal",
    emblem: "calendar",
  },
  {
    collectionKey: "settlements|month|personal",
    title: "Settlements",
    metricNoun: "settlements",
    period: "month",
    start: 5,
    increment: 5,
    awardId: (t) => `att-unlock-settlements-${t}`,
    scope: "attorney",
    emblem: "check",
  },
  {
    collectionKey: "disbursements|month|personal",
    title: "Disbursements",
    metricNoun: "disbursements",
    period: "month",
    start: 5,
    increment: 5,
    awardId: (t) => `att-unlock-disbursements-${t}`,
    scope: "attorney",
    emblem: "check",
  },
  {
    collectionKey: "lit-completed|month|personal",
    title: "Lit events completed",
    metricNoun: "lit events completed",
    period: "month",
    start: 15,
    increment: 5,
    awardId: (t) => `att-unlock-lit-completed-${t}`,
    scope: "attorney",
    emblem: "calendar",
  },
  {
    collectionKey: "lit-scheduled|month|attorney",
    title: "Lit events scheduled",
    metricNoun: "lit events scheduled",
    period: "month",
    start: 15,
    increment: 5,
    awardId: (t) => `att-unlock-lit-scheduled-${t}`,
    scope: "attorney",
    emblem: "calendar",
  },
  {
    collectionKey: "signed|week|intake",
    title: "Signed cases",
    metricNoun: "signed cases",
    period: "week",
    start: 5,
    increment: 5,
    awardId: (t) => `int-unlock-signed-${t}-week`,
    scope: "intake",
    emblem: "file",
  },
  {
    collectionKey: "signed|month|intake",
    title: "Signed cases",
    metricNoun: "signed cases",
    period: "month",
    start: 20,
    increment: 5,
    awardId: (t) => `int-unlock-signed-${t}-month`,
    scope: "intake",
    emblem: "file",
  },
  {
    collectionKey: "signed|month|team",
    title: "Signed cases",
    metricNoun: "signed cases",
    period: "month",
    start: 40,
    increment: 5,
    awardId: (t) => `team-unlock-signed-${t}`,
    scope: "team",
    emblem: "file",
  },
  {
    collectionKey: "lit-completed|month|team",
    title: "Lit events completed",
    metricNoun: "lit events completed",
    period: "month",
    start: 50,
    increment: 5,
    awardId: (t) => `team-unlock-lit-${t}`,
    scope: "team",
    emblem: "calendar",
  },
  {
    collectionKey: "settlements|month|team",
    title: "Settlements",
    metricNoun: "settlements",
    period: "month",
    start: 20,
    increment: 5,
    awardId: (t) => `team-unlock-settlements-${t}`,
    scope: "team",
    emblem: "check",
  },
  {
    collectionKey: "disbursements|month|team",
    title: "Disbursements",
    metricNoun: "disbursements",
    period: "month",
    start: 20,
    increment: 5,
    awardId: (t) => `team-unlock-disbursements-${t}`,
    scope: "team",
    emblem: "check",
  },
  {
    collectionKey: "lawsuits|month|team",
    title: "Lawsuits sent",
    metricNoun: "lawsuits",
    period: "month",
    start: 25,
    increment: 5,
    awardId: (t) => `team-unlock-lawsuits-${t}`,
    scope: "team",
    emblem: "gavel",
  },
  {
    collectionKey: "demands|month|team",
    title: "Demands sent",
    metricNoun: "demands",
    period: "month",
    start: 25,
    increment: 5,
    awardId: (t) => `team-unlock-demands-${t}`,
    scope: "team",
    emblem: "envelope",
  },
  {
    collectionKey: "discovery|month|team",
    title: "Discovery responses",
    metricNoun: "discovery responses",
    period: "month",
    start: 50,
    increment: 5,
    awardId: (t) => `team-unlock-discovery-${t}`,
    scope: "team",
    emblem: "file",
  },
  {
    collectionKey: "lit-scheduled|month|team",
    title: "Lit events scheduled",
    metricNoun: "lit events scheduled",
    period: "month",
    start: 75,
    increment: 5,
    awardId: (t) => `team-unlock-lit-scheduled-${t}`,
    scope: "team",
    emblem: "calendar",
  },
  {
    collectionKey: "five-star-reviews|week|team",
    title: "Five-star reviews",
    metricNoun: "five-star reviews",
    period: "week",
    start: 5,
    increment: 5,
    awardId: (t) => `team-unlock-5star-${t}-week`,
    scope: "team",
    emblem: "star",
  },
];

/** Fixed / special thresholds — not forced into every-five. */
export const FIXED_UNLOCK_TIERS: Array<{
  collectionKey: string;
  title: string;
  metricNoun: string;
  period: UnlockPeriod;
  tiers: number[];
  awardId: (target: number) => string;
  scope: UnlockScope;
  emblem: UnlockEmblem;
}> = [
  {
    collectionKey: "lit-completed|week|attorney",
    title: "Lit events completed",
    metricNoun: "lit events completed",
    period: "week",
    tiers: [3, 5],
    awardId: (t) => `att-unlock-lit-completed-${t}`,
    scope: "attorney",
    emblem: "calendar",
  },
];

const DEFAULT_AHEAD = 4;
const CATALOG_TIER_COUNT = 12;

export function ladderTargets(ladder: UnlockLadderDef, current = 0): number[] {
  const ahead = ladder.aheadTiers ?? DEFAULT_AHEAD;
  const earnedThrough =
    current >= ladder.start
      ? ladder.start + Math.floor((current - ladder.start) / ladder.increment) * ladder.increment
      : ladder.start - ladder.increment;
  const next = Math.max(ladder.start, earnedThrough + ladder.increment);
  const last = Math.max(next + ahead * ladder.increment, ladder.start + (CATALOG_TIER_COUNT - 1) * ladder.increment);
  const out: number[] = [];
  for (let t = ladder.start; t <= last; t += ladder.increment) out.push(t);
  // Ensure every earned tier exists even if current jumped far.
  if (current >= ladder.start) {
    const topEarned = ladder.start + Math.floor((current - ladder.start) / ladder.increment) * ladder.increment;
    for (let t = ladder.start; t <= topEarned; t += ladder.increment) {
      if (!out.includes(t)) out.push(t);
    }
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

export function unlockStateForTarget(
  current: number,
  target: number,
  opts: { noun: string; period: string },
): UnlockRuntimeState {
  const earned = current >= target;
  if (earned) {
    return {
      earned: true,
      detail: `${current} of ${target} ${opts.noun} · earned ${opts.period}`,
      current,
      target,
    };
  }
  const more = Math.max(0, target - current);
  return {
    earned: false,
    detail: `${current} of ${target} ${opts.noun} · ${more} to go`,
    current,
    target,
  };
}

export function applyUnlockLadder(
  states: Record<string, UnlockRuntimeState>,
  ladder: UnlockLadderDef,
  current: number,
  periodOverride?: string,
) {
  const period =
    periodOverride ?? (ladder.period === "week" ? "this week" : "this month");
  for (const target of ladderTargets(ladder, current)) {
    states[ladder.awardId(target)] = unlockStateForTarget(current, target, {
      noun: ladder.metricNoun,
      period,
    });
  }
}

export function applyFixedUnlockTiers(
  states: Record<string, UnlockRuntimeState>,
  def: (typeof FIXED_UNLOCK_TIERS)[number],
  current: number,
) {
  const period = def.period === "week" ? "last week" : "this month";
  for (const target of def.tiers) {
    states[def.awardId(target)] = unlockStateForTarget(current, target, {
      noun: def.metricNoun,
      period,
    });
  }
}

function awardFromLadder(ladder: UnlockLadderDef, target: number, art?: string): LadderAwardSeed {
  const periodWord = ladder.period === "week" ? "week" : "month";
  return {
    id: ladder.awardId(target),
    title: `${target} or more ${ladder.metricNoun} in a ${periodWord}`,
    scope: ladder.scope,
    kind: "unlock",
    thresholdLabel: `${target} or more / ${periodWord}`,
    tierGroup: ladder.collectionKey,
    collectionKey: ladder.collectionKey,
    tierLabel: String(target),
    metricNoun: ladder.metricNoun,
    unlockTarget: target,
    emblem: ladder.emblem,
    art,
  };
}

export function buildLadderUnlockAwards(): LadderAwardSeed[] {
  const out: LadderAwardSeed[] = [];
  for (const ladder of UNLOCK_LADDERS) {
    for (const target of ladderTargets(ladder, 0)) {
      out.push(awardFromLadder(ladder, target, ladder.art));
    }
  }
  for (const fixed of FIXED_UNLOCK_TIERS) {
    for (const target of fixed.tiers) {
      out.push({
        id: fixed.awardId(target),
        title: `${target} or more ${fixed.metricNoun} in a ${fixed.period}`,
        scope: fixed.scope,
        kind: "unlock",
        thresholdLabel: `${target} or more / ${fixed.period}`,
        tierGroup: fixed.collectionKey,
        collectionKey: fixed.collectionKey,
        tierLabel: String(target),
        metricNoun: fixed.metricNoun,
        unlockTarget: target,
        emblem: fixed.emblem,
      });
    }
  }
  return out;
}

export function findLadderByCollectionKey(key: string) {
  return UNLOCK_LADDERS.find((row) => row.collectionKey === key) ?? null;
}

export function findLadderByAwardId(awardId: string) {
  for (const ladder of UNLOCK_LADDERS) {
    // Match generated ids by probing known targets
    for (const target of ladderTargets(ladder, 0)) {
      if (ladder.awardId(target) === awardId) return ladder;
    }
  }
  return null;
}

/** Roles that see the shared personal five-star monthly collection. */
export function rolesWithPersonalFiveStar(roles: string[]) {
  return roles.some((role) => role === "paralegal" || role === "attorney" || role === "legal_assistant");
}

export function featuredCopy(input: {
  title: string;
  noun: string;
  period: string;
  current: number;
  target: number;
  mode: "next" | "starter" | "complete";
}) {
  if (input.mode === "complete") {
    return {
      headline: input.title,
      progress: `${input.current} / ${input.target} ${input.period}`,
      line: `Collection complete through ${input.target}+`,
    };
  }
  const remaining = Math.max(0, input.target - input.current);
  if (input.mode === "starter" || input.current <= 0) {
    return {
      headline: input.title,
      progress: `0 / ${input.target} ${input.period}`,
      line: `Earn ${input.target}+ ${input.noun} to unlock the first trophy`,
    };
  }
  return {
    headline: input.title,
    progress: `${input.current} / ${input.target} ${input.period}`,
    line:
      remaining === 1
        ? `1 more to earn the ${input.target}+ trophy`
        : `${remaining} more to earn the ${input.target}+ trophy`,
  };
}

/** Sort key YYYY-MM for month labels like "Nov 2026". */
export function periodSortKey(periodLabel: string): string {
  const months: Record<string, string> = {
    jan: "01",
    january: "01",
    feb: "02",
    february: "02",
    mar: "03",
    march: "03",
    apr: "04",
    april: "04",
    may: "05",
    jun: "06",
    june: "06",
    jul: "07",
    july: "07",
    aug: "08",
    august: "08",
    sep: "09",
    sept: "09",
    september: "09",
    oct: "10",
    october: "10",
    nov: "11",
    november: "11",
    dec: "12",
    december: "12",
  };
  const match = periodLabel.trim().match(/^([A-Za-z]+)\s+(\d{4})$/);
  if (match) {
    const mm = months[match[1]!.toLowerCase()];
    if (mm) return `${match[2]}-${mm}`;
  }
  const iso = periodLabel.trim().match(/^(\d{4})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}`;
  const week = periodLabel.trim().match(/week of\s+(\d{4}-\d{2}-\d{2})/i);
  if (week) return week[1]!;
  return periodLabel;
}

export function sortWinsByPeriodDesc<T extends { periodLabel: string; periodStart?: string }>(wins: T[]): T[] {
  return [...wins].sort((a, b) => {
    const ak = a.periodStart ?? periodSortKey(a.periodLabel);
    const bk = b.periodStart ?? periodSortKey(b.periodLabel);
    return bk.localeCompare(ak) || b.periodLabel.localeCompare(a.periodLabel);
  });
}
