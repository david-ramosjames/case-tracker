import { caseRequiresOngoingUpdates } from "@/lib/case-status";
import { isReferredCase } from "@/lib/client-contact/referred";
import { isQualifyingContactRuleReady, listClientContactSummaries, listLatestClientSentiments, worstSentimentByCaseNumber } from "@/lib/client-contact/repository";
import { clientContactDates, contactNeedsFollowUp, contactSentimentLabel } from "@/lib/client-contact/types";
import { cleanCaseNumber } from "@/lib/csv/parse";
import { listOpenNeedsResponse } from "@/lib/needs-response/repository";
import { loadSlackChannelMapByCaseNumber } from "@/lib/slack/channels";
import type { CaseRecord } from "@/lib/types";
import type { ClientCare, TrophyPerson } from "./wall";

// Read the dashboard sources once for the entire room. Only aggregate counts leave this function.
export async function clientCare(records: CaseRecord[], people: TrophyPerson[], now: Date) {
  const active = records.filter(caseRequiresOngoingUpdates);
  const numbers = [...new Set(active.map((r) => cleanCaseNumber(r.shared.caseNumber)).filter(Boolean))];
  const [summaries, readings, needs, channels, qualifying] = await Promise.all([
    listClientContactSummaries(numbers).catch(() => null),
    listLatestClientSentiments(numbers).catch(() => null),
    listOpenNeedsResponse().catch(() => null),
    loadSlackChannelMapByCaseNumber().catch(() => null),
    isQualifyingContactRuleReady().catch(() => null),
  ]);
  const sentiments = readings && worstSentimentByCaseNumber(readings.values());
  const result = new Map<string, ClientCare>();
  for (const person of people) {
    const roles = person.roles;
    const scores = roles.includes("attorney") || roles.includes("paralegal");
    if (!scores && !roles.includes("legal_assistant")) continue;
    const assigned = active.filter(({ shared }) =>
      (roles.includes("paralegal") && shared.paralegalId === person.id) ||
      (roles.includes("attorney") && shared.attorneyId === person.id) ||
      (roles.includes("legal_assistant") && shared.legalAssistantId === person.id));
    const cases = new Set(assigned.map((r) => cleanCaseNumber(r.shared.caseNumber)).filter(Boolean));
    const open = [...new Set(assigned.filter((r) =>
      !isReferredCase(r, channels?.get(cleanCaseNumber(r.shared.caseNumber))?.topicStage))
      .map((r) => cleanCaseNumber(r.shared.caseNumber)).filter(Boolean))];
    const dates = (n: string) => clientContactDates(summaries?.get(n) ?? null, { qualifying: !!qualifying }).lastInteraction;
    const ready = open.length && summaries && qualifying != null && channels;
    result.set(person.id, {
      assigned: open.length,
      contact: ready ? open.filter((n) => contactNeedsFollowUp(dates(n), now.getTime())).length : undefined,
      sentiment: scores && ready && sentiments?.size ? open.filter((n) =>
        contactSentimentLabel(dates(n), sentiments.get(n)?.sentiment ?? null, now.getTime()) === "Negative").length : undefined,
      responses: needs?.filter((row) => cases.has(cleanCaseNumber(row.caseNumber))).length,
    });
  }
  return result;
}
