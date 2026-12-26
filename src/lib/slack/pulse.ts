import { isExcludedDiscoverySignal } from "@/lib/performance/discovery-rules";
import { cleanCaseNumber } from "@/lib/csv/parse";
import { detectPulseSignal, parsePulseStageLabel, type PulseSignal } from "@/lib/stage-triggers";
import { type CaseStage, type ConfidenceLevel } from "@/lib/types";

export type ParsedPulseItem = {
  channelRef: string;
  /** Raw pulse label before mapping (e.g. Disbursed, Settled). */
  pulseLabel: string;
  pulseSignal: PulseSignal | null;
  /** Null when the pulse line is a non-stage deliverable (e.g. discovery responses). */
  suggestedStage: CaseStage | null;
  confidence: ConfidenceLevel;
  reason: string;
  excerpt: string;
  /** Slack permalink to the message Pulse based this suggestion on. */
  sourceUrl: string | null;
};

const SLACK_PERMALINK = /https?:\/\/[\w-]+\.slack\.com\/archives\/[^\s|>)]+/i;

export function extractSlackPermalink(text: string) {
  const match = text.match(SLACK_PERMALINK);
  return match ? match[0].replace(/&amp;/g, "&") : null;
}

/** Pulse app title line — allow en/em dash and optional date suffix. */
const PULSE_HEADER = /pulse\s*[\u2013\u2014–—\-]\s*potential\s+case\s+status\s+changes/i;

const PULSE_ARROW = /(?:→|->|➜|➔|—>)/;

const DEFAULT_IGNORED_PULSE_CHANNELS = new Set(["lead-calls", "daily-pulse"]);

