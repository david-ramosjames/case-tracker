"use client";

import { useState } from "react";
import { ArrowDown, Award, ChevronDown, Coins, Crown, Flame, Gem, Minus, Plus, Sparkles, Users } from "lucide-react";
import { ROLE_LABEL, type Kind } from "@/lib/trophy/catalog";
import { pointExamples, streakTotal, WEEKLY_POINTS, type GuideRole } from "@/lib/trophy/points-guide";
import { STREAK_TIERS } from "@/lib/trophy/showcase";
import { Figurine } from "./sticker";
import { useTrophyWall } from "./trophy-wall-context";
import "./trophy-points.css";

const tiers = [
  { tier: 1, label: "Standard", art: 4, example: "Meet your demands goal" },
  { tier: 2, label: "Goals & titles", art: 13, example: "Win the calls title" },
  { tier: 3, label: "Exceptional", art: 0, example: "Sign 10 cases in one week" },
] as const;

const categories = [
  { kind: "streak", label: "Streaks", icon: Flame },
  { kind: "award", label: "Milestones", icon: Award },
  { kind: "champion", label: "Weekly titles", icon: Crown },
  { kind: "record", label: "Records", icon: Gem },
] as const;
const instructions = {
  streak: "Earn the same points each qualifying week. A missed goal resets that streak. You keep your points.",
  award: "For trophies with two targets, the higher value is the total for that period. You earn only the difference when you upgrade.",
  champion: "Each tied winner earns the full 500 points. Score and event winners must also clear the listed threshold.",
  record: "Your first positive result sets a baseline. Beat it to earn points. Setting both records earns 1,500 total. Matching an existing high earns no points for that record.",
};
const format = (value: number) => value.toLocaleString("en-US");

function StreakExample() {
  const [tier, setTier] = useState<1 | 2>(1);
  const [weeks, setWeeks] = useState(5);
  const gem = STREAK_TIERS.findLast(item => weeks >= item.weeks);
  return (
    <section className="tr-points-calculator" aria-labelledby="points-calc">
      <h2 id="points-calc" tabIndex={-1}><Flame size={23} aria-hidden />Streak calculator</h2>
      <div role="group" aria-label="Example weekly points" className="tr-points-switch">
        {([1, 2] as const).map(n => (
          <button key={n} type="button" aria-pressed={tier === n} onClick={() => setTier(n)}>
            {WEEKLY_POINTS[n]} pts / week
          </button>
        ))}
      </div>
      <div className="tr-points-sum">
        <Figurine index={12} tier={gem} />
        <div>
          <span>{weeks} {weeks === 1 ? "week" : "weeks"} × {WEEKLY_POINTS[tier]} pts</span>
          <output aria-live="polite" aria-label="Total points for this streak">{format(streakTotal(tier, weeks))} pts</output>
        </div>
      </div>
      <div className="tr-points-adjust">
        <button type="button" aria-label="One fewer week" disabled={weeks === 1} onClick={() => setWeeks(weeks - 1)}>
          <Minus size={17} aria-hidden />
        </button>
        <input type="range" aria-label="Consecutive weeks" min="1" max="52" value={weeks}
          onChange={event => setWeeks(event.currentTarget.valueAsNumber)} />
        <button type="button" aria-label="One more week" disabled={weeks === 52} onClick={() => setWeeks(weeks + 1)}>
          <Plus size={17} aria-hidden />
        </button>
      </div>
      <p>Sapphire at 5 weeks, Emerald at 10 and Diamond at 15 mark your progress. They add no bonus points.</p>
    </section>
  );
}

