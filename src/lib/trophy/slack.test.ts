import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { it } from "node:test";
import { canControlTrophySlack } from "./access";
import { evaluate, type Fact } from "./achievements";
import { CATALOG } from "./catalog";
import { trophyClock } from "./clock";
import { trophyFixture } from "./fixtures";
import { figure, hasStreakUpgrades, isStreakRestart, pendingWins, revealWin, STREAK_TIERS, streakTier, winKey } from "./showcase";
import { noticeDestination, noticeGroups, noticePoints, publicationNotices, trophyPost } from "./slack";
import type { Progress } from "./snapshots";

const origin = "https://rjl-case-tracker.vercel.app";
const { personal, firm, person, ...other } = trophyFixture("attorney");
const room: Progress = {
  personal: new Map([[person.id, { person, personal }]]),
  firm: { ...other, firm, prior: "2026-11-09", published: true },
};

it("limits the firm-wide switch to David’s authenticated account", () => {
  assert.ok(canControlTrophySlack({ email: "David@RamosJames.com", role: "admin" }));
  assert.ok(!canControlTrophySlack({ email: "another@ramosjames.com", role: "admin" }));
  assert.ok(!canControlTrophySlack({ email: "david@ramosjames.com.example", role: "super_admin" }));
  assert.ok(!canControlTrophySlack(null));
});

it("uses the same confirmed win as Claim and skips historic imports, unconfirmed runs and ordinary streak increments", () => {
  const clock = trophyClock(new Date("2026-11-18T18:00:00Z"));
  const rows = publicationNotices(room, clock, false);
  assert.ok(rows.some(r => r.owner_key === "firm"));
  assert.ok(rows.some(r => r.owner_key === person.id));
  for (const row of rows) {
    const item = (row.owner_key === "firm" ? firm : personal).find(s => winKey(s) === row.win_key)!;
    const win = revealWin(item)!;
    if (item.def.period === "week") assert.equal(win.start, clock.prior);
    if (item.def.kind === "streak" && item.history.length > 1) assert.ok(win.milestone || isStreakRestart(item));
  }
  assert.deepEqual(publicationNotices(room, trophyClock(new Date("2027-03-09T18:00:00Z")), false), []);
});

const settlement = CATALOG.find(d => d.id === "attorney-run-settlement")!;
const run = ["2026-11-16", "2026-11-23", "2026-11-30", "2026-12-07", "2026-12-14"]
  .map(start => ({ start, value: 1 }));
const missed = { start: "2026-12-21", value: 0 };
const hit = { start: "2026-12-28", value: 1 };

it("links a restarted streak to its own week, keeping the prior jewel and the regular milestone schedule", () => {
  const item = evaluate(settlement, [...run, missed, { ...hit, open: true, live: true }]);
  const key = "attorney-run-settlement/2026-12-28/0";
  assert.equal(winKey(item), key);
  assert.equal(streakTier(item, "best")?.name, "Sapphire");
  assert.equal(streakTier(item, "reveal"), undefined);
  const clock = trophyClock(new Date("2026-12-31T12:00:00-06:00"));
  const notices = publicationNotices({ personal: new Map([[person.id, { person, personal: [item] }]]),
    firm: { ...room.firm, firm: [] } }, clock, false);
  assert.deepEqual(notices, [{ owner_key: person.id, win_key: key }]);
  assert.equal(noticeDestination(notices[0], person.id), "/trophy?award=" + encodeURIComponent(key));
  const payload = trophyPost(origin, [{ id: "restart", item, points: 100 }], { person, slackId: "U12345678" })!;
  assert.match(payload.text, /Settlements · Streak restarted.*Dec 28.*\+100 points.*Claim your trophy/);
  assert.match(JSON.stringify(payload.blocks), /Settlements · Streak restarted/);
  assert.doesNotMatch(JSON.stringify(payload), /new trophy|Sapphire|sapphire|Streak started/);
  const continued = [...run, missed, hit, { start: "2027-01-04", value: 1 }];
  const next = evaluate(settlement, continued);
  assert.equal(winKey(next), key);
  assert.deepEqual(pendingWins([next], new Set([key])), []);
  const upgraded = evaluate(settlement, [...continued, ...["2027-01-11", "2027-01-18", "2027-01-25"]
    .map(start => ({ start, value: 1 }))]);
  assert.equal(winKey(upgraded), "attorney-run-settlement/2027-01-25/5");
  assert.ok(!isStreakRestart(upgraded));
  assert.equal(streakTier(upgraded, "reveal")?.name, "Sapphire");
});

