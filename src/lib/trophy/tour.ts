import { evaluate } from "./achievements";
import { definitionsFor, ROLE_LABEL, SIGNING_GOAL, type Metric } from "./catalog";
import { shiftWeekStart } from "./compute";
import type { TrophyWall } from "./wall";

export const tourLabels = { ...ROLE_LABEL, signer: "Intake credit", firm: "Firm" };
export type Track = keyof typeof tourLabels;

export function tourTracks(wall: Pick<TrophyWall, "person" | "personal">): Track[] {
  const roles = wall.person.roles;
  const signing = wall.personal.some(s => s.def.metric === "signed");
  if (!roles.length) return [signing ? "signer" : "firm"];
  const tracks: Track[] = [...roles];
  if (signing && !roles.includes("intake")) tracks.push("signer");
  return tracks;
}

type Lesson = {
  milestone: Metric; unit: string; activity: string;
  streak: Metric; habit: string;
  record: Metric; best: number; high: number; title: string;
};

const signing: Lesson = {
  milestone: "signed", unit: "case", activity: "Only signed cases naming you in the Intake field in Intake Manager count. Screening alone earns no credit.",
  streak: "signed", habit: `Get credit for at least ${SIGNING_GOAL} signed cases every week. The same goal applies to every Intake handler.`,
  record: "signed", best: 6, high: 11, title: "Each signed case counts once toward the firm’s monthly total.",
};

export const lessons: Record<Track, Lesson> = {
  paralegal: {
    milestone: "demand_sent", unit: "demand", activity: "Send demands to earn a monthly trophy. A perfect quarter takes a score above 100% every eligible week.",
    streak: "discovery_responses", habit: "Send at least two discovery responses each week. Your demands and lawsuits use your Case Tracker goals.",
    record: "demand_sent", best: 5, high: 10, title: "Lead paralegals in weekly performance or lit events scheduled to earn a weekly title.",
  },
  attorney: {
    milestone: "settlement", unit: "settlement", activity: "Reach a settlement milestone each month. A perfect quarter takes a score above 100% every eligible week.",
    streak: "settlement", habit: "Settle at least one case each week. Disbursements and completed litigation events have separate streaks.",
    record: "settlement", best: 3, high: 6, title: "Lead the attorneys in weekly performance to earn the Top attorney title.",
  },
  legal_assistant: {
    milestone: "reviews", unit: "review", activity: "Five-star reviews count for each credited legal assistant, paralegal and attorney. The firm counts each review once.",
    streak: "reviews", habit: "Earn a five-star review each week. If you handle Intake, five signed cases in a week also build a signing streak.",
    record: "calls", best: 130, high: 165, title: "Lead legal assistants and Intake in calls answered or texts sent to earn a weekly title.",
  },
  intake: { ...signing, title: "Lead Intake and legal assistants in calls answered or texts sent to earn a weekly title." },
  signer: signing,
  firm: {
    milestone: "signed", unit: "case", activity: "The whole firm contributes to monthly signing milestones and the quarterly fee goal.",
    streak: "reviews", habit: "The firm keeps this streak going with at least one five-star review every week.",
    record: "signed", best: 6, high: 11, title: "The firm’s monthly signing record combines everyone’s signed cases.",
  },
};

// Build only simulated results from the same award definitions as the shelf.
// Neither a staff identifier nor a real win key is submitted by the tour.
export function tourExamples(track: Track, currentWeek: string) {
  const lesson = lessons[track];
  const catalog = definitionsFor(track === "signer" ? [] : [track], track === "signer");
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
