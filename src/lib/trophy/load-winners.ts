import { HISTORY_START } from "./catalog";
import { trophyDb } from "./repository";
import type { FirmProgress } from "./snapshots";

export async function loadWeeklyWinnersForWeek(weekStart: string) {
  if (weekStart < HISTORY_START) return;
  const { data, error } = await trophyDb().from("trophy_progress").select("payload").eq("owner_key", "firm").maybeSingle();
  if (error) throw error;
  const room: FirmProgress | undefined = data?.payload;
  return room?.winners.find((w) => w.weekStart === weekStart);
}
