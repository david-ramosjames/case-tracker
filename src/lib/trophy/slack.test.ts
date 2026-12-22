import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { it } from "node:test";
import { canControlTrophySlack } from "./access";
import { CATALOG } from "./catalog";
import { trophyClock } from "./clock";
import { trophyFixture } from "./fixtures";
import { figure, hasStreakUpgrades, revealWin, STREAK_TIERS, streakTier, winKey } from "./showcase";
import { noticeDestination, noticeGroups, publicationNotices, trophyPost } from "./slack";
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
    if (item.def.kind === "streak" && item.history.length > 1) assert.ok(win.milestone);
  }
  assert.deepEqual(publicationNotices(room, trophyClock(new Date("2027-03-09T18:00:00Z")), false), []);
});

it("groups wins by person and keeps the firm announcement separate", () => {
  const rows = ["first","second","first","firm"].map((owner_key, i) =>
    ({ id: String(i), owner_key, win_key: "sample", attempts: 0 }));
  const groups = noticeGroups(rows);
  assert.equal(groups.size, 3);
  assert.deepEqual(groups.get("first"), [rows[0], rows[2]]);
  assert.equal(noticeDestination(rows[0], "second"), "/trophy");
  assert.equal(noticeDestination(rows[0], "first"), "/trophy?award=sample");
  assert.equal(noticeDestination(rows[3]), "/trophy/team?award=sample");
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
  const awards = firm.filter(s => winKey(s)).map((item, i) => ({ id: String(i), item }));
  const post = trophyPost(origin, awards)!;
  assert.doesNotMatch(JSON.stringify(post), /<[@!]/);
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