function TrophyLookup({ closings }: { closings: boolean }) {
  const [kind, setKind] = useState<Kind>("streak");
  const [role, setRole] = useState<GuideRole>(closings ? "closings" : "all");
  const entries = pointExamples(kind, role);
  return (
    <section className="tr-points-lookup" aria-labelledby="points-directory">
      <div className="tr-points-heading">
        <h2 id="points-directory">Trophy values</h2>
        <label className="tr-points-role">
          <Users aria-hidden size={16} />
          <select aria-label="Filter by role" value={role} onChange={event => {
            if (kind === "champion" && event.target.value === "closings") setKind("streak");
            setRole(event.target.value as GuideRole);
          }}>
            <option value="all">All roles</option>
            {Object.entries(ROLE_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            <option value="closings">{closings ? "My goals" : "Disbursements & reviews"}</option>
          </select>
          <ChevronDown aria-hidden size={16} />
        </label>
      </div>
      <div role="group" aria-label="Trophy category" className="tr-points-switch">
        {categories.filter(c => role !== "closings" || c.kind !== "champion").map(({ kind: key, label, icon: Icon }) => (
          <button type="button" aria-pressed={kind === key} key={key} onClick={() => setKind(key)}>
            <Icon size={16} aria-hidden />{label}
          </button>
        ))}
      </div>
      <p className="tr-points-note">{role === "closings" && kind === "record"
        ? "Your first positive week sets your baseline. Beat your best week for completed firm disbursements to earn points."
        : instructions[kind]}</p>
      <div className="tr-points-table">
        <div className="tr-points-columns tr-label" aria-hidden>
          <span>Trophy</span><span>How to earn it</span><span>{kind === "streak" ? "Pts / week" : "Points"}</span>
        </div>
        <ul aria-label={categories.find(item => item.kind === kind)?.label}>
          {entries.map(item => (
            <li key={item.id}>
              <div className="tr-points-name">
                <Figurine index={item.icon} />
                <div><h3>{item.title}</h3><span>{item.who}</span></div>
              </div>
              <div className="tr-points-prices">
                {item.levels.map(level => (
                  <div key={level.rule}>
                    <span>{level.rule}{item.proposed && <em>Proposed</em>}</span>
                    <strong>{format(level.points)}<span className="tr-points-unit"> pts{kind === "streak" ? " / week" : ""}</span></strong>
                  </div>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </div>
      {kind === "streak" && (role === "all" || role === "paralegal" || role === "attorney") &&
        <p className="tr-points-note">Client checks use Monday’s results for staff with assigned clients. Case Tracker flags day 30.</p>}
    </section>
  );
}

export function TrophyPoints() {
  const { wall } = useTrophyWall();
  const closings = !!wall?.personal.some(s => s.def.closingOnly && s.progress !== "Previous role");
  return (
    <article className="tr-points">
      <header>
        <div className="tr-label"><Coins size={16} aria-hidden />Points guide</div>
        <h1>How points work</h1>
        <p>Points post as you reach personal goals. Replays and shared firm trophies earn no points.</p>
      </header>
      {closings ? <p className="tr-points-periods">
        Every completed firm disbursement counts toward your personal goals. Five-star reviews count only when dated after settlement, regardless of who handled the case.
      </p> : <><div className="tr-points-tiers">
        {tiers.map(({ tier, label, art, example }) => (
          <section className="tr-points-tier" key={tier}>
            <div className="tr-points-art"><Figurine index={art} /></div>
            <div>
              <h2 className="tr-label">Tier {tier} · {label}</h2>
              <strong>{format(WEEKLY_POINTS[tier])} <span>pts</span></strong>
              <p>{example}</p>
            </div>
          </section>
        ))}
      </div>
      <p className="tr-points-periods">
        Monthly trophies earn <b>5×</b> the weekly points. Quarterly trophies earn <b>25×</b>.
        <a href="#points-calc" className="tr-points-jump">Try the streak calculator <ArrowDown size={15} aria-hidden /></a>
      </p></>}
      <div className="tr-points-body">
        <TrophyLookup key={String(closings)} closings={closings} />
        <aside>
          <StreakExample />
          <section className="tr-points-examples">
            <h2><Sparkles size={21} aria-hidden />When you earn points</h2>
            <h3>During the week</h3>
            <p>Settlements, disbursements, signed cases and confirmed five-star reviews count as they come in. Demands, lawsuits, discovery and litigation events count when marked Done in Case Tracker.</p>
            <h3>After Monday review</h3>
            <p>Scores, weekly titles, group records, call coverage, client checks and Spotlight follow the weekly review. Corrections update your balance automatically.</p>
          </section>
          {closings ? <section className="tr-points-examples">
            <h2><Sparkles size={21} aria-hidden />How awards add up</h2>
            <h3>5 qualifying reviews in a week</h3>
            <p>Earn 500 points for your weekly streak and 500 for the milestone. That’s <b>1,000 points</b> in total.</p>
            <h3>20 disbursements in a month</h3>
            <p>Earn 500 points for the monthly milestone, plus 100 for each week with at least 4 disbursements.</p>
          </section> : <section className="tr-points-examples">
            <h2><Sparkles size={21} aria-hidden />How awards add up</h2>
            <h3>10 signed cases in a week</h3>
            <p>Earn 500 for meeting the five-case goal and 1,500 for Exceptional Signing Week. That’s <b>2,000 points</b>. Signing credit goes to the person in Intake Manager’s Intake field.</p>
            <h3>15 demands in a month</h3>
            <p>At 10 demands you earn 500. Reaching 15 adds another 500 for <b>1,000 points total</b>.</p>
            <h3>A new individual firm record</h3>
            <p>Beat your group’s all-time high for <b>1,500 points</b>. That includes the 100 for a personal best.</p>
          </section>}
        </aside>
      </div>
    </article>
  );
}
