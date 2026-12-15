import type { StageSuggestion } from "@/lib/types";
import type { ParsedPulseItem } from "./pulse";
import { classifyStageSuggestionTiming } from "@/lib/stage-suggestion-timing";
import { normalizeDiscoveryText } from "@/lib/performance/discovery-text";

// Caller scopes comparisons to a single case. The path identifies the specific
// reply, whereas thread_ts identifies the parent shared by many replies.
export function slackPostKey(url?: string | null) {
  const path = url?.match(/\/archives\/([A-Z0-9]+)\/p(\d+)(?=[/?#>|&\s]|$)/i);
  return path ? path[1].toUpperCase() + "/" + path[2] : null;
}

const central = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Chicago" });
function dayOf(ts: unknown, fallback?: string) {
  const n = Number(ts);
  const ms = n > 0 ? (n < 1e11 ? n * 1000 : n) : Date.parse(fallback || "");
  return Number.isFinite(ms) && ms > 0 && ms < 8640000000000000 ? central.format(ms) : "";
}

function evidence(text: string) {
  return normalizeDiscoveryText(text.replace(/<@[UW][A-Z0-9]+(?:\|[^>]+)?>/gi, " "));
}

type Identity = {
  action: string;
  post: string | null;
  day: string;
  text: string;
  timing: "completed" | "upcoming";
  live: boolean;
};

export function recapIdentity(item: ParsedPulseItem, ts: string): Identity {
  const post = slackPostKey(item.sourceUrl);
  const timing = classifyStageSuggestionTiming({
    excerpt: item.excerpt || item.reason,
    confidence: item.confidence,
    metadata: { pulse_label: item.pulseLabel, reason: item.reason },
  });
  return {
    action: item.pulseSignal === "discovery_responses" ? "discovery" : item.suggestedStage || "",
    post, day: dayOf(ts), timing, text: evidence(item.excerpt || item.reason), live: false,
  };
}

export function pulseIdentity(s: StageSuggestion): Identity {
  const m = s.metadata;
  const live = Boolean(m?.pulse_event);
  const ts = String(m?.pulse_message_ts ?? "");
  const post = slackPostKey(s.sourceUrl || String(m?.source_url ?? "")) ||
    (live && s.slackChannelId && /^\d{10}\.\d{6}$/.test(ts) ? s.slackChannelId + "/" + ts.replace(".", "") : null);
  return {
    action: m?.performance_deliverable === "discovery_responses" ? "discovery" : s.suggestedStage,
    post, live, timing: classifyStageSuggestionTiming(s),
    day: String(m?.signal_day || dayOf(ts, s.detectedAt)), text: evidence(s.excerpt),
  };
}

export function samePulseWork(a: Identity, b: Identity) {
  if (a.action !== b.action || !a.action) return false;
  if (a.post && b.post) {
    if (a.post !== b.post) return false;
    // A single live message can document multiple distinct discovery tasks.
    return !(a.live && b.live && a.action === "discovery" && a.text !== b.text);
  }
  if (a.timing !== b.timing || !a.day || a.day !== b.day || !a.text || !b.text) return false;
  const [short, long] = a.text.length <= b.text.length ? [a.text, b.text] : [b.text, a.text];
  return short === long || (short.length >= 12 && (" " + long + " ").includes(" " + short + " ")) ||
    (short.length >= 85 && long.startsWith(short));
}

export function pulseSuggestions(signals: StageSuggestion[]) {
  const candidates = signals.filter(s => s.source === "pulse" || s.metadata?.pulse_event);
  if (candidates.length < 2) return signals;
  // Prefer already handled rows, then live rows. Never merge non-Pulse work.
  const rank = (s: StageSuggestion) => (s.confirmedAt ? 8 : s.dismissedAt ? 4 : 0) +
    (s.metadata?.pulse_event ? 2 : 0) + (s.confirmationPostedAt ? 1 : 0);
  const sorted = candidates.sort((a, b) => rank(b) - rank(a) || a.id.localeCompare(b.id));
  const kept: Identity[] = [];
  const hidden = new Set<string>();
  for (const s of sorted) {
    const key = pulseIdentity(s);
    if (kept.some(other => samePulseWork(key, other))) hidden.add(s.id);
    else kept.push(key);
  }
  return signals.filter(s => !hidden.has(s.id));
}
