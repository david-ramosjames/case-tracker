import { getSlackBotToken, isSlackEnabled } from "@/lib/slack/config";
import { errorMessage } from "@/lib/utils";

type SlackPostMessageResponse = {
  ok: boolean;
  channel?: string;
  ts?: string;
  error?: string;
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Slack allows about one chat.postMessage per second. Bursts can be accepted
 * by the API and then hidden ("high volume of activity"), so wait out the gap
 * instead of relying on that burst. One queue per server instance — the daily
 * job posts hundreds of messages from a single invocation.
 */
const SLACK_POST_MIN_INTERVAL_MS = 1100;
let slackPostQueue: Promise<void> = Promise.resolve();
let nextSlackPostAt = 0;

function reserveSlackPostSlot() {
  const turn = slackPostQueue.then(async () => {
    const waitMs = nextSlackPostAt - Date.now();
    if (waitMs > 0) await sleep(waitMs);
    nextSlackPostAt = Date.now() + SLACK_POST_MIN_INTERVAL_MS;
  });
  slackPostQueue = turn.then(
    () => undefined,
    () => undefined,
  );
  return turn;
}

/** Form-encoded so read methods (users.info, users.list, conversations.info/history) see their args; they ignore JSON bodies. */
function toSlackForm(body: Record<string, unknown>) {
  const form = new URLSearchParams();
  for (const [key, value] of Object.entries(body)) {
    if (value === undefined || value === null) continue;
    form.set(key, typeof value === "object" ? JSON.stringify(value) : String(value));
  }
  return form;
}

async function slackApi<T>(
  method: string,
  body: Record<string, unknown>,
  attempt = 0,
  maxRetries = 4,
): Promise<T> {
  const response = await fetch(`https://slack.com/api/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getSlackBotToken()}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: toSlackForm(body),
  });

  const payload = (await response.json()) as T & { ok?: boolean; error?: string };
  if (payload.error === "ratelimited" && attempt < maxRetries) {
    const retryAfter = Number(response.headers.get("retry-after") ?? 0);
    const waitMs = retryAfter > 0 ? retryAfter * 1000 : 1500 * (attempt + 1);
    await sleep(waitMs);
    return slackApi<T>(method, body, attempt + 1, maxRetries);
  }

  if (!response.ok || payload.ok === false) {
    const detail = payload.error ?? "unknown";
    throw new Error(`${detail} (Slack ${method})`);
  }
  return payload;
}

function resolveSlackChannelParam(channelId: string) {
  const trimmed = channelId.trim();
  const normalized = normalizeSlackChannelId(trimmed);
  if (!normalized) {
    throw new Error(`invalid_channel_id (Slack channel "${trimmed}")`);
  }
  return normalized;
}

function isNotInChannelError(error: unknown) {
  return errorMessage(error).includes("not_in_channel");
}

function normalizeSlackUserId(value: string | null | undefined) {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return null;
  return /^U[A-Z0-9]+$/i.test(trimmed) ? trimmed.toUpperCase() : null;
}

function isBenignSlackInviteError(message: string) {
  return (
    message.includes("already_in_channel") ||
    message.includes("cant_invite_self") ||
    message.includes("cant_invite") ||
    message.includes("user_not_found") ||
    message.includes("deleted_user") ||
    message.includes("restricted_action") ||
    message.includes("not_in_channel")
  );
}

/**
 * Add workspace members to a case channel. Skips users already in the channel.
 * Requires channels:manage (public) and groups:write (private).
 */
export async function inviteSlackUsersToChannel(channelId: string, userIds: string[]) {
  if (!isSlackEnabled()) {
    return { invited: [] as string[], skipped: true as const, reason: "slack_disabled" as const };
  }

  const users = [
    ...new Set(userIds.map((userId) => normalizeSlackUserId(userId)).filter((userId): userId is string => Boolean(userId))),
  ];
  if (users.length === 0) {
    return { invited: [] as string[], skipped: true as const, reason: "no_slack_user_ids" as const };
  }

  const channel = resolveSlackChannelParam(channelId);
  await ensureSlackChannelMembership(channel);

  const invited: string[] = [];
  const failed: string[] = [];

  for (const userId of users) {
    try {
      await slackApi<{ ok: boolean }>("conversations.invite", { channel, users: userId });
      invited.push(userId);
    } catch (error) {
      const message = errorMessage(error);
      if (isBenignSlackInviteError(message)) continue;
      if (message.includes("missing_scope")) {
        console.warn("Slack channel invite skipped: add channels:manage and groups:write", { channelId });
        return { invited, skipped: true as const, reason: "missing_scope" as const, failed: users };
      }
      console.warn("Slack channel invite failed", { channelId, userId, error: message });
      failed.push(userId);
    }
  }

  return { invited, failed, skipped: false as const };
}

/** Join public channels before posting. Private channels must invite the bot manually. */
async function ensureSlackChannelMembership(channelId: string) {
  try {
    await slackApi<{ ok: boolean }>("conversations.join", { channel: channelId });
  } catch (error) {
    const message = errorMessage(error);
    if (message.includes("already_in_channel")) return;
    // Private channels cannot be joined via API — invite @Case Tracker in Slack.
    if (
      message.includes("method_not_supported_for_channel_type") ||
      message.includes("channel_not_found") ||
      message.includes("missing_scope")
    ) {
      return;
    }
    throw error;
  }
}

type SlackUserListMember = {
  id?: string;
  deleted?: boolean;
  is_bot?: boolean;
  profile?: {
    display_name?: string;
    real_name?: string;
    first_name?: string;
    email?: string;
  };
  name?: string;
};

export async function lookupSlackUserIdByEmail(email: string) {
  if (!isSlackEnabled()) return null;

  try {
    const payload = await slackApi<{ ok: boolean; user?: { id?: string } }>("users.lookupByEmail", {
      email: email.trim(),
    });
    return payload.user?.id ?? null;
  } catch (error) {
    console.warn("Slack users.lookupByEmail failed", { email, error: errorMessage(error) });
    return null;
  }
}

/** Workspace email for a Slack user (requires users:read.email). */
export async function lookupSlackUserEmail(userId: string) {
  if (!isSlackEnabled()) return null;

  try {
    const payload = await slackApi<{ ok: boolean; user?: { profile?: { email?: string } } }>("users.info", {
      user: userId.trim(),
    });
    return payload.user?.profile?.email?.trim() || null;
  } catch (error) {
    console.warn("Slack users.info failed", { userId, error: errorMessage(error) });
    return null;
  }
}

export async function listSlackWorkspaceUsers() {
  if (!isSlackEnabled()) return [];

  const users: Array<{
    id: string;
    displayName: string;
    realName: string;
    firstName: string;
  }> = [];
  let cursor: string | undefined;

  do {
    const payload = await slackApi<{
      ok: boolean;
      members?: SlackUserListMember[];
      response_metadata?: { next_cursor?: string };
    }>("users.list", {
      limit: 200,
      cursor,
    });

    for (const member of payload.members ?? []) {
      if (!member.id || member.deleted || member.is_bot) continue;
      users.push({
        id: member.id,
        displayName: member.profile?.display_name?.trim() || member.name?.trim() || "",
        realName: member.profile?.real_name?.trim() || "",
        firstName: member.profile?.first_name?.trim() || "",
      });
    }

    cursor = payload.response_metadata?.next_cursor || undefined;
  } while (cursor);

  return users;
}

export type FetchChannelTopicResult =
  | { ok: true; topic: string }
  | { ok: false; error: string };

async function readChannelTopicValue(channelId: string): Promise<string> {
  const payload = await slackApi<{
    ok: boolean;
    channel?: { topic?: { value?: string } | string };
  }>("conversations.info", {
    channel: resolveSlackChannelParam(channelId),
  });

  const topic = payload.channel?.topic;
  if (typeof topic === "string") return topic.trim();
  return topic?.value?.trim() ?? "";
}

/**
 * Fetch a channel topic. Empty topics return `{ ok: true, topic: "" }`.
 * On `not_in_channel`, attempts `conversations.join` (public channels) then retries.
 */
export async function fetchChannelTopicResult(channelId: string): Promise<FetchChannelTopicResult> {
  if (!isSlackEnabled()) return { ok: false, error: "slack_disabled" };

  try {
    const topic = await readChannelTopicValue(channelId);
    return { ok: true, topic };
  } catch (error) {
    if (!isNotInChannelError(error)) {
      const message = errorMessage(error);
      console.warn("Slack channel topic fetch failed", { channelId, error: message });
      return { ok: false, error: message };
    }

    try {
      await ensureSlackChannelMembership(resolveSlackChannelParam(channelId));
      const topic = await readChannelTopicValue(channelId);
      return { ok: true, topic };
    } catch (retryError) {
      const message = errorMessage(retryError);
      console.warn("Slack channel topic fetch failed after join", { channelId, error: message });
      return { ok: false, error: message };
    }
  }
}

/** Topic text, or `null` when Slack could not be read. Empty channel topics are `""`. */
export async function fetchChannelTopic(channelId: string) {
  const result = await fetchChannelTopicResult(channelId);
  if (!result.ok) return null;
  return result.topic;
}

export async function setChannelTopic(channelId: string, topic: string) {
  if (!isSlackEnabled()) return false;

  const channel = resolveSlackChannelParam(channelId);
  const trimmed = topic.trim();
  if (!trimmed) return false;

  async function attemptSet() {
    await slackApi<{ ok: boolean }>("conversations.setTopic", {
      channel,
      topic: trimmed,
    });
    return true;
  }

  try {
    return await attemptSet();
  } catch (error) {
    if (!isNotInChannelError(error)) {
      const message = errorMessage(error);
      if (message.includes("missing_scope")) {
        console.warn("Slack topic update skipped: add channels:manage (and groups:write for private channels)", {
          channelId,
        });
        return false;
      }
      console.warn("Slack channel topic update failed", { channelId, error: message });
      return false;
    }

    await ensureSlackChannelMembership(channel);

    try {
      return await attemptSet();
    } catch (retryError) {
      const message = errorMessage(retryError);
      if (isNotInChannelError(retryError) || message.includes("missing_scope")) {
        console.warn("Slack topic update skipped", { channelId, error: message });
        return false;
      }
      console.warn("Slack channel topic update failed", { channelId, error: message });
      return false;
    }
  }
}

/** Rename a Slack channel (requires channels:manage / groups:write). */
export async function renameSlackChannel(channelId: string, name: string) {
  if (!isSlackEnabled()) return false;

  const channel = resolveSlackChannelParam(channelId);
  const trimmed = name.trim().replace(/^#/, "").toLowerCase();
  if (!trimmed) return false;

  try {
    await slackApi<{ ok: boolean }>("conversations.rename", {
      channel,
      name: trimmed,
    });
    channelNameCache = null;
    channelIdToNameCache = null;
    channelCacheExpiresAt = 0;
    return true;
  } catch (error) {
    const message = errorMessage(error);
    if (message.includes("name_taken") || message.includes("same_name")) {
      return true;
    }
    console.warn("Slack channel rename failed", { channelId, name: trimmed, error: message });
    return false;
  }
}

export async function getSlackBotUserId() {
  if (!isSlackEnabled()) return null;
  try {
    const payload = await slackApi<{ ok: boolean; user_id?: string }>("auth.test", {});
    return payload.user_id ?? null;
  } catch (error) {
    console.warn("Slack auth.test failed", { error: errorMessage(error) });
    return null;
  }
}

export async function postSlackMessage(input: {
  channel: string;
  text: string;
  threadTs?: string;
  blocks?: Array<Record<string, unknown>>;
}) {
  if (!isSlackEnabled()) return null;

  const channel = resolveSlackChannelParam(input.channel);

  async function attemptPost() {
    await reserveSlackPostSlot();
    const payload = await slackApi<SlackPostMessageResponse>("chat.postMessage", {
      channel,
      text: input.text,
      thread_ts: input.threadTs,
      blocks: input.blocks,
      unfurl_links: false,
    });
    return { channel: payload.channel ?? input.channel, ts: payload.ts ?? null };
  }

  try {
    return await attemptPost();
  } catch (error) {
    if (!isNotInChannelError(error)) throw error;

    await ensureSlackChannelMembership(channel);

    try {
      return await attemptPost();
    } catch (retryError) {
      if (isNotInChannelError(retryError)) {
        console.warn("Slack post skipped: bot is not in channel", { channel });
        return null;
      }
      throw retryError;
    }
  }
}

/** Replace an existing Slack message. Used when a queued SMS preview is reminted. */
export async function updateSlackMessage(input: {
  channel: string;
  ts: string;
  text: string;
}) {
  if (!isSlackEnabled()) return null;

  const channel = resolveSlackChannelParam(input.channel);
  await reserveSlackPostSlot();
  const payload = await slackApi<SlackPostMessageResponse>("chat.update", {
    channel,
    ts: input.ts,
    text: input.text,
    unfurl_links: false,
  });
  return { channel: payload.channel ?? input.channel, ts: payload.ts ?? input.ts };
}

let channelNameCache: Map<string, string> | null = null;
let channelIdToNameCache: Map<string, string> | null = null;
let channelCacheExpiresAt = 0;

/** Load all workspace channels once (cached 30 min). Used only if resolving by name. */
export async function loadChannelNameMap(forceRefresh = false) {
  if (!forceRefresh && channelNameCache && channelIdToNameCache && Date.now() < channelCacheExpiresAt) {
    return channelNameCache;
  }

  const map = new Map<string, string>();
  const idToName = new Map<string, string>();
  let cursor: string | undefined;
  let page = 0;

  do {
    const payload = await slackApi<{
      ok: boolean;
      channels?: Array<{ id: string; name: string }>;
      response_metadata?: { next_cursor?: string };
    }>("conversations.list", {
      types: "public_channel,private_channel",
      limit: 200,
      cursor,
    });

    for (const channel of payload.channels ?? []) {
      map.set(channel.name.toLowerCase(), channel.id);
      map.set(`#${channel.name}`.toLowerCase(), channel.id);
      map.set(channel.id, channel.id);
      idToName.set(channel.id, channel.name);
    }

    cursor = payload.response_metadata?.next_cursor || undefined;
    page += 1;
  } while (cursor);

  channelNameCache = map;
  channelIdToNameCache = idToName;
  channelCacheExpiresAt = Date.now() + 30 * 60 * 1000;
  return map;
}

