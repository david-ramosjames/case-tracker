/** Visual asset keys under /public/trophy/. Codex replaces the SVG placeholders with designed art. */
export const TROPHY_ART = {
  logoMark: "/trophy/logo-mark.svg",
  skyline: "/trophy/skyline-austin.svg",
  heroBanner: "/trophy/hero-banner.svg",
  mascot: "/trophy/mascot-armadillo.svg",
  stickers: {
    budLight: "/trophy/sticker-bud-light.svg",
    fiveStar: "/trophy/sticker-five-star.svg",
    texas: "/trophy/sticker-texas.svg",
    capitol: "/trophy/sticker-capitol.svg",
    handshake: "/trophy/sticker-handshake.svg",
    folder: "/trophy/sticker-folder.svg",
    bridge: "/trophy/sticker-bridge.svg",
    star: "/trophy/sticker-star.svg",
    boot: "/trophy/sticker-boot.svg",
    longhorn: "/trophy/sticker-longhorn.svg",
  },
} as const;

export type TrophyViewId =
  | "home"
  | "champions"
  | "streaks"
  | "trophies"
  | "records"
  | "team"
  | "admin";

export const TROPHY_NAV: Array<{ id: TrophyViewId; label: string; adminOnly?: boolean }> = [
  { id: "home", label: "Home" },
  { id: "champions", label: "Champions" },
  { id: "streaks", label: "Streaks" },
  { id: "trophies", label: "Trophies" },
  { id: "records", label: "Record book" },
  { id: "team", label: "Team" },
  { id: "admin", label: "Admin awards", adminOnly: true },
];

export type AwardScope =
  | "individual"
  | "paralegal"
  | "attorney"
  | "legal_assistant"
  | "intake"
  | "team";

/** How the award shows on the wall. */
export type AwardKind = "champion" | "streak" | "unlock" | "record";

export type AwardAvailability = "ready" | "needs_review_feed" | "needs_spotlight_rule";

export type AwardDef = {
  id: string;
  title: string;
  scope: AwardScope;
  kind: AwardKind;
  /** Optional sticker art path. */
  art?: string;
  availability?: AwardAvailability;
  /** Unlock threshold copy, e.g. "10 demands / month". */
  thresholdLabel?: string;
};

export type DemoRole = "paralegal" | "attorney" | "legal_assistant" | "intake";

/**
 * Full award catalog from the firm trophy-room brief.
 * Visibility rules:
 * - champion / record → always on the wall
 * - streak → only while active (demo marks some active)
 * - unlock ("N or more" / ≥) → gray until earned for the open period
 */
