import { CATALOG } from "./catalog";
import { evaluate } from "./achievements";

export const REVEALS = {
  gold: { name: "Lone Star Gold", music: "Victory fanfare" },
  arcade: { name: "Neon Arcade", music: "Retro game beat" },
  bloom: { name: "Bluebonnet Bloom", music: "Music box waltz" },
  fiesta: { name: "Austin Fiesta", music: "Latin dance groove" },
} as const;
export type RevealStyle = keyof typeof REVEALS;
export const styles = Object.keys(REVEALS) as RevealStyle[];

export function surprise(previous?: RevealStyle, random = Math.random) {
  const choices = styles.filter(style => style !== previous);
  return choices[Math.floor(random() * choices.length)];
}

export const SAMPLES = {
  personal: "Personal award · Five-star reviews",
  streak: "Milestone · Five-week streak",
  firm: "Firm award · 50 cases signed",
  group: "Claim all · Three trophies",
} as const;
export type Sample = keyof typeof SAMPLES;

// Deliberately use sample facts, even when a manager is inspecting a real
// employee's wall. No employee identity, session or write path is involved.
export function sampleReveal(sample: Sample) {
  const award = (id: string, value: number) =>
    evaluate(CATALOG.find(d => d.id === id)!, [{ start: "2026-11-01", value }]);
  const reviews = award("paralegal-month-reviews", 10);
  const streak = evaluate(CATALOG.find(d => d.id === "paralegal-run-demand_sent")!,
    ["2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]
      .map(start => ({ start, value: 5, goal: 4 })));
  switch (sample) {
    case "personal": return [reviews];
    case "streak": return [streak];
    case "firm": return [award("firm-month-signed", 50)];
    case "group": return [streak, reviews, award("paralegal-month-lit_event_scheduled", 25)];
  }
}
