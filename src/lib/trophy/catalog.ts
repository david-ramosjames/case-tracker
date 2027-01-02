export const TROPHY_ART = {
  logoMark: "/trophy/logo-mark.svg",
  skyline: "/trophy/skyline-austin.svg",
} as const;

// Weekly results follow the Monday that starts each Case Tracker week.
export const HISTORY_START = "2026-01-01";
export const FIRST_REPORTING_WEEK = "2026-01-05";
export const SIGNING_GOAL = 5;

export type TrophyViewId = "home" | "team" | "bank" | "store" | "points" | "admin" | "terms";
export const TROPHY_NAV: Array<{ id: TrophyViewId; label: string; adminOnly?: boolean }> = [
  { id: "home", label: "My Trophies" },
  { id: "team", label: "Firm Trophies" },
  { id: "bank", label: "My Points" },
  { id: "store", label: "Points Store" },
  { id: "points", label: "How points work" },
  { id: "admin", label: "Admin Awards", adminOnly: true },
];

export const ROLE_LABEL = {
  paralegal: "Paralegal",
  attorney: "Attorney",
  legal_assistant: "Legal assistant",
  intake: "Intake",
} as const;

export type Role = keyof typeof ROLE_LABEL;
export type Scope = Role | "firm";
export type Period = "week" | "month" | "quarter";
export type Kind = "streak" | "record" | "award" | "champion";
export const CATEGORIES = {
  all: "All", streak: "Streaks", record: "Records", award: "Milestones", champion: "Weekly titles",
} as const;
export type Filter = keyof typeof CATEGORIES;

export function hasTrophyShelves(view: TrophyViewId) {
  return view === "home" || view === "team";
}

// Existing bookmarks render the shared collection in place.
export function trophyDestination(path: string): { view: TrophyViewId; filter?: Filter; anchor?: string } {
  switch (path) {
    case "/trophy/bank": return { view: "bank" };
    case "/trophy/store": return { view: "store" };
    case "/trophy/admin/reconciliation":
    case "/trophy/admin": return { view: "admin" };
    case "/trophy/points": return { view: "points" };
    case "/trophy/terms": return { view: "terms" };
    case "/trophy/team": return { view: "team" };
    case "/trophy/champions": return { view: "team", anchor: "winners" };
    case "/trophy/trophies": return { view: "home", filter: "all", anchor: "shelves" };
    case "/trophy/streaks": return { view: "home", filter: "streak", anchor: "shelves" };
    case "/trophy/records": return { view: "home", filter: "record", anchor: "shelves" };
    default: return { view: "home" };
  }
}

export const METRICS = {
  overall: "Weekly performance",
  demand_sent: "Demands sent",
  lawsuit_filed: "Lawsuits Filed",
  discovery_responses: "Discovery responses",
  lit_event_scheduled: "Lit events scheduled",
  lit_completed_combined: "Lit events completed",
  settlement: "Settlements",
  disbursement: "Disbursements",
  reviews: "Five-star reviews",
  contact: "Client contact",
  sentiment: "Client sentiment",
  coverage: "Call coverage",
  calls: "Calls answered",
  texts: "Texts sent",
  signed: "Cases signed",
  fees: "Disbursed attorney fees",
  spotlight: "Bud Light Spotlight",
} as const;
export type Metric = keyof typeof METRICS;

export type Definition = {
  id: string;
  roles: Scope[];
  kind: Kind;
  metric: Metric;
  title: string;
  period: Period;
  rule: "atLeast" | "above" | "zero" | "perfect" | "manual" | "highest";
  thresholds?: number[];
  goal?: boolean;
  compareRole?: Role;
  titleKey?: string;
  closingOnly?: boolean;
};

// Only completed work can unlock during an open week. A ranking or a zero-issue
// target can change without any action by the recipient, so it waits for close.
export function awardTiming(def: Definition) {
  if (def.rule === "manual") return "spotlight";
  if (def.kind === "champion" || def.rule === "perfect") return "close";
  switch (def.metric) {
    case "settlement": case "disbursement": case "signed": case "reviews":
      return "live";
    case "demand_sent": case "lawsuit_filed": case "discovery_responses":
    case "lit_event_scheduled": case "lit_completed_combined":
      return "done";
    default: return "close";
  }
}

