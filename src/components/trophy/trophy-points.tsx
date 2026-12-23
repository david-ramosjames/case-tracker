"use client";

import { useState } from "react";
import { ArrowDown, Award, ChevronDown, Coins, Crown, Flame, Gem, Minus, Plus, Sparkles, Users } from "lucide-react";
import { ROLE_LABEL, type Kind } from "@/lib/trophy/catalog";
import { pointExamples, streakTotal, WEEKLY_POINTS, type GuideRole } from "@/lib/trophy/points-guide";
import { STREAK_TIERS } from "@/lib/trophy/showcase";
import { Figurine } from "./sticker";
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
  record: "Your first positive result sets a baseline. Beat it to earn points. Setting both records earns 2,500 total. Matching an existing high earns no points for that record.",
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

function TrophyLookup() {
  const [kind, setKind] = useState<Kind>("streak");
  const [role, setRole] = useState<GuideRole>("all");
  const entries = pointExamples(kind, role);
  return (
    <section className="tr-points-lookup" aria-labelledby="points-directory">
      <div className="tr-points-heading">
        <h2 id="points-directory">Trophy values</h2>
        <label className="tr-points-role">
          <Users aria-hidden size={16} />
          <select aria-label="Filter by role" value={role} onChange={event => setRole(event.target.value as GuideRole)}>
            <option value="all">All roles</option>
            {Object.entries(ROLE_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <ChevronDown aria-hidden size={16} />
        </label>
      </div>
      <div role="group" aria-label="Trophy category" className="tr-points-switch">
        {categories.map(({ kind: key, label, icon: Icon }) => (
          <button type="button" aria-pressed={kind === key} key={key} onClick={() => setKind(key)}>
            <Icon size={16} aria-hidden />{label}
          </button>
        ))}
      </div>
      <p className="tr-points-note">{instructions[kind]}</p>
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
        <p className="tr-points-note">The proposed contact rule starts on day 31. Case Tracker currently flags day 30. Client checks use Monday’s results for staff with assigned clients.</p>}
    </section>
  );
}

export function TrophyPoints() {
  return (
    <article className="tr-points">
      <header>
        <div className="tr-label"><Coins size={16} aria-hidden />Scoring proposal</div>
        <h1>How points work</h1>
        <p>Only personal achievements earn points. Shared firm trophies celebrate the team.</p>
      </header>
      <div className="tr-points-tiers">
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
      </p>
      <div className="tr-points-body">
        <TrophyLookup />
        <aside>
          <StreakExample />
          <section className="tr-points-examples">
            <h2><Sparkles size={21} aria-hidden />How awards add up</h2>
            <h3>10 signed cases in a week</h3>
            <p>Earn 500 for meeting the five-case goal and 2,500 for Exceptional Signing Week. That’s <b>3,000 points</b>. Signing credit goes to the person in Intake Manager’s Intake field.</p>
            <h3>15 demands in a month</h3>
            <p>At 10 demands you earn 500. Reaching 15 adds another 500 for <b>1,000 points total</b>.</p>
            <h3>A new individual firm record</h3>
            <p>Beat your group’s all-time high for <b>2,500 points</b>. That includes the 100 for a personal best.</p>
          </section>
        </aside>
      </div>
    </article>
  );
}