it("distinguishes first wins and confirmed restarts from pauses, gaps and open weeks", () => {
  const first = evaluate(settlement, [missed, hit]);
  assert.match(trophyPost(origin, [{ id: "first", item: first }], { person, slackId: "U12345678" })!.text, /Streak started/);
  for (const gap of [{ ...missed, eligible: false }, { start: missed.start }, { ...missed, open: true, live: true }]) {
    const item = evaluate(settlement, [...run, gap, hit]);
    assert.ok(!isStreakRestart(item));
    assert.equal(revealWin(item)?.milestone, 5);
  }
  const facts: Fact[] = [run[0], { ...run[1], value: 0 }, run[2]];
  assert.equal(revealWin(evaluate(settlement, facts))?.start, run[0].start);
  const restart = evaluate(settlement, [run[0], missed, hit]);
  assert.ok(isStreakRestart(restart));
  const shared = evaluate(CATALOG.find(d => d.id === "firm-run-settlement")!,
    [{ ...run[0], value: 4 }, missed, { ...hit, value: 4 }]);
  const post = trophyPost(origin, [{ id: "shared", item: shared }])!;
  assert.match(post.text, /Streak restarted/);
  assert.doesNotMatch(post.text, /points|<@/);
});

it("groups wins by person and keeps the firm announcement separate", () => {
  const rows = ["first","second","first","firm"].map((owner_key, i) =>
    ({ id: String(i), owner_key, win_key: "sample", attempts: 0, created_at: "2026-12-31T10:00:00Z" }));
  const groups = noticeGroups(rows);
  assert.equal(groups.size, 3);
  assert.deepEqual(groups.get("first"), [rows[0], rows[2]]);
  assert.equal(noticeDestination(rows[0], "second"), "/trophy");
  assert.equal(noticeDestination(rows[0], "first"), "/trophy?award=sample");
  assert.equal(noticeDestination(rows[3]), "/trophy/team?award=sample");
});

it("shows only newly credited points per trophy in both Slack blocks and notifications", () => {
  const items = personal.filter(s => winKey(s)).slice(0, 3);
  const notices = items.map((item, i) => ({ id: String(i), owner_key: person.id, win_key: winKey(item)!,
    attempts: 1, created_at: "2026-12-31T14:15:16.123456+00:00" }));
  const first = { owner_key: person.id, win_key: notices[0].win_key, occurred_at: notices[0].created_at, points_delta: 500 };
  const second = { ...first, win_key: notices[1].win_key };
  const points = noticePoints(notices, [
    first, { ...first, occurred_at: "2026-12-31T14:15:16.123123+00:00" }, { ...first, owner_key: "someone-else" },
    second, second, { ...second, win_key: "another-award" },
  ]);
  assert.deepEqual([...points.values()], [500, 1000, 0]);
  const post = trophyPost(origin, items.map((item, i) => ({ item, id: String(i), points: points.get(String(i)) })),
    { person, slackId: "U12345678" })!;
  assert.equal(post.text.match(/<@U12345678>/g)?.length, 1);
  for (const [index, amount] of [[1, "+500 points"], [2, "+1,000 points"]] as const) {
    assert.ok(post.text.split("\n")[index].includes(amount));
    assert.ok(JSON.stringify(post.blocks[index]).includes(amount));
  }
  assert.doesNotMatch(JSON.stringify(post.blocks[3]), /points/);
  assert.doesNotMatch(post.text, /\+0 points/);
});

it("sends an explicit Slack mention and an illustration and claim link for every win, never a note or score", () => {
  const awards = personal.filter(s => winKey(s)).slice(0, 3).map((item, i) => ({
    id: "win-" + i,
    item: { ...item, history: item.history.map(win => ({ ...win, note: "private note", value: 9999999 })) },
  }));
  const post = trophyPost(origin, awards, { person, slackId: "U12345678" })!;
  assert.equal(post.channel, "C07PFCV64F3");
  assert.match(post.text, /Attorney <@U12345678>/);
  assert.equal(post.blocks.length, awards.length + 1);
  assert.doesNotMatch(JSON.stringify(post), /private note|9999999|<!channel>|<!here>|Gabriel Cruz/);
  for (const { item, id } of awards) {
    assert.ok(post.text.includes("/trophy/claim/" + id + "|Claim your trophy"));
    const tier = streakTier(item, "reveal");
    const asset = "/trophy/slack/" + figure(item) + (tier ? "-" + tier.name.toLowerCase() : "") + ".png";
    assert.ok(JSON.stringify(post.blocks).includes(origin + asset));
    assert.ok(existsSync("public" + asset));
  }
  assert.equal(trophyPost(origin, awards, { person, slackId: "wrong" }), undefined);
  assert.equal(trophyPost(origin, awards), undefined);
  assert.equal(trophyPost(origin, []), undefined);
});

it("keeps shared posts free of mentions and covers every illustration including the Spotlight", () => {
  const awards = firm.filter(s => winKey(s)).map((item, i) => ({ id: String(i), item, points: 500 }));
  const post = trophyPost(origin, awards)!;
  assert.doesNotMatch(JSON.stringify(post), /<[@!]|points/);
  assert.match(post.text, /Claim for the firm/);
  for (const def of CATALOG) {
    const item = { ...personal[0], def };
    const index = figure(item);
    assert.ok(existsSync("public/trophy/slack/" + index + ".png"), def.id);
    if (hasStreakUpgrades(item)) for (const tier of STREAK_TIERS) {
      assert.ok(existsSync("public/trophy/slack/" + index + "-" + tier.name.toLowerCase() + ".png"), def.id);
    }
  }
});