export function earnsDuringWeek(def: Definition) {
  const timing = awardTiming(def);
  return timing === "live" || timing === "done";
}

const score: Role[] = ["paralegal", "attorney"];
const service: Role[] = [...score, "legal_assistant", "intake"];
const para: Role[] = ["paralegal"];
const atty: Role[] = ["attorney"];
const assistant: Role[] = ["legal_assistant", "intake"];
const spotlightRoles: Role[] = [...para, ...assistant];
const firm: Scope[] = ["firm"];

// Adding Intake access to an attorney must not make them eligible for Spotlight.
export function canReceiveSpotlight(roles: readonly string[], handlesDisbursements = false) {
  return !handlesDisbursements && !roles.includes("attorney") && spotlightRoles.some(role => roles.includes(role));
}

export const ATTORNEY_SCHEDULED_MONTH = "attorney-month-lit_event_scheduled";
export const FIRM_DISCOVERY_MONTH = "firm-month-discovery_responses";
const revisedMonth = "2026-12-01";

export function periodThresholds(def: Definition, start: string, open = false) {
  // Reporting weeks belong to their Monday. The Dec 28 week stays on 4
  // through Monday review, even while the first January week is live.
  if (def.roles.includes("firm") && (def.metric === "settlement" || def.metric === "disbursement")) {
    if (def.kind === "streak" && start < "2027-01-04") return [4];
    if (def.kind === "award" && start < "2027-01-01") return [20];
  }
  // A refresh replays the entire collection. Keep closed months on their original goals.
  if (!open && start < revisedMonth) {
    if (def.id === ATTORNEY_SCHEDULED_MONTH) return [15, 30];
    if (def.id === FIRM_DISCOVERY_MONTH) return [50];
  }
  return def.thresholds;
}

export function milestoneKey(def: Definition, start: string, tier: number) {
  // December's first tier was already paid under 15. Reuse that key for
  // claims, credits and Slack deduplication while displaying the new goal.
  return def.id === ATTORNEY_SCHEDULED_MONTH && start === revisedMonth && tier === 16 ? 15 : tier;
}

function streak(roles: Scope[], metric: Metric, target: number | "goal", title = String(METRICS[metric])): Definition {
  return {
    id: `${roles[0]}-run-${metric}`, roles, metric, kind: "streak", title,
    period: metric === "fees" ? "quarter" : "week",
    rule: target === 0 ? "zero" : metric === "overall" || metric === "fees" ? "above" : "atLeast",
    ...(target === "goal" ? { goal: true } : { thresholds: [target] }),
  };
}

function record(roles: Scope[], metric: Metric, compareRole?: Role, period: Period = "week"): Definition {
  return {
    id: `${roles[0]}-best-${metric}`, roles, kind: "record", metric, period, compareRole,
    rule: "highest", title: metric === "overall" ? "Highest weekly score" : METRICS[metric],
  };
}

function award(roles: Scope[], metric: Metric, thresholds: number[], title = String(METRICS[metric]), period: Period = "month"): Definition {
  return {
    id: `${roles[0]}-${period}-${metric}`, roles, metric, title, kind: "award", period, thresholds,
    rule: metric === "overall" ? "perfect" : metric === "spotlight" ? "manual" : "atLeast",
    goal: metric === "fees",
  };
}

function title(role: Role, titleKey: string, metric: Metric, name: string): Definition {
  return { id: titleKey, titleKey, roles: role === "legal_assistant" ? assistant : [role], kind: "champion", title: name, metric, period: "week", rule: "highest" };
}

