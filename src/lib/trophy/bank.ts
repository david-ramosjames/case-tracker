import { shiftWeekStart } from "@/lib/performance/weeks";
import type { Sticker } from "./achievements";
import { pointLevels } from "./points-guide";
import { winKey } from "./showcase";

export type Credit = { week: string; key: string; points: number };
export type StoreItem = { id: string; name: string; description: string; price: number; listed: boolean };
export type Purchase = { id: string; name: string; price: number; date: string };
export type Bank = {
  firstWeek: string | null;
  currentWeek: string;
  linked: boolean;
  manage: boolean;
  canBuy: boolean;
  credits: Credit[];
  adjustments?: { id: number; date: string; achievement: string; period: string; delta: number }[];
  items: StoreItem[];
  purchases: Purchase[];
};

export function totals(bank: Bank) {
  const earned = bank.credits.reduce((sum, row) => sum + row.points, 0);
  const spent = bank.purchases.reduce((sum, row) => sum + row.price, 0);
  return { earned, spent, balance: earned - spent };
}

export function weekSeries(bank: Bank, lastWeek: string, length: number) {
  const amounts = new Map<string, number>();
  for (const row of bank.credits) amounts.set(row.week, (amounts.get(row.week) ?? 0) + row.points);
  return Array.from({ length }, (_, i) => {
    const week = shiftWeekStart(lastWeek, i + 1 - length);
    return { week, value: amounts.get(week) ?? 0, before: !bank.firstWeek || week < bank.firstWeek };
  });
}

export function revealPoints(items: Sticker[], credits: Credit[]) {
  const keys = new Set(items.map(winKey));
  return credits.reduce((sum, row) => sum + (keys.has(row.key) ? row.points : 0), 0);
}

export const fmt = (amount: number) => amount.toLocaleString("en-US");

export function plaquePoints(item: Sticker) {
  if (item.progress === "Previous role") return;
  const levels = pointLevels(item.def);
  if (!levels.length) return;
  const amount = fmt(levels.at(-1)!.points);
  if (item.def.kind === "streak") return amount + " pts / week";
  if (levels.length > 1) return fmt(levels[0].points) + " / " + amount + " pts";
  return amount + " pts";
}

export type StoreAction =
  | { action: "buy"; item: string; price: number; request: string }
  | { action: "draft"; name: string; description: string; price: number }
  | { action: "list"; item: string; listed: boolean };

const uuid = (s: unknown): s is string => typeof s === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export function storeAction(body: unknown): StoreAction | undefined {
  if (!body || typeof body !== "object") return;
  const row = body as Record<string, unknown>;
  if (row.action === "list" && uuid(row.item) && typeof row.listed === "boolean") {
    return { action: "list", item: row.item, listed: row.listed };
  }
  const price = row.price;
  if (typeof price !== "number" || !Number.isInteger(price) || price < 1 || price > 1000000) return;
  if (row.action === "buy" && uuid(row.item) && uuid(row.request)) {
    return { action: "buy", item: row.item, price, request: row.request };
  }
  if (row.action === "draft" && typeof row.name === "string" && row.name.trim() && row.name.trim().length <= 80 &&
      typeof row.description === "string" && row.description.trim().length <= 240) {
    return { action: "draft", name: row.name.trim(), description: row.description.trim(), price };
  }
}