export async function loadChannelIdToNameMap(forceRefresh = false) {
  await loadChannelNameMap(forceRefresh);
  return channelIdToNameCache ?? new Map<string, string>();
}

export function normalizeSlackChannelId(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return /^[CDG][A-Z0-9]+$/i.test(trimmed) ? trimmed : null;
}

export function lookupChannelId(channelNameOrId: string, map: Map<string, string>) {
  const trimmed = channelNameOrId.trim();
  if (!trimmed) return null;
  const asId = normalizeSlackChannelId(trimmed);
  if (asId) return asId;

  const normalized = trimmed.replace(/^#/, "").toLowerCase();
  return map.get(normalized) ?? map.get(`#${normalized}`) ?? null;
}

export async function resolveSlackChannelId(channelNameOrId: string) {
  const map = await loadChannelNameMap();
  return lookupChannelId(channelNameOrId, map);
}

export type SlackHistoryMessage = {
  ts: string;
  text?: string;
  user?: string;
  bot_id?: string;
  subtype?: string;
  blocks?: Array<Record<string, unknown>>;
  attachments?: Array<{
    text?: string;
    fallback?: string;
    blocks?: Array<Record<string, unknown>>;
  }>;
};

/** chat.delete is cheaper than postMessage; bulk cleanup can pace faster than 1.1s. */
const SLACK_BULK_DELETE_MIN_INTERVAL_MS = 250;
let slackBulkDeleteQueue: Promise<void> = Promise.resolve();
let nextSlackBulkDeleteAt = 0;

function reserveSlackBulkDeleteSlot() {
  const turn = slackBulkDeleteQueue.then(async () => {
    const waitMs = nextSlackBulkDeleteAt - Date.now();
    if (waitMs > 0) await sleep(waitMs);
    nextSlackBulkDeleteAt = Date.now() + SLACK_BULK_DELETE_MIN_INTERVAL_MS;
  });
  slackBulkDeleteQueue = turn.then(
    () => undefined,
    () => undefined,
  );
  return turn;
}

export async function deleteSlackMessage(input: {
  channel: string;
  ts: string;
  /** Faster pacing for stale-reminder sweeps (still rate-limit aware). */
  pace?: "default" | "bulk";
}) {
  if (!isSlackEnabled()) return false;

  const channel = resolveSlackChannelParam(input.channel);
  const ts = input.ts.trim();
  if (!ts) return false;

  async function attemptDelete() {
    if (input.pace === "bulk") await reserveSlackBulkDeleteSlot();
    else await reserveSlackPostSlot();
    await slackApi<{ ok: boolean }>("chat.delete", { channel, ts });
    return true;
  }

  try {
    return await attemptDelete();
  } catch (error) {
    const message = errorMessage(error);
    // Already gone — treat as success for cleanup idempotency.
    if (message.includes("message_not_found")) {
      return true;
    }
    if (!isNotInChannelError(error)) {
      console.warn("Slack chat.delete failed", { channel, ts, error: message });
      return false;
    }

    await ensureSlackChannelMembership(channel);
    try {
      return await attemptDelete();
    } catch (retryError) {
      console.warn("Slack chat.delete failed after join", {
        channel,
        ts,
        error: errorMessage(retryError),
      });
      return false;
    }
  }
}

function collectRichTextElements(
  element: Record<string, unknown>,
  channelIdToName?: Map<string, string>,
): string[] {
  if (element.type === "text" && typeof element.text === "string") return [element.text];
  if (element.type === "link" && typeof element.url === "string") {
    if (/^https:\/\/[\w-]+\.slack\.com\/archives\/[A-Z0-9]+\/p\d+/i.test(element.url)) return [element.url];
    const label = typeof element.text === "string" ? element.text : element.url;
    return [label];
  }
  if (element.type === "emoji" && typeof element.name === "string") return [`:${element.name}:`];
  if (element.type === "channel" && typeof element.channel_id === "string") {
    const name = channelIdToName?.get(element.channel_id);
    return [name ? `#${name}` : `<#${element.channel_id}>`];
  }
  if (!Array.isArray(element.elements)) return [];
  return element.elements.flatMap((child) =>
    collectRichTextElements(child as Record<string, unknown>, channelIdToName),
  );
}

function richTextSectionToLine(section: Record<string, unknown>, channelIdToName?: Map<string, string>) {
  return collectRichTextElements(section, channelIdToName).join("");
}

function collectBlockText(block: Record<string, unknown>, channelIdToName?: Map<string, string>): string[] {
  const parts: string[] = [];
  const type = block.type;

  if ((type === "section" || type === "header") && block.text && typeof block.text === "object") {
    const text = (block.text as { text?: string }).text;
    if (text) parts.push(text);
    return parts;
  }

  if (type === "rich_text_list" && Array.isArray(block.elements)) {
    for (const element of block.elements) {
      if (!element || typeof element !== "object") continue;
      const line = richTextSectionToLine(element as Record<string, unknown>, channelIdToName);
      if (line) parts.push(`• ${line}`);
    }
    return parts;
  }

  if (
    (type === "rich_text_section" ||
      type === "rich_text_quote" ||
      type === "rich_text_preformatted") &&
    Array.isArray(block.elements)
  ) {
    const line = richTextSectionToLine(block, channelIdToName);
    if (line) parts.push(line);
    return parts;
  }

  if (type === "rich_text" && Array.isArray(block.elements)) {
    for (const element of block.elements) {
      if (element && typeof element === "object") {
        parts.push(...collectBlockText(element as Record<string, unknown>, channelIdToName));
      }
    }
    return parts;
  }

  if (Array.isArray(block.elements)) {
    for (const element of block.elements) {
      if (element && typeof element === "object") {
        parts.push(...collectBlockText(element as Record<string, unknown>, channelIdToName));
      }
    }
  }

  return parts;
}

function collectMessageBodyParts(message: SlackHistoryMessage, channelIdToName?: Map<string, string>) {
  const parts: string[] = [];

  for (const block of message.blocks ?? []) {
    parts.push(...collectBlockText(block, channelIdToName));
  }
  for (const attachment of message.attachments ?? []) {
    if (attachment.text) parts.push(attachment.text);
    if (attachment.fallback) parts.push(attachment.fallback);
    for (const block of attachment.blocks ?? []) {
      parts.push(...collectBlockText(block, channelIdToName));
    }
  }

  return parts;
}

/** Merge plain-text preview and Block Kit body — Pulse puts bullets only in blocks. */
export function extractSlackMessageText(
  message: SlackHistoryMessage,
  channelIdToName?: Map<string, string>,
) {
  const blockParts = collectMessageBodyParts(message, channelIdToName);
  const blockText = blockParts.join("\n").trim();
  const plainText = message.text?.trim() ?? "";

  if (blockText && plainText) {
    if (blockText.includes(plainText)) return blockText;
    return `${plainText}\n${blockText}`;
  }

  return blockText || plainText;
}

export function extractSlackMessageTextForParsing(
  message: SlackHistoryMessage,
  channelIdToName: Map<string, string> = new Map(),
) {
  let text = extractSlackMessageText(message, channelIdToName);
  text = text.replace(/<#([CGD][A-Z0-9]+)>/gi, (_, id: string) => {
    const name = channelIdToName.get(id);
    return name ? `#${name}` : `#${id}`;
  });
  text = text.replace(/#([CGD][A-Z0-9]+)\b/g, (match, id: string) => {
    const name = channelIdToName.get(id);
    return name ? `#${name}` : match;
  });
  return text;
}

