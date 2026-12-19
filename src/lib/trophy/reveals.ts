import { CATALOG, type Definition } from "./catalog";
import { evaluate } from "./achievements";
import { shiftWeekStart } from "./compute";

export const REVEALS = {
  gold: "Lone Star Gold",
  arcade: "Neon Arcade",
  bloom: "Bluebonnet Bloom",
  fiesta: "Austin Fiesta",
} as const;
export type RevealStyle = keyof typeof REVEALS;
export const styles = Object.keys(REVEALS) as RevealStyle[];

export function surprise(previous?: RevealStyle, random = Math.random) {
  const choices = styles.filter(style => style !== previous);
  return choices[Math.floor(random() * choices.length)];
}

// The reveal theme already varies on replay. Keep the line stable during a
// celebration, including while a second claim saves or a sync retries.
export function presenterLine(def: Definition, firm: boolean, batch: boolean, theme: RevealStyle) {
  if (firm) {
    if (batch) return "Look what we’ve earned together. Great work, team!";
    if (def.kind === "record") return "We just set a firm record. I’m proud of this team!";
    if (def.kind === "streak") return "Together, we’re building a streak. Keep it up, team!";
    if (def.metric === "signed") return "Thank you for helping more families take that first step.";
    return "We did this together. Great job, team!";
  }
  if (batch) return "Look at that collection! You earned every one.";
  if (def.kind === "streak") return ({
    gold: "I love seeing you show up like this. Keep it up!",
    arcade: "You’re on a roll! Let’s keep that streak going.",
    bloom: "That steady effort makes a difference. I’m proud of you!",
    fiesta: "¡Vamos! Keep that streak going!",
  })[theme];
  if (def.kind === "record") return "A new personal best! Take a moment to enjoy it.";
  if (def.kind === "champion") return "What a week! You’ve earned that title.";
  if (def.metric === "reviews") return "Our clients noticed your care. So did I!";
  if (def.metric === "spotlight") return "It’s your turn in the spotlight. Enjoy it!";
  if (def.rule === "perfect") return "You delivered every single week. I’m proud of you!";
  return ({
    gold: "Great job! Keep it up.",
    arcade: "You earned this one. Let’s go for the next!",
    bloom: "I’m proud of the work you put into this.",
    fiesta: "¡Felicidades! You’ve earned it!",
  })[theme];
}

export const SAMPLES = {
  spotlight: ["Bud Light Spotlight", "Leadership recognition"],
  personal: ["Five-star reviews", "Personal award"],
  streak: ["Five-week streak", "Sapphire"],
  emerald: ["Ten-week streak", "Emerald"],
  diamond: ["Fifteen-week streak", "Diamond"],
  firm: ["50 cases signed", "Firm award"],
  group: ["Claim all", "Three trophies"],
} as const;
export type Sample = keyof typeof SAMPLES;

// Deliberately use sample facts, even when an administrator is inspecting a real
// employee's wall. No employee identity, session or write path is involved.
export function sampleReveal(sample: Sample) {
  const award = (id: string, value: number) =>
    evaluate(CATALOG.find(d => d.id === id)!, [{ start: "2026-11-01", value }]);
  const reviews = award("paralegal-month-reviews", 10);
  const weeks = sample === "diamond" ? 15 : sample === "emerald" ? 10 : 5;
  const streak = evaluate(CATALOG.find(d => d.id === "paralegal-run-demand_sent")!,
    Array.from({ length: weeks }, (_, i) => ({
      start: shiftWeekStart("2026-11-30", i + 1 - weeks), value: 5, goal: 4,
    })));
  switch (sample) {
    case "spotlight": return [evaluate(CATALOG.find(d => d.metric === "spotlight")!,
      [{ start: "2026-11-30", value: 1 }])];
    case "personal": return [reviews];
    case "diamond":
    case "emerald":
    case "streak": return [streak];
    case "firm": return [award("firm-month-signed", 50)];
    case "group": return [streak, reviews, award("paralegal-month-lit_event_scheduled", 25)];
  }
}