export const AWARD_CATALOG: AwardDef[] = [
  // —— Individual ——
  {
    id: "ind-bud-light",
    title: "Bud Light Spotlight",
    scope: "individual",
    kind: "champion",
    art: TROPHY_ART.stickers.budLight,
  },
  {
    id: "ind-highest-score-personal",
    title: "Highest weekly score ever (personal)",
    scope: "individual",
    kind: "record",
    art: TROPHY_ART.stickers.star,
  },
  {
    id: "ind-highest-score-anyone",
    title: "Highest weekly score ever (anyone)",
    scope: "individual",
    kind: "record",
    art: TROPHY_ART.stickers.star,
  },
  {
    id: "ind-streak-over-100",
    title: "Streak of weeks over 100%",
    scope: "individual",
    kind: "streak",
  },
  {
    id: "ind-perfect-month",
    title: "Perfect month (all weeks over 100%)",
    scope: "individual",
    kind: "unlock",
    thresholdLabel: "All weeks in the month ≥ 100%",
    art: TROPHY_ART.stickers.longhorn,
  },
  {
    id: "ind-perfect-quarter",
    title: "Perfect quarter (all weeks over 100%)",
    scope: "individual",
    kind: "unlock",
    thresholdLabel: "All weeks in the quarter ≥ 100%",
  },
  {
    id: "ind-last-week-score-champ",
    title: "Last week’s champion — highest weekly score",
    scope: "individual",
    kind: "champion",
  },

  // —— Paralegal ——
  {
    id: "para-record-demands-personal",
    title: "Most demands in a week (personal)",
    scope: "paralegal",
    kind: "record",
  },
  {
    id: "para-record-demands-anyone",
    title: "Most demands in a week (anyone)",
    scope: "paralegal",
    kind: "record",
  },
  {
    id: "para-record-lawsuits",
    title: "Most lawsuits sent in a week",
    scope: "paralegal",
    kind: "record",
  },
  {
    id: "para-record-discovery",
    title: "Most discovery responses sent in a week",
    scope: "paralegal",
    kind: "record",
  },
  {
    id: "para-record-lit-scheduled",
    title: "Most lit events scheduled in a week",
    scope: "paralegal",
    kind: "record",
  },
  {
    id: "para-streak-demands",
    title: "Streak of weeks with a demand",
    scope: "paralegal",
    kind: "streak",
  },
  {
    id: "para-streak-lawsuits",
    title: "Streak of weeks with a lawsuit",
    scope: "paralegal",
    kind: "streak",
  },
  {
    id: "para-streak-discovery-2",
    title: "Streak of weeks with 2 discovery responses",
    scope: "paralegal",
    kind: "streak",
  },
  {
    id: "para-streak-lit-3",
    title: "Streak of weeks with 3 lit events scheduled",
    scope: "paralegal",
    kind: "streak",
  },
  {
    id: "para-streak-5star",
    title: "Streak of weeks with a 5-star review",
    scope: "paralegal",
    kind: "streak",
    art: TROPHY_ART.stickers.fiveStar,
  },
  {
    id: "para-unlock-demands-10",
    title: "10 or more demands in a month",
    scope: "paralegal",
    kind: "unlock",
    thresholdLabel: "10 or more / month",
  },
  {
    id: "para-unlock-demands-15",
    title: "15 or more demands in a month",
    scope: "paralegal",
    kind: "unlock",
    thresholdLabel: "15 or more / month",
  },
  {
    id: "para-unlock-lawsuits-10",
    title: "10 or more lawsuits in a month",
    scope: "paralegal",
    kind: "unlock",
    thresholdLabel: "10 or more / month",
  },
  {
    id: "para-unlock-5star-5",
    title: "5 or more five-star reviews in a month",
    scope: "paralegal",
    kind: "unlock",
    thresholdLabel: "5 or more / month",
    art: TROPHY_ART.stickers.fiveStar,
  },
  {
    id: "para-unlock-5star-10",
    title: "10 or more five-star reviews in a month",
    scope: "paralegal",
    kind: "unlock",
    thresholdLabel: "10 or more / month",
    art: TROPHY_ART.stickers.fiveStar,
  },
  {
    id: "para-unlock-lit-15",
    title: "15 or more lit events scheduled in a month",
    scope: "paralegal",
    kind: "unlock",
    thresholdLabel: "15 or more / month",
  },
  {
    id: "para-unlock-lit-25",
    title: "25 or more lit events scheduled in a month",
    scope: "paralegal",
    kind: "unlock",
    thresholdLabel: "25 or more / month",
  },
  {
    id: "para-clean-contact",
    title: "No clients over 30 days since contact",
    scope: "paralegal",
    kind: "unlock",
    thresholdLabel: "Current board is clean",
  },
  {
    id: "para-clean-sentiment",
    title: "No negative sentiment clients",
    scope: "paralegal",
    kind: "unlock",
    thresholdLabel: "Current board is clean",
  },
  {
    id: "para-streak-contact",
    title: "Streak of weeks with no clients over 30 days",
    scope: "paralegal",
    kind: "streak",
  },
  {
    id: "para-streak-sentiment",
    title: "Streak of weeks with no negative sentiment clients",
    scope: "paralegal",
    kind: "streak",
  },
  {
    id: "para-last-week-score",
    title: "Last week champion — highest score",
    scope: "paralegal",
    kind: "champion",
  },
  {
    id: "para-last-week-lit",
    title: "Last week lit events champion — most scheduled",
    scope: "paralegal",
    kind: "champion",
  },
  {
    id: "para-current-contact",
    title: "Current week — no clients over 30 days",
    scope: "paralegal",
    kind: "streak",
  },
  {
    id: "para-current-sentiment",
    title: "Current week — no negative client sentiment",
    scope: "paralegal",
    kind: "streak",
  },
  {
    id: "para-needs-response",
    title: "No clients needing a response",
    scope: "paralegal",
    kind: "streak",
  },

  // —— Attorney ——
  {
    id: "att-streak-settlement",
    title: "Streak of weeks with a settlement",
    scope: "attorney",
    kind: "streak",
  },
  {
    id: "att-streak-disbursement",
    title: "Streak of weeks with a disbursement",
    scope: "attorney",
    kind: "streak",
  },
  {
    id: "att-streak-5star",
    title: "Streak of weeks with a 5-star review",
    scope: "attorney",
    kind: "streak",
    art: TROPHY_ART.stickers.fiveStar,
  },
  {
    id: "att-record-lit-completed-personal",
    title: "Most lit events completed in a week (personal)",
    scope: "attorney",
    kind: "record",
  },
  {
    id: "att-record-lit-completed-anyone",
    title: "Most lit events completed in a week (anyone)",
    scope: "attorney",
    kind: "record",
  },
  {
    id: "att-record-settlements",
    title: "Most settlements in a week",
    scope: "attorney",
    kind: "record",
  },
  {
    id: "att-record-disbursements",
    title: "Most disbursements in a week",
    scope: "attorney",
    kind: "record",
  },
  {
    id: "att-unlock-settlements-5",
    title: "5 or more settlements in a month",
    scope: "attorney",
    kind: "unlock",
    thresholdLabel: "5 or more / month",
  },
  {
    id: "att-unlock-settlements-10",
    title: "10 or more settlements in a month",
    scope: "attorney",
    kind: "unlock",
    thresholdLabel: "10 or more / month",
  },
  {
    id: "att-unlock-disbursements-5",
    title: "5 or more disbursements in a month",
    scope: "attorney",
    kind: "unlock",
    thresholdLabel: "5 or more / month",
  },
  {
    id: "att-unlock-disbursements-10",
    title: "10 or more disbursements in a month",
    scope: "attorney",
    kind: "unlock",
    thresholdLabel: "10 or more / month",
  },
  {
    id: "att-unlock-5star-5",
    title: "5 or more five-star reviews in a month",
    scope: "attorney",
    kind: "unlock",
    thresholdLabel: "5 or more / month",
    art: TROPHY_ART.stickers.fiveStar,
  },
  {
    id: "att-unlock-5star-10",
    title: "10 or more five-star reviews in a month",
    scope: "attorney",
    kind: "unlock",
    thresholdLabel: "10 or more / month",
    art: TROPHY_ART.stickers.fiveStar,
  },
  {
    id: "att-streak-contact",
    title: "Streak of weeks with no clients over 30 days",
    scope: "attorney",
    kind: "streak",
  },
  {
    id: "att-streak-sentiment",
    title: "Streak of weeks with no negative sentiment clients",
    scope: "attorney",
    kind: "streak",
  },
  {
    id: "att-current-contact",
    title: "Current week — no clients over 30 days",
    scope: "attorney",
    kind: "streak",
  },
  {
    id: "att-current-sentiment",
    title: "Current week — no negative client sentiment",
    scope: "attorney",
    kind: "streak",
  },
  {
    id: "att-needs-response",
    title: "No clients needing a response",
    scope: "attorney",
    kind: "streak",
  },
  {
    id: "att-unlock-lit-completed-3",
    title: "3 or more lit events completed in a week",
    scope: "attorney",
    kind: "unlock",
    thresholdLabel: "3 or more / week",
  },
  {
    id: "att-unlock-lit-completed-5",
    title: "5 or more lit events completed in a week",
    scope: "attorney",
    kind: "unlock",
    thresholdLabel: "5 or more / week",
  },
  {
    id: "att-streak-lit-completed-3",
    title: "Streak of weeks with at least 3 lit events completed",
    scope: "attorney",
    kind: "streak",
  },
  {
    id: "att-unlock-lit-completed-15",
    title: "15 or more lit events completed in a month",
    scope: "attorney",
    kind: "unlock",
    thresholdLabel: "15 or more / month",
  },
  {
    id: "att-unlock-lit-completed-25",
    title: "25 or more lit events completed in a month",
    scope: "attorney",
    kind: "unlock",
    thresholdLabel: "25 or more / month",
  },
  {
    id: "att-streak-lit-scheduled-4",
    title: "Streak of weeks with at least 4 lit events scheduled",
    scope: "attorney",
    kind: "streak",
  },
  {
    id: "att-unlock-lit-scheduled-15",
    title: "15 or more lit events scheduled in a month",
    scope: "attorney",
    kind: "unlock",
    thresholdLabel: "15 or more / month",
  },
  {
    id: "att-unlock-lit-scheduled-30",
    title: "30 or more lit events scheduled in a month",
    scope: "attorney",
    kind: "unlock",
    thresholdLabel: "30 or more / month",
  },

  // —— Legal assistant ——
  {
    id: "la-record-calls-personal",
    title: "Most calls answered in a week (personal)",
    scope: "legal_assistant",
    kind: "record",
  },
  {
    id: "la-record-calls-anyone",
    title: "Most calls answered in a week (anyone)",
    scope: "legal_assistant",
    kind: "record",
  },
  {
    id: "la-champ-calls",
    title: "Last week champion — most calls answered",
    scope: "legal_assistant",
    kind: "champion",
  },
  {
    id: "la-record-texts-personal",
    title: "Most texts sent in a week (personal)",
    scope: "legal_assistant",
    kind: "record",
  },
  {
    id: "la-record-texts-anyone",
    title: "Most texts sent in a week (anyone)",
    scope: "legal_assistant",
    kind: "record",
  },
  {
    id: "la-champ-texts",
    title: "Last week champion — most texts sent",
    scope: "legal_assistant",
    kind: "champion",
  },
  {
    id: "la-clean-available",
    title: "No days with >5 available but unanswered calls",
    scope: "legal_assistant",
    kind: "unlock",
    thresholdLabel: "Clean week on available-missed",
  },
  {
    id: "la-streak-available",
    title: "Streak of weeks with no days >5 available unanswered",
    scope: "legal_assistant",
    kind: "streak",
  },
  {
    id: "la-current-contact",
    title: "Current week — no clients over 30 days",
    scope: "legal_assistant",
    kind: "streak",
  },
  {
    id: "la-needs-response",
    title: "No clients needing a response",
    scope: "legal_assistant",
    kind: "streak",
  },
  {
    id: "la-streak-5star",
    title: "Streak of weeks with a 5-star review",
    scope: "legal_assistant",
    kind: "streak",
    art: TROPHY_ART.stickers.fiveStar,
  },
  {
    id: "la-unlock-5star-5",
    title: "5 or more five-star reviews in a month",
    scope: "legal_assistant",
    kind: "unlock",
    thresholdLabel: "5 or more / month",
    art: TROPHY_ART.stickers.fiveStar,
  },
  {
    id: "la-unlock-5star-10",
    title: "10 or more five-star reviews in a month",
    scope: "legal_assistant",
    kind: "unlock",
    thresholdLabel: "10 or more / month",
    art: TROPHY_ART.stickers.fiveStar,
  },
  {
    id: "la-signed-last-week",
    title: "Signed case in the last week",
    scope: "legal_assistant",
    kind: "champion",
  },
  {
    id: "la-streak-signed",
    title: "Streak of weeks with a signed case",
    scope: "legal_assistant",
    kind: "streak",
  },

  // —— Intake ——
  {
    id: "int-record-signed-personal",
    title: "Most signed cases in a week (personal)",
    scope: "intake",
    kind: "record",
  },
  {
    id: "int-record-signed-anyone",
    title: "Most signed cases in a week (anyone)",
    scope: "intake",
    kind: "record",
  },
  {
    id: "int-unlock-signed-10-week",
    title: "10 or more signed cases in a week",
    scope: "intake",
    kind: "unlock",
    thresholdLabel: "10 or more / week",
  },
  {
    id: "int-unlock-signed-5-week",
    title: "5 or more signed cases in a week",
    scope: "intake",
    kind: "unlock",
    thresholdLabel: "5 or more / week",
  },
  {
    id: "int-streak-signed-5",
    title: "Streak of weeks with 5 or more signed cases",
    scope: "intake",
    kind: "streak",
  },
  {
    id: "int-unlock-signed-20-month",
    title: "20 or more cases signed in a month",
    scope: "intake",
    kind: "unlock",
    thresholdLabel: "20 or more / month",
  },
  {
    id: "int-unlock-signed-30-month",
    title: "30 or more cases signed in a month",
    scope: "intake",
    kind: "unlock",
    thresholdLabel: "30 or more / month",
  },

  // —— Team ——
  {
    id: "team-fees-goal",
    title: "Quarterly disbursed attorney fees goal achieved",
    scope: "team",
    kind: "unlock",
    thresholdLabel: "Beat the quarter fee goal",
  },
  {
    id: "team-record-fees-quarter",
    title: "Most disbursed attorney fees in a quarter",
    scope: "team",
    kind: "record",
  },
  {
    id: "team-streak-fees",
    title: "Streak of quarters beating fees goals",
    scope: "team",
    kind: "streak",
  },
  {
    id: "team-record-signed-month",
    title: "Most cases signed in a month",
    scope: "team",
    kind: "record",
  },
  {
    id: "team-unlock-signed-40",
    title: "40 or more cases signed in a month",
    scope: "team",
    kind: "unlock",
    thresholdLabel: "40 or more / month",
  },
  {
    id: "team-unlock-signed-50",
    title: "50 or more cases signed in a month",
    scope: "team",
    kind: "unlock",
    thresholdLabel: "50 or more / month",
  },
  {
    id: "team-record-lit-completed-week",
    title: "Most completed lit events in a week",
    scope: "team",
    kind: "record",
  },
  {
    id: "team-record-settlements-week",
    title: "Most settlements in a week",
    scope: "team",
    kind: "record",
  },
  {
    id: "team-record-disbursements-week",
    title: "Most disbursements in a week",
    scope: "team",
    kind: "record",
  },
  {
    id: "team-streak-lit-12",
    title: "Streak of completed lit events > 12",
    scope: "team",
    kind: "streak",
  },
  {
    id: "team-streak-settlements-4",
    title: "Streak of settlements ≥ 4",
    scope: "team",
    kind: "streak",
  },
  {
    id: "team-streak-disbursements-4",
    title: "Streak of disbursements ≥ 4",
    scope: "team",
    kind: "streak",
  },
  {
    id: "team-unlock-lit-50",
    title: "50 or more lit events completed in a month",
    scope: "team",
    kind: "unlock",
    thresholdLabel: "50 or more / month",
  },
  {
    id: "team-unlock-settlements-20",
    title: "20 or more settlements in a month",
    scope: "team",
    kind: "unlock",
    thresholdLabel: "20 or more / month",
  },
  {
    id: "team-unlock-disbursements-20",
    title: "20 or more disbursements in a month",
    scope: "team",
    kind: "unlock",
    thresholdLabel: "20 or more / month",
  },
  {
    id: "team-unlock-lawsuits-25",
    title: "25 or more lawsuits in a month",
    scope: "team",
    kind: "unlock",
    thresholdLabel: "25 or more / month",
  },
  {
    id: "team-unlock-demands-25",
    title: "25 or more demands in a month",
    scope: "team",
    kind: "unlock",
    thresholdLabel: "25 or more / month",
  },
  {
    id: "team-unlock-discovery-50",
    title: "50 or more discovery responses in a month",
    scope: "team",
    kind: "unlock",
    thresholdLabel: "50 or more / month",
  },
  {
    id: "team-unlock-lit-scheduled-75",
    title: "75 or more lit events scheduled in a month",
    scope: "team",
    kind: "unlock",
    thresholdLabel: "75 or more / month",
  },
  {
    id: "team-unlock-5star-5-week",
    title: "5 or more five-star reviews in a week",
    scope: "team",
    kind: "unlock",
    thresholdLabel: "5 or more / week",
    art: TROPHY_ART.stickers.fiveStar,
  },
  {
    id: "team-unlock-5star-10-week",
    title: "10 or more five-star reviews in a week",
    scope: "team",
    kind: "unlock",
    thresholdLabel: "10 or more / week",
    art: TROPHY_ART.stickers.fiveStar,
  },
  {
    id: "team-streak-5star",
    title: "Streak of weeks with at least 1 five-star review",
    scope: "team",
    kind: "streak",
    art: TROPHY_ART.stickers.fiveStar,
  },
];