/**
 * Public channels can be joined on demand. Private channels cannot — the retry
 * then fails with not_in_channel and the caller skips that channel.
 */
async function withChannelMembership<T>(channelId: string, read: (channel: string) => Promise<T>): Promise<T> {
  const channel = resolveSlackChannelParam(channelId);
  try {
    return await read(channel);
  } catch (error) {
    if (!isNotInChannelError(error)) throw error;
    await ensureSlackChannelMembership(channel);
    return await read(channel);
  }
}

export async function fetchChannelHistory(
  channelId: string,
  options?: { oldest?: string; limit?: number },
): Promise<SlackHistoryMessage[]> {
  if (!isSlackEnabled()) return [];

  return withChannelMembership(channelId, async (channel) => {
    const payload = await slackApi<{
      ok: boolean;
      messages?: SlackHistoryMessage[];
    }>("conversations.history", {
      channel,
      limit: options?.limit ?? 20,
      oldest: options?.oldest,
      inclusive: false,
    });

    return [...(payload.messages ?? [])].sort((a, b) => Number(a.ts) - Number(b.ts));
  });
}

/** Paginated channel history for pulse lookback (newest pages first, returned oldest→newest). */
export async function fetchChannelHistorySince(
  channelId: string,
  options?: {
    oldest?: string;
    latest?: string;
    maxMessages?: number;
    maxRetries?: number;
    /** When false, skip conversations.join on not_in_channel (faster bulk sweeps). */
    joinIfNeeded?: boolean;
  },
): Promise<SlackHistoryMessage[]> {
  if (!isSlackEnabled()) return [];

  const maxMessages = options?.maxMessages ?? 200;
  const maxRetries = options?.maxRetries ?? 4;
  const joinIfNeeded = options?.joinIfNeeded !== false;

  async function readHistory(channel: string) {
    const collected: SlackHistoryMessage[] = [];
    let cursor: string | undefined;

    while (collected.length < maxMessages) {
      const limit = Math.min(100, maxMessages - collected.length);
      const payload = await slackApi<{
        ok: boolean;
        messages?: SlackHistoryMessage[];
        response_metadata?: { next_cursor?: string };
      }>(
        "conversations.history",
        {
          channel,
          limit,
          oldest: options?.oldest,
          latest: options?.latest,
          inclusive: false,
          cursor,
        },
        0,
        maxRetries,
      );

      const batch = payload.messages ?? [];
      if (batch.length === 0) break;
      collected.push(...batch);

      cursor = payload.response_metadata?.next_cursor || undefined;
      if (!cursor) break;
    }

    const deduped = new Map<string, SlackHistoryMessage>();
    for (const message of collected) {
      if (message.ts) deduped.set(message.ts, message);
    }

    return [...deduped.values()].sort((a, b) => Number(a.ts) - Number(b.ts));
  }

  if (!joinIfNeeded) {
    const channel = resolveSlackChannelParam(channelId);
    return readHistory(channel);
  }

  return withChannelMembership(channelId, readHistory);
}
