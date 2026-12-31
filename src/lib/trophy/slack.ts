import { periodLabel, type Sticker } from "./achievements";
import { CATALOG, ROLE_LABEL } from "./catalog";
import type { TrophyClock } from "./clock";
import { figure, isStreakRestart, revealWin, streakTier, winKey } from "./showcase";
import type { Progress } from "./snapshots";
import { reportingStart, type TrophyPerson } from "./wall";

// Slack routes by channel ID even when the display name changes.
export const TROPHY_CHANNEL = "C07PFCV64F3";

// Only include current, claimable wins. The database also compares against
// the existing award ledger, so enabling never announces earlier wins.
export function publicationNotices(room: Progress, clock: TrophyClock, recognition: boolean) {
  const collect = (owner_key: string, items: Sticker[]) => items.flatMap(item => {
    const win = revealWin(item);
    if (!win || item.progress === "Previous role") return [];
    const spotlight = recognition && item.def.metric === "spotlight";
    if (!spotlight && win.start < reportingStart(clock.prior, item.def.period)) return [];
    return [{ owner_key, win_key: winKey(item)! }];
  });
  return [
    ...Array.from(room.personal, ([owner, row]) => collect(owner, row.personal)).flat(),
    ...collect("firm", room.firm.firm),
  ];
}

export type Notice = { id: string; owner_key: string; win_key: string; attempts: number; created_at: string };

type PostedCredit = { owner_key: string; occurred_at: string; win_key: string; points_delta: number };

// The outbox and journal use the same transaction timestamp. An upgrade
// can change a previous credit's win_key without actually paying it again.
export function noticePoints(notices: Notice[], credits: PostedCredit[]) {
  const amounts = new Map<string, number>();
  for (const row of credits) {
    const key = [row.owner_key, row.win_key, row.occurred_at].join("/");
    amounts.set(key, (amounts.get(key) ?? 0) + row.points_delta);
  }
  return new Map(notices.map(n => [n.id, amounts.get([n.owner_key, n.win_key, n.created_at].join("/")) ?? 0]));
}

export function noticeGroups(rows: Notice[]) {
  const groups = new Map<string, Notice[]>();
  for (const row of rows) {
    const group = groups.get(row.owner_key) ?? [];
    group.push(row);
    groups.set(row.owner_key, group);
  }
  return groups;
}

export function noticeDestination(row: Pick<Notice, "win_key" | "owner_key">, viewer?: string) {
  const firm = row.owner_key === "firm";
  if (!firm && row.owner_key !== viewer) return "/trophy";
  return (firm ? "/trophy/team" : "/trophy") + "?award=" + encodeURIComponent(row.win_key);
}

// Include the credit for this win only. Never serialize history, balances,
// award notes, staff names, client details or performance totals.
export function trophyPost(origin: string, awards: { id: string; item: Sticker; points?: number }[],
  recipient?: { person: TrophyPerson; slackId: string }) {
  if (!awards.length || (recipient && !/^[UW][A-Z0-9]{7,}$/.test(recipient.slackId))) return;
  const count = awards.length;
  const role = recipient?.person.roles.map(key => ROLE_LABEL[key]).join(" & ");
  const who = recipient ? (role ? role + " " : "") + "<@" + recipient.slackId + ">" : "team";
  const hasRestart = awards.some(({ item }) => isStreakRestart(item));
  const intro = "🏆 Congratulations, " + who + "!" + (hasRestart ? "" :
    (recipient ? " You earned " : " We earned ") + (count === 1 ? "a new " : count + " new ") +
    (recipient ? "" : "firm ") + (count === 1 ? "trophy!" : "trophies!"));
  const blocks: Record<string, unknown>[] = [{ type: "section", text: { type: "mrkdwn", text: intro } }];
  const text = [intro];
  for (const { id, item, points } of awards) {
    const def = CATALOG.find(d => d.id === item.def.id);
    const win = revealWin(item);
    if (!win || !def || def.roles.includes("firm") !== !recipient) return;
    const tier = streakTier(item, "reveal");
    const image = String(figure(item)) + (tier ? "-" + tier.name.toLowerCase() : "");
    const name = def.kind === "streak" ? def.title + " · " + (win.milestone
      ? win.milestone + "-" + def.period + " streak" + (tier ? " · " + tier.name : "")
      : isStreakRestart(item, win) ? "Streak restarted" : "Streak started")
      : def.kind === "record" ? def.title + " · " + (recipient ? "Personal record" : "Firm record")
        : def.title + (win.milestone ? " · " + win.milestone + "+" : "");
    const link = "<" + origin + "/trophy/claim/" + id + "|" + (recipient ? "Claim your trophy" : "Claim for the firm") + ">";
    const period = periodLabel(win.start, def.period);
    const earned = recipient && points && points > 0 ? "+" + points.toLocaleString("en-US") + " points" : "";
    blocks.push({
      type: "section",
      text: { type: "mrkdwn", text: "*" + name + "*\n" + period + (earned ? "  ·  *" + earned + "*" : "") + "\n" + link },
      accessory: { type: "image", image_url: origin + "/trophy/slack/" + image + ".png", alt_text: name },
    });
    text.push([name, period, earned, link].filter(Boolean).join(" · "));
  }
  return { channel: TROPHY_CHANNEL, text: text.join("\n"), blocks };
}