export type AwardRuntimeState = {
  /** For unlocks: earned this period. For streaks: currently active. */
  earned: boolean;
  /** Progress toward unlock, or streak length. */
  detail: string;
  /** Holder for champions / records. */
  holder?: string;
  value?: string;
};

export function awardState(
  award: AwardDef,
  states?: Record<string, AwardRuntimeState>,
): AwardRuntimeState {
  if (states?.[award.id]) return states[award.id]!;
  const blocked =
    award.availability === "needs_review_feed"
      ? "Waiting on 5-star review feed"
      : award.availability === "needs_spotlight_rule"
        ? "Needs Bud Light Spotlight rule"
        : null;
  if (blocked) return { earned: false, detail: blocked };
  return { earned: false, detail: "Not earned yet" };
}

export function awardsForRole(role: DemoRole) {
  return AWARD_CATALOG.filter((a) => a.scope === "individual" || a.scope === role || a.scope === "team");
}

export function awardsByKind(awards: AwardDef[], kind: AwardKind) {
  return awards.filter((a) => a.kind === kind);
}

/** Streaks only appear while active, unless blocked/unavailable. */
export function visibleStreaks(awards: AwardDef[]) {
  return awards.filter((a) => {
    if (a.kind !== "streak") return false;
    if (a.availability && a.availability !== "ready") return true; // show as blocked tile
    return awardState(a).earned;
  });
}

export function scopeLabel(scope: AwardScope) {
  switch (scope) {
    case "individual":
      return "Individual";
    case "paralegal":
      return "Paralegal";
    case "attorney":
      return "Attorney";
    case "legal_assistant":
      return "Legal assistant";
    case "intake":
      return "Intake";
    case "team":
      return "Team";
  }
}

export function firstName(fullName: string) {
  const part = fullName.trim().split(/\s+/)[0];
  return part || "there";
}

export function personalRecords(role: DemoRole) {
  return awardsForRole(role).filter(
    (a) => a.kind === "record" && (a.id.includes("personal") || a.title.includes("(personal)")),
  );
}

export function anyoneRecords(role: DemoRole) {
  return awardsForRole(role).filter(
    (a) =>
      a.kind === "record" &&
      a.scope !== "team" &&
      (a.id.includes("anyone") ||
        a.title.includes("(anyone)") ||
        (!a.id.includes("personal") && !a.title.includes("(personal)"))),
  );
}

export function teamRecords() {
  return AWARD_CATALOG.filter((a) => a.scope === "team" && a.kind === "record");
}