export function normalizePulseChannelRef(channelRef: string) {
  return channelRef.trim().toLowerCase().replace(/^#/, "").replace(/^<|>$/g, "");
}

/** Case number suffix from pulse channel refs like `nicolasmacdonald-1208`. */
export function caseNumberFromPulseChannelRef(channelRef: string) {
  const normalized = normalizePulseChannelRef(channelRef);
  if (!normalized) return null;
  const hyphenSuffix = normalized.match(/-(\d+)$/);
  if (hyphenSuffix) return cleanCaseNumber(hyphenSuffix[1]);
  if (/^\d+$/.test(normalized)) return cleanCaseNumber(normalized);
  return null;
}

function getIgnoredPulseChannelRefs() {
  const ignored = new Set(DEFAULT_IGNORED_PULSE_CHANNELS);
  const extra = process.env.SLACK_PULSE_IGNORED_CHANNELS?.split(",") ?? [];
  for (const ref of extra) {
    const normalized = normalizePulseChannelRef(ref);
    if (normalized) ignored.add(normalized);
  }
  return ignored;
}

/** Non-case Slack channels (firm-wide) — skip these in pulse stage fan-out. */
export function isIgnoredPulseChannelRef(channelRef: string) {
  return getIgnoredPulseChannelRefs().has(normalizePulseChannelRef(channelRef));
}

export function isPulseStatusRecapMessage(text: string) {
  if (/daily\s+flags/i.test(text)) return false;
  return PULSE_HEADER.test(text) || /potential\s+case\s+status\s+changes/i.test(text);
}

/** Expand Slack mrkdwn channel links to #channel-name for parsing. */
export function normalizeSlackMessageMarkup(text: string) {
  return text
    .replace(/<#[^|>]+\|([^>]+)>/gi, "#$1")
    .replace(/<#([CGD][A-Z0-9]+)>/gi, (_, id: string) => `#${id}`)
    .replace(/<!subteam\^[^|>]+\|([^>]+)>/gi, "#$1");
}

function stripPulseLinePrefix(line: string) {
  return line.trim().replace(/^[\s•·▪\-\*]+/, "").trim();
}

function parseConfidenceLevel(raw: string): ConfidenceLevel {
  const level = raw.toLowerCase();
  if (level === "high") return "High";
  if (level === "low") return "Low";
  return "Medium";
}

function parseConfidenceAndReason(text: string) {
  let remainder = text.trim();
  let confidence: ConfidenceLevel | undefined;
  let reason = "";

  const confidenceMatch = remainder.match(/\((\w+)\s+confidence\)/i);
  if (confidenceMatch) {
    confidence = parseConfidenceLevel(confidenceMatch[1]);
    remainder = remainder.replace(confidenceMatch[0], "").trim();
  }

  const starredReasonMatch = remainder.match(/\(\*([^*]+)\*\)/);
  if (starredReasonMatch) {
    reason = starredReasonMatch[1].trim();
    remainder = remainder.replace(starredReasonMatch[0], "").trim();
  }

  const plainReasonMatch = remainder.match(/\(([^)]+)\)\s*$/);
  if (plainReasonMatch && !plainReasonMatch[1].toLowerCase().includes("confidence")) {
    reason = reason || plainReasonMatch[1].trim();
    remainder = remainder.replace(plainReasonMatch[0], "").trim();
  }

  return { remainder, confidence, reason };
}

function parseExcerptFromLine(line: string) {
  const trimmed = stripPulseLinePrefix(line);
  // Prefer paired double / curly quotes so apostrophes in "P's Resp…" don't truncate.
  const double = trimmed.match(/^[\u201c"](.+)[\u201d"]\s*[\u2013\u2014–—\-]?\s*$/);
  if (double) return double[1].trim();
  const single = trimmed.match(/^'([^']+)'\s*[\u2013\u2014–—\-]?\s*$/);
  if (single) return single[1].trim();
  if (/^[\u201c"']/.test(trimmed)) {
    return trimmed.replace(/^[\u201c"']|[\u201d"'].*$/g, "").trim();
  }
  return null;
}

function parsePulseItemLine(line: string, nextLine?: string) {
  const normalized = stripPulseLinePrefix(line);
  const arrowPattern = new RegExp(`^#?([\\w<>.|@-]+)\\s*${PULSE_ARROW.source}\\s*(.*)$`, "i");
  const headerMatch = normalized.match(arrowPattern);
  if (!headerMatch) return null;

  const channelRef = headerMatch[1].replace(/^#/, "").replace(/^<|>$/g, "").trim();
  if (isIgnoredPulseChannelRef(channelRef)) return null;

  const inline = parseConfidenceAndReason(headerMatch[2]);
  let consumedNextLine = false;

  if (!inline.remainder.trim() && nextLine) {
    const continuation = parseConfidenceAndReason(stripPulseLinePrefix(nextLine));
    if (continuation.remainder.trim()) {
      inline.remainder = continuation.remainder;
      inline.confidence = inline.confidence ?? continuation.confidence;
      inline.reason = inline.reason || continuation.reason;
      consumedNextLine = true;
    }
  }

  return { channelRef, inline, consumedNextLine };
}

function extractPulseItemsFromLines(lines: string[]) {
  const items: ParsedPulseItem[] = [];
  let index = 0;

  while (index < lines.length) {
    const parsedLine = parsePulseItemLine(lines[index], lines[index + 1]);
    if (!parsedLine) {
      index += 1;
      continue;
    }

    const { channelRef, inline, consumedNextLine } = parsedLine;
    const pulseLabel = inline.remainder.trim();
    let pulseSignal = detectPulseSignal(pulseLabel);
    let suggestedStage =
      pulseSignal === "discovery_responses" ? null : parsePulseStageLabel(pulseLabel);

    let confidence: ConfidenceLevel = inline.confidence ?? "Medium";
    let reason = inline.reason;
    let excerpt = "";
    let lineOffset = consumedNextLine ? 1 : 0;

    if (!inline.confidence && !consumedNextLine) {
      const nextLine = stripPulseLinePrefix(lines[index + 1] ?? "");
      const confidenceMatch = nextLine.match(/\((\w+)\s+confidence\)/i);
      if (confidenceMatch) {
        confidence = parseConfidenceLevel(confidenceMatch[1]);
        const reasonMatch = nextLine.match(/\(\*([^*]+)\*\)/) ?? nextLine.match(/\(([^)]+)\)/);
        if (reasonMatch) reason = reasonMatch[1].trim();
        lineOffset += 1;
      }
    }

    const excerptLine = stripPulseLinePrefix(lines[index + lineOffset + 1] ?? "");
    const parsedExcerpt = parseExcerptFromLine(excerptLine);
    if (parsedExcerpt) {
      excerpt = parsedExcerpt;
      lineOffset += 1;
    }

    if (!excerpt && reason) excerpt = reason;

    // Discovery may only be clear from the reason/excerpt (or a "Discovery responses" header).
    // Don't steal a clear Demand/Litigation stage line unless the label itself is discovery-ish.
    if (pulseSignal !== "discovery_responses") {
      const fromBody = detectPulseSignal([pulseLabel, reason, excerpt].filter(Boolean).join(" · "));
      if (fromBody === "discovery_responses") {
        const labelIsDiscovery =
          detectPulseSignal(pulseLabel) === "discovery_responses" ||
          /\b(discovery|responses?|rogs?|rfps?|disclosures?|ch\.?\s*18|\bids\b)\b/i.test(pulseLabel);
        if (!suggestedStage || labelIsDiscovery) {
          pulseSignal = fromBody;
          suggestedStage = null;
        }
      }
    }

    if (!suggestedStage && pulseSignal !== "discovery_responses") {
      index += lineOffset + 1;
      continue;
    }

    let sourceUrl: string | null = null;
    const linkLine = lines[index + lineOffset + 1] ?? "";
    if (!PULSE_ARROW.test(linkLine)) {
      sourceUrl = extractSlackPermalink(linkLine);
      if (sourceUrl) lineOffset += 1;
    }
    if (!sourceUrl && parsedExcerpt) sourceUrl = extractSlackPermalink(excerptLine);

    items.push({
      channelRef,
      pulseLabel,
      pulseSignal,
      suggestedStage,
      confidence,
      reason,
      excerpt,
      sourceUrl,
    });
    index += lineOffset + 1;
  }

  return items;
}

/** Parse a #daily-pulse recap message into per-channel stage suggestions. */
export function parseDailyPulseMessage(text: string, includeMarkdown = true): ParsedPulseItem[] {
  // Slack may send both the original markup and the rendered blocks.
  const raw = normalizeSlackMessageMarkup(text);
  const normalizedText = includeMarkdown ? raw
    .replace(/^([ \t•-]*)\*#([\w.-]+)\*\s*(→|->)(.*)$/gm, (_, prefix, channel, arrow, tail) =>
      prefix + "#" + channel + " " + arrow + tail.replace(/\*/g, "").replace(/_\((.*?)\)_/g, "($1)"))
    .replace(/^([ \t]*)_(["“].*["”])_(?=\s*(?:—|–|-|$))/gm, "$1$2") : raw;
  const lines = normalizedText.split(/\r?\n/);
  const items = extractPulseItemsFromLines(lines).filter(item => !isExcludedDiscoverySignal({
    excerpt: item.excerpt,
    metadata: { performance_deliverable: item.pulseSignal, pulse_label: item.pulseLabel, reason: item.reason },
  }));
  if (items.length > 0) {
    // Prefer a linked copy over an identical unlinked block.
    const signature = (i: ParsedPulseItem) => JSON.stringify([i.channelRef, i.pulseLabel, i.excerpt]);
    const linked = new Set(items.filter(i => i.sourceUrl).map(signature));
    return items.filter((i, n) => (i.sourceUrl || !linked.has(signature(i))) &&
      items.findIndex(other => signature(other) === signature(i) && other.sourceUrl === i.sourceUrl) === n);
  }
  if (!isPulseStatusRecapMessage(normalizedText)) return [];
  return items;
}

export function channelRefMatchesSlackName(channelRef: string, slackChannelName: string) {
  return normalizePulseChannelRef(channelRef) === normalizePulseChannelRef(slackChannelName);
}
