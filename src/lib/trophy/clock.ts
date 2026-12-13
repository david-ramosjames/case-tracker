import { chicagoDateParts, chicagoTodayYmd, mondayNoonCtForWeek, shiftWeekStart, weekStartMondayCt } from "@/lib/performance/weeks";

export function isMonday(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const date = new Date(day + "T12:00:00Z");
  return date.getUTCDay() === 1 && date.toISOString().slice(0, 10) === day;
}

// Keep the actual Monday-start scoring week. Only the decision to publish is deferred.
export function trophyClock(now = new Date()) {
  const current = weekStartMondayCt(now);
  const prior = shiftWeekStart(current, -1);
  const cutoff = mondayNoonCtForWeek(current);
  const today = chicagoTodayYmd(now);
  const { hour, minute } = chicagoDateParts(now);
  const reviewing = now < cutoff;
  const meetingWindow = today === current && hour >= 8 && (hour < 12 || (hour === 12 && minute <= 10));
  const publish = now.getTime() >= cutoff.getTime() + 5 * 60_000;
  return {
    current, prior, today, cutoff, reviewing, publish,
    captureService: reviewing && hour >= 8,
    seal: today === current && hour === 12 && minute === 0,
    // Central time even on the Mondays after a DST transition.
    scheduled: minute === 0 || (hour === 20 && minute === 30) || (meetingWindow && minute % 5 === 0),
  };
}
export type TrophyClock = ReturnType<typeof trophyClock>;
