import {
  chicagoDateParts,
  chicagoTodayYmd,
  chicagoWallTimeToUtcDate,
  meetingCutoffHourCt,
  shiftWeekStart,
  weekStartMondayCt,
} from "@/lib/performance/weeks";

// The Trophy Room gets an extra hour after the Monday meeting for corrections.
// The performance board still uses its own rules to decide which week a completion belongs to.
const PUBLISH_DELAY_MINUTES = 5;

export function trophyCloseHourCt(weekStart: string) {
  return meetingCutoffHourCt(weekStart) + 1;
}

function centralHourLabel(hour: number) {
  const hour12 = hour % 12 || 12;
  return `${hour12} ${hour >= 12 ? "PM" : "AM"}`;
}

export function trophyReviewCloseLabel(weekStart: string) {
  return `${centralHourLabel(trophyCloseHourCt(weekStart))} Central`;
}

export function trophyAwardPublishLabel(weekStart: string) {
  const close = trophyCloseHourCt(weekStart);
  const hour12 = close % 12 || 12;
  const suffix = close >= 12 ? "PM" : "AM";
  return `${hour12}:${String(PUBLISH_DELAY_MINUTES).padStart(2, "0")} ${suffix}`;
}

export function isMonday(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + "T12:00:00Z");
  return date.getUTCDay() === 1 && date.toISOString().slice(0, 10) === day;
}

// Keep the actual Monday-start scoring week. Only the decision to publish is deferred.
export function trophyClock(now = new Date()) {
  const current = weekStartMondayCt(now);
  const prior = shiftWeekStart(current, -1);
  const closeHour = trophyCloseHourCt(current);
  const cutoff = chicagoWallTimeToUtcDate(current, closeHour);
  const today = chicagoTodayYmd(now);
  const { hour, minute } = chicagoDateParts(now);
  const reviewing = now < cutoff;
  const meetingWindow = today === current && hour >= 8 &&
    (hour < closeHour || (hour === closeHour && minute <= 2 * PUBLISH_DELAY_MINUTES));
  const publish = now.getTime() >= cutoff.getTime() + PUBLISH_DELAY_MINUTES * 60_000;
  return {
    current, prior, today, cutoff, reviewing, publish,
    captureService: reviewing && hour >= 8,
    seal: today === current && hour === closeHour && minute === 0,
    // Central time even on the Mondays after a DST transition.
    scheduled: minute === 0 || (hour === 20 && minute === 30) || (meetingWindow && minute % 5 === 0),
  };
}
export type TrophyClock = ReturnType<typeof trophyClock>;
