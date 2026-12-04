/** Visual asset keys under /public/trophy/. Codex replaces the SVG placeholders with designed art. */
export const TROPHY_ART = {
  logoMark: "/trophy/logo-mark.svg",
  skyline: "/trophy/skyline-austin.svg",
  heroBanner: "/trophy/hero-banner.svg",
  mascot: "/trophy/mascot-armadillo.svg",
} as const;

export type TrophyViewId = "home" | "collection" | "achievements" | "team" | "values";

export const TROPHY_NAV: Array<{ id: TrophyViewId; label: string }> = [
  { id: "home", label: "Home" },
  { id: "collection", label: "My Collection" },
  { id: "achievements", label: "Achievements" },
  { id: "team", label: "Team" },
  { id: "values", label: "Core Values" },
];

export type StickerStatus = "unlocked" | "locked" | "coming_soon";

export type TrophySticker = {
  id: string;
  title: string;
  src: string;
  status: StickerStatus;
  hint?: string;
};

export type TrophyMetric = {
  id: string;
  label: string;
  current: number;
  target: number;
  unit?: "count" | "percent" | "currency" | "rating";
};

export type TrophyCollection = {
  id: string;
  title: string;
  level: number;
  xp: number;
  xpToNext: number;
  metrics: TrophyMetric[];
};

export type ActiveStreak = {
  id: string;
  collection: string;
  weeks: number;
};

export type LevelGoal = {
  id: string;
  label: string;
  done: boolean;
  /** Optional progress for multi-step goals, e.g. 2 of 3 achievements. */
  progressLabel?: string;
};

/** Demo progress until award automation wires to Case Tracker / Quo / Intake. */
export const DEMO_PLAYER = {
  level: 7,
  title: "RJL All-Star",
  xp: 2450,
  xpToNext: 3000,
  nextLevel: 8,
  nextTitle: "Team Leader",
  goals: [
    { id: "xp", label: "Earn 500 more XP", done: false },
    {
      id: "achievements",
      label: "Complete 3 achievements",
      done: false,
      progressLabel: "2 / 3",
    },
    { id: "streak", label: "Maintain a 2-week streak in any collection", done: false },
  ] satisfies LevelGoal[],
};

export const DEMO_COLLECTIONS: TrophyCollection[] = [
  {
    id: "communication",
    title: "Communication",
    level: 6,
    xp: 420,
    xpToNext: 500,
    metrics: [
      { id: "calls", label: "Calls Answered", current: 420, target: 500 },
      { id: "texts", label: "Texts Sent", current: 1180, target: 1500 },
      { id: "available", label: "Available Days Without Unanswered Calls", current: 18, target: 20 },
    ],
  },
  {
    id: "case-performance",
    title: "Case Performance",
    level: 7,
    xp: 720,
    xpToNext: 900,
    metrics: [
      { id: "signed", label: "Signed Cases", current: 12, target: 20 },
      { id: "scores", label: "Scores", current: 92, target: 100, unit: "percent" },
      { id: "production", label: "Production Counts", current: 38, target: 50 },
      { id: "fees", label: "Fees", current: 180_000, target: 200_000, unit: "currency" },
    ],
  },
  {
    id: "client-experience",
    title: "Client Experience",
    level: 5,
    xp: 310,
    xpToNext: 450,
    metrics: [
      { id: "contact", label: "Client Contact", current: 96, target: 100, unit: "percent" },
      { id: "sentiment", label: "Client Sentiment", current: 4.8, target: 5, unit: "rating" },
      { id: "needs", label: "Needs-Response Clear", current: 1, target: 1 },
    ],
  },
  {
    id: "special",
    title: "Special Recognition",
    level: 3,
    xp: 80,
    xpToNext: 200,
    metrics: [],
  },
];

export const DEMO_LOCKED_AWARDS = [
  {
    id: "bud-light",
    title: "Bud Light Spotlight",
    hint: "Coming Soon",
    src: "/trophy/sticker-bud-light.svg",
  },
  {
    id: "five-star",
    title: "Five-Star Review Awards",
    hint: "Coming Soon",
    src: "/trophy/sticker-five-star.svg",
  },
] as const;

export const DEMO_STICKERS: TrophySticker[] = [
  { id: "texas", title: "Texas", src: "/trophy/sticker-texas.svg", status: "unlocked" },
  { id: "capitol", title: "Capitol", src: "/trophy/sticker-capitol.svg", status: "unlocked" },
  { id: "handshake", title: "Handshake", src: "/trophy/sticker-handshake.svg", status: "unlocked" },
  { id: "folder", title: "RJL Folder", src: "/trophy/sticker-folder.svg", status: "unlocked" },
  { id: "bridge", title: "Bridge", src: "/trophy/sticker-bridge.svg", status: "unlocked" },
  { id: "star", title: "Star", src: "/trophy/sticker-star.svg", status: "unlocked" },
  {
    id: "bud-light",
    title: "Bud Light Spotlight",
    src: "/trophy/sticker-bud-light.svg",
    status: "coming_soon",
    hint: "Needs award rule",
  },
  {
    id: "longhorn",
    title: "Longhorn",
    src: "/trophy/sticker-longhorn.svg",
    status: "locked",
    hint: "Unlock with a perfect month",
  },
  {
    id: "five-star",
    title: "Five Star",
    src: "/trophy/sticker-five-star.svg",
    status: "coming_soon",
    hint: "Needs review feed",
  },
];

export const DEMO_STREAKS: ActiveStreak[] = [
  { id: "comm", collection: "Communication", weeks: 4 },
  { id: "client", collection: "Client Experience", weeks: 3 },
];

export const DEMO_TEAM_TROPHIES = [
  { id: "fees-q", title: "Quarterly fees goal", status: "unlocked" as const, detail: "Q4 goal reached" },
  { id: "signed-40", title: "More than 40 cases signed", status: "unlocked" as const, detail: "46 this month" },
  { id: "signed-50", title: "More than 50 cases signed", status: "locked" as const, detail: "46 of 50" },
  { id: "settlements", title: "Settlements streak ≥ 4", status: "unlocked" as const, detail: "4 weeks active" },
];

export function formatTrophyMetric(metric: TrophyMetric) {
  if (metric.unit === "currency") {
    const fmt = (n: number) =>
      new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        notation: n >= 1000 ? "compact" : "standard",
        maximumFractionDigits: 0,
      }).format(n);
    return `${fmt(metric.current)} / ${fmt(metric.target)}`;
  }
  if (metric.unit === "percent") return `${Math.round(metric.current)} / ${Math.round(metric.target)}`;
  if (metric.unit === "rating") return `${metric.current.toFixed(1)} / ${metric.target.toFixed(1)}`;
  return `${metric.current} / ${metric.target}`;
}

export function metricProgress(metric: TrophyMetric) {
  if (!metric.target) return 0;
  return Math.min(100, Math.round((metric.current / metric.target) * 100));
}

export function firstName(fullName: string) {
  const part = fullName.trim().split(/\s+/)[0];
  return part || "there";
}
