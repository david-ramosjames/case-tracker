import { type AwardDef, type AwardRuntimeState } from "@/lib/trophy/catalog";
import { type WeekMetricBag } from "@/lib/trophy/compute";

export type StreakProgressKind = "count" | "clear" | "review" | "signed";

export type StreakProgressSpec = {
  id: string;
  kind: StreakProgressKind;
  target: number;
  noun: string;
  metric?: keyof WeekMetricBag;
  /** Short label for the weekly goal. */
  goalLabel: string;
};

/** Personal streak catalog with weekly goals for progress copy. */
export const PERSONAL_STREAK_SPECS: StreakProgressSpec[] = [
  {
    id: "ind-streak-over-100",
    kind: "count",
    target: 1,
    noun: "weeks over 100%",
    metric: "overall",
    goalLabel: "Score 100%+ this week",
  },
  {
    id: "para-streak-demands",
    kind: "count",
    target: 1,
    noun: "demands",
    metric: "demand_sent",
    goalLabel: "Send 1 demand this week",
  },
  {
    id: "para-streak-lawsuits",
    kind: "count",
    target: 1,
    noun: "lawsuits",
    metric: "lawsuit_filed",
    goalLabel: "Send 1 lawsuit this week",
  },
  {
    id: "para-streak-discovery-2",
    kind: "count",
    target: 2,
    noun: "discovery responses",
    metric: "discovery_responses",
    goalLabel: "Send 2 discovery responses this week",
  },
  {
    id: "para-streak-lit-3",
    kind: "count",
    target: 3,
    noun: "lit events scheduled",
    metric: "lit_event_scheduled",
    goalLabel: "Schedule 3 lit events this week",
  },
  {
    id: "para-streak-contact",
    kind: "clear",
    target: 1,
    noun: "clean contact weeks",
    goalLabel: "No clients over 30 days this week",
  },
  {
    id: "para-streak-sentiment",
    kind: "clear",
    target: 1,
    noun: "clean sentiment weeks",
    goalLabel: "No negative sentiment this week",
  },
  {
    id: "para-streak-5star",
    kind: "review",
    target: 1,
    noun: "five-star reviews",
    goalLabel: "Earn 1 five-star review this week",
  },
  {
    id: "att-streak-settlement",
    kind: "count",
    target: 1,
    noun: "settlements",
    metric: "settlement",
    goalLabel: "Close 1 settlement this week",
  },
  {
    id: "att-streak-disbursement",
    kind: "count",
    target: 1,
    noun: "disbursements",
    metric: "disbursement",
    goalLabel: "Complete 1 disbursement this week",
  },
  {
    id: "att-streak-lit-completed-3",
    kind: "count",
    target: 3,
    noun: "lit events completed",
    metric: "lit_completed_combined",
    goalLabel: "Complete 3 lit events this week",
  },
  {
    id: "att-streak-lit-scheduled-4",
    kind: "count",
    target: 4,
    noun: "lit events scheduled",
    metric: "lit_event_scheduled",
    goalLabel: "Schedule 4 lit events this week",
  },
  {
    id: "att-streak-contact",
    kind: "clear",
    target: 1,
    noun: "clean contact weeks",
    goalLabel: "No clients over 30 days this week",
  },
  {
    id: "att-streak-sentiment",
    kind: "clear",
    target: 1,
    noun: "clean sentiment weeks",
    goalLabel: "No negative sentiment this week",
  },
  {
    id: "att-streak-5star",
    kind: "review",
    target: 1,
    noun: "five-star reviews",
    goalLabel: "Earn 1 five-star review this week",
  },
  {
    id: "la-streak-available",
    kind: "clear",
    target: 1,
    noun: "clean available weeks",
    goalLabel: "No days with >5 available unanswered",
  },
  {
    id: "la-streak-5star",
    kind: "review",
    target: 1,
    noun: "five-star reviews",
    goalLabel: "Earn 1 five-star review this week",
  },
  {
    id: "la-streak-signed",
    kind: "signed",
    target: 1,
    noun: "signed cases",
    goalLabel: "Sign 1 case this week",
  },
  {
    id: "int-streak-signed-5",
    kind: "signed",
    target: 5,
    noun: "signed cases",
    goalLabel: "Sign 5 cases this week",
  },
];

const SPEC_BY_ID = new Map(PERSONAL_STREAK_SPECS.map((row) => [row.id, row]));

export function streakSpec(id: string) {
  return SPEC_BY_ID.get(id) ?? null;
}

export function formatStreakDetail(input: {
  weeks: number;
  open: number | null;
  target: number;
  noun: string;
  kind: StreakProgressKind;
  clearSoFar?: boolean | null;
}) {
  const weeksLabel =
    input.weeks > 0
      ? `${input.weeks}-week streak`
      : "No current streak";

  if (input.kind === "clear") {
    if (input.clearSoFar == null) {
      return `${weeksLabel} · Progress unavailable this week · ${input.noun}`;
    }
    if (input.clearSoFar) {
      return input.weeks > 0
        ? `${weeksLabel} · Clear so far this week · Stay clear through week-end`
        : `${weeksLabel} · Clear so far this week · Stay clear to start`;
    }
    return input.weeks > 0
      ? `${weeksLabel} · Off this week · Clear the board to keep it going`
      : `${weeksLabel} · Off this week · Clear the board to start`;
  }

  if (input.open == null) {
    return `${weeksLabel} · Progress unavailable this week`;
  }

  const need = Math.max(0, input.target - input.open);
  const progress = `${input.open} of ${input.target} ${input.noun} this week`;
  if (input.open >= input.target) {
    return `${weeksLabel} · ${progress} · This week’s goal met`;
  }
  if (input.weeks > 0) {
    return `${weeksLabel} · ${progress} · Send ${need} more to keep it going`;
  }
  return `${weeksLabel} · ${progress} · Send ${need} more to start`;
}

export function openWeekCount(
  openBag: WeekMetricBag | null | undefined,
  spec: StreakProgressSpec,
): number | null {
  if (!openBag || !spec.metric) return null;
  if (spec.metric === "overall") {
    return openBag.overall != null && openBag.overall >= 1 ? 1 : 0;
  }
  const value = openBag[spec.metric];
  return typeof value === "number" ? value : 0;
}

export function streakRowCopy(
  award: AwardDef,
  state: AwardRuntimeState,
  opts?: { open?: number | null; clearSoFar?: boolean | null },
) {
  const spec = streakSpec(award.id);
  const weeks = Number((state.value ?? state.detail.match(/(\d+)\s*-?\s*week/i)?.[1] ?? 0) || 0);
  if (!spec) {
    return {
      goalLabel: award.title,
      line: state.detail,
      weeks,
      active: state.earned,
    };
  }
  const open = opts?.open ?? state.current ?? null;
  return {
    goalLabel: spec.goalLabel,
    line: formatStreakDetail({
      weeks: Number(state.value ?? weeks),
      open: open === undefined ? null : open,
      target: spec.target,
      noun: spec.noun,
      kind: spec.kind,
      clearSoFar: opts?.clearSoFar,
    }),
    weeks: Number(state.value ?? weeks),
    active: state.earned,
  };
}