// One definition per collectible. Role records and threshold upgrades live inside the same sticker.
const baseCatalog: Definition[] = [
  award(spotlightRoles, "spotlight", [], "Bud Light Spotlight", "week"),
  streak(score, "overall", 1, "Weekly performance"),
  award(score, "overall", [], "Perfect month"),
  award(score, "overall", [], "Perfect quarter", "quarter"),
  streak(score, "contact", 0),
  streak(score, "sentiment", 0),
  streak(service, "reviews", 1),
  award(service, "reviews", [5, 10]),

  streak(para, "demand_sent", "goal"),
  streak(para, "lawsuit_filed", "goal"),
  streak(para, "discovery_responses", 2),
  streak(para, "lit_event_scheduled", 3),
  record(para, "overall", "paralegal"),
  record(para, "demand_sent", "paralegal"),
  record(para, "lawsuit_filed", "paralegal"),
  record(para, "discovery_responses", "paralegal"),
  record(para, "lit_event_scheduled", "paralegal"),
  award(para, "demand_sent", [10, 15]),
  award(para, "lawsuit_filed", [10]),
  award(para, "lit_event_scheduled", [15, 25]),
  title("paralegal", "score-paralegal", "overall", "Top paralegal"),
  title("paralegal", "lit-paralegal", "lit_event_scheduled", "Lit events champion"),

  streak(atty, "settlement", 1),
  streak(atty, "disbursement", 1),
  streak(atty, "lit_completed_combined", 3),
  streak(atty, "lit_event_scheduled", 4),
  record(atty, "overall", "attorney"),
  record(atty, "lit_completed_combined", "attorney"),
  record(atty, "settlement", "attorney"),
  record(atty, "disbursement", "attorney"),
  award(atty, "settlement", [5, 10]),
  award(atty, "disbursement", [5, 10]),
  award(atty, "lit_completed_combined", [15, 25]),
  award(atty, "lit_event_scheduled", [16, 25]),
  award(atty, "lit_completed_combined", [5], "Exceptional lit events week", "week"),
  title("attorney", "score-attorney", "overall", "Top attorney"),

  streak(assistant, "coverage", 0),
  streak(assistant, "signed", SIGNING_GOAL),
  record(assistant, "calls", "legal_assistant"),
  record(assistant, "texts", "legal_assistant"),
  title("legal_assistant", "calls", "calls", "Calls champion"),
  title("legal_assistant", "texts", "texts", "Texts champion"),

  record(assistant, "signed", "intake"),
  award(assistant, "signed", [10], "Exceptional signing week", "week"),
  award(assistant, "signed", [20, 30]),

  streak(firm, "lit_completed_combined", 13),
  streak(firm, "settlement", 5),
  streak(firm, "disbursement", 5),
  streak(firm, "reviews", 1),
  streak(firm, "fees", "goal", "Above the fee goal"),
  award(firm, "signed", [40, 50]),
  award(firm, "lit_completed_combined", [50]),
  award(firm, "settlement", [25]),
  award(firm, "disbursement", [25]),
  award(firm, "lawsuit_filed", [25]),
  award(firm, "demand_sent", [25]),
  award(firm, "discovery_responses", [40]),
  award(firm, "lit_event_scheduled", [75]),
  award(firm, "reviews", [5, 10], "Five-star reviews", "week"),
  award(firm, "fees", [], "Quarterly fees goal", "quarter"),
  record(firm, "fees", undefined, "quarter"),
  record(firm, "signed", undefined, "month"),
  record(firm, "lit_completed_combined"),
  record(firm, "settlement"),
  record(firm, "disbursement"),
];

// The closing assistant uses firm-wide activity but keeps personal goals and claim IDs.
const closingAwards: Definition[] = [
  streak(["legal_assistant"], "disbursement", 4),
  streak(["legal_assistant"], "reviews", 1),
  award(["legal_assistant"], "disbursement", [20]),
  award(["legal_assistant"], "reviews", [5, 10], "Five-star reviews", "week"),
  record(["legal_assistant"], "disbursement"),
].map(def => ({ ...def, closingOnly: true }));

export const CATALOG = [...baseCatalog, ...closingAwards];

export function supportsPhones(roles: readonly string[]) {
  return roles.includes("intake") || roles.includes("legal_assistant");
}

export function definitionsFor(roles: Scope[], creditedSigner = false, handlesDisbursements = false) {
  if (handlesDisbursements && !roles.includes("firm")) return closingAwards;
  // Intake Manager credits the saved handler, independent of their login role.
  return baseCatalog.filter((def) => {
    if (def.metric === "spotlight") return canReceiveSpotlight(roles);
    return def.roles.some((role) => roles.includes(role)) ||
      (creditedSigner && !roles.includes("firm") && def.metric === "signed" && !def.roles.includes("firm"));
  });
}
