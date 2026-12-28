import { evaluate, type Sticker } from "./achievements";
import { definitionsFor, ROLE_LABEL, SIGNING_GOAL, type Metric } from "./catalog";
import { shiftWeekStart } from "./compute";
import type { TrophyWall } from "./wall";

export const tourLabels = { ...ROLE_LABEL, closings: "Disbursements & reviews", signer: "Intake credit", firm: "Firm" };
export type Track = keyof typeof tourLabels;

export function tourTracks(wall: Pick<TrophyWall, "person" | "personal">): Track[] {
  if (wall.personal.some(s => s.def.closingOnly && s.progress !== "Previous role")) return ["closings"];
  const roles = wall.person.roles;
  const signing = wall.personal.some(s => s.def.metric === "signed");
  if (!roles.length) return [signing ? "signer" : "firm"];
  const tracks: Track[] = [...roles];
  if (signing && !roles.includes("intake")) tracks.push("signer");
  return tracks;
}

type Lesson = {
  milestone: Metric; activity: string;
  streak: Metric; habit: string;
  record: Metric; title: string;
};

const signing: Lesson = {
  milestone: "signed", activity: "You get credit when your name is in the Intake field on a signed case.",
  streak: "signed", habit: `Get credit for at least ${SIGNING_GOAL} signed cases each week in Intake Manager.`,
  record: "signed", title: "Each signed case counts once toward the firm’s monthly total.",
};

export const lessons: Record<Track, Lesson> = {
  paralegal: {
    milestone: "demand_sent", activity: "Each demand you send counts toward this monthly trophy.",
    streak: "discovery_responses", habit: "Send at least two discovery responses each week.",
    record: "demand_sent", title: "Lead paralegals in weekly performance or lit events scheduled to earn a weekly title.",
  },
  attorney: {
    milestone: "settlement", activity: "Each settlement counts toward this monthly trophy.",
    streak: "settlement", habit: "Settle at least one case each week.",
    record: "settlement", title: "Lead the attorneys in weekly performance to earn the Top attorney title.",
  },
  legal_assistant: {
    milestone: "reviews", activity: "Each five-star review credited to you counts toward this monthly trophy.",
    streak: "reviews", habit: "Earn at least one five-star review each week.",
    record: "calls", title: "Lead legal assistants and Intake in calls answered or texts sent to earn a weekly title.",
  },
  closings: {
    milestone: "disbursement", activity: "Every completed disbursement across the firm counts toward your monthly goal.",
    streak: "reviews", habit: "Keep your streak with a five-star review each week. Reviews count across all cases only when dated after settlement.",
    record: "disbursement", title: "",
  },
  intake: { ...signing, title: "Lead Intake and legal assistants in calls answered or texts sent to earn a weekly title." },
  signer: signing,
  firm: {
    milestone: "signed", activity: "Every signed case counts once toward the firm’s monthly total.",
    streak: "reviews", habit: "The firm needs one five-star review each week.",
    record: "signed", title: "The board shows the top performers for the latest confirmed week.",
  },
};

// Build only simulated results from the same award definitions as the shelf.
// Neither a staff identifier nor a real win key is submitted by the tour.
export function tourExamples(track: Track, currentWeek: string) {
  const lesson = lessons[track];
  const catalog = track === "closings" ? definitionsFor(["legal_assistant"], false, true)
    : definitionsFor(track === "signer" ? [] : [track], track === "signer");
  const milestone = catalog.find(d => d.kind === "award" && d.metric === lesson.milestone && d.period === "month")!;
  const streak = catalog.find(d => d.kind === "streak" && d.metric === lesson.streak)!;
  const target = milestone.thresholds![0];
  const start = currentWeek.slice(0, 7) + "-01";
  const award = evaluate(milestone, [{ start, value: target }]);
  const run = evaluate(streak, Array.from({ length: 5 }, (_, i) => ({
    start: shiftWeekStart(currentWeek, i - 5), value: streak.thresholds![0],
  })));
  return { target, award, run, lesson };
}

export type TourStop = { label: string; firm: boolean } & (
  | { id: "milestones" | "streaks" | "personal" | "firm" | "claim"; item: Sticker }
  | { id: "individual" | "winners"; item?: never }
);

// Select the actual items on the viewer's shelves. Shelf order changes as
// awards light up, so a row or column is never a stable guidepost.
export function tourStops(wall: TrophyWall, track: Track): TourStop[] {
  const firm = track === "firm";
  const items = firm ? wall.firm : wall.personal;
  const lesson = lessons[track];
  const milestone = items.find(({ def }) => def.kind === "award" && def.metric === lesson.milestone && def.period === "month");
  const streak = items.find(({ def }) => def.kind === "streak" && def.metric === lesson.streak);
  const personal = items.find(({ def }) => def.kind === "record" && def.metric === lesson.record);
  const total = wall.firm.find(({ def }) => def.kind === "record" && def.metric === lesson.record)
    ?? wall.firm.find(({ def }) => def.kind === "record" && def.metric === "signed");
  const steps: TourStop[] = [];
  if (milestone) steps.push({ id: "milestones", label: "Milestones", firm, item: milestone });
  if (streak) steps.push({ id: "streaks", label: "Streaks", firm, item: streak });
  if (!firm && personal) steps.push({ id: "personal", label: "Personal records", firm, item: personal });
  if (total) steps.push({ id: "firm", label: "Firm records", firm: true, item: total });
  if (firm && wall.individualRecords.length) steps.push({ id: "individual", label: "Individual records", firm });
  if (track !== "closings") steps.push({ id: "winners", label: "Weekly winners", firm: true });
  if (milestone) steps.push({ id: "claim", label: "Claiming", firm, item: milestone });
  return steps;
}
