"use client";

import { useEffect, useState } from "react";
import { Award, Check, ChevronLeft, ChevronRight, Compass, Crown, Flame, Plus, Sparkles, Trophy } from "lucide-react";
import { METRICS, ROLE_LABEL } from "@/lib/trophy/catalog";
import { figure, streakTier } from "@/lib/trophy/showcase";
import type { RevealStyle } from "@/lib/trophy/reveals";
import { tourExamples, tourLabels, tourTracks, type Track } from "@/lib/trophy/tour";
import type { TrophyWall } from "@/lib/trophy/wall";
import { AwardReveal, Figurine, Meter, Modal } from "./sticker";

const chapters = [
  { label: "Milestones", heading: "Earn a milestone", icon: Award },
  { label: "Streaks", heading: "Keep your streak alive", icon: Flame },
  { label: "Records & titles", heading: "See how records work", icon: Crown },
  { label: "Claiming", heading: "Make it yours", icon: Sparkles },
];

export function TrophyTour({ wall, preview, play, stop, close }: {
  wall: TrophyWall; preview: boolean; play: () => RevealStyle; stop: () => void; close: () => void;
}) {
  const tracks = tourTracks(wall);
  const options = preview ? Object.keys(ROLE_LABEL) as Track[] : tracks;
  const [choice, select] = useState<Track>(tracks[0]);
  const track = options.includes(choice) ? choice : tracks[0];
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(false);
  const [upgraded, setUpgraded] = useState(false);
  const [theme, setTheme] = useState<RevealStyle>();
  const { target, award, run, lesson } = tourExamples(track, wall.currentWeek);
  const { label, heading, icon: Icon } = chapters[step];
  const streak = step === 1;
  const sample = streak ? run : award;
  const progress = streak ? (upgraded ? 5 : 4) : step || reached ? target : target - 1;
  const goal = streak ? 5 : target;
  const ready = progress >= goal;
  const next = () => setStep(step + 1);
  useEffect(() => stop, [stop]);

  function finish() {
    stop();
    close();
  }

  if (theme) return <AwardReveal items={[award]} theme={theme} firm={track === "firm"} close={finish}
    preview={{ practice: true, shuffle: () => setTheme(play()), unavailable: false,
      back: () => { stop(); setTheme(undefined); } }} />;

  return (
    <Modal tour close={finish}>
      <header>
        <span className="tr-label"><Compass size={17} />Room tour</span>
        {options.length > 1 ? <select aria-label="Tour role" value={track} onChange={e => {
          select(e.target.value as Track);
          setReached(false);
          setUpgraded(false);
          setStep(0);
        }}>
          {options.map(role => <option key={role} value={role}>{tourLabels[role]}</option>)}
        </select> : <span>{tourLabels[track]}</span>}
      </header>
      <nav aria-label="Tour steps">
        {chapters.map((c, index) =>
          <button type="button" key={c.label} aria-current={step === index ? "step" : undefined}
            onClick={() => setStep(index)} aria-label={"Step " + (index + 1) + " · " + c.label}>
            <span>{index + 1}</span>{c.label}
          </button>)}
      </nav>
      <div className="tr-tour-body" aria-live="polite">
        <div className="tr-tour-stage" data-ready={ready || streak}>
          <span className="tr-tour-tag">Practice</span>
          {step === 2 ? <>
            <Crown size={42} className="tr-tour-crown" />
            <strong>{METRICS[lesson.record]} in a week</strong>
            <dl>
              <div><dt>Personal best</dt><dd>{lesson.best}</dd></div>
              <div><dt>Firm individual best</dt><dd>{lesson.high}</dd></div>
            </dl>
          </> : <>
            <Figurine key={track + "/" + step + "/" + ready} index={figure(sample)}
              tier={streak && upgraded ? streakTier(run) : undefined} />
            <strong>{sample.def.title}</strong>
            <Meter value={progress} max={goal} />
            <span>{ready && <Check aria-hidden size={15} />}
              {progress} / {goal} {streak ? upgraded ? "weeks · Sapphire" : "weeks" : "this month"}
            </span>
          </>}
        </div>
        <div className="tr-tour-text">
          <span className="tr-label"><Icon size={16} aria-hidden />{label} · {step + 1} of 4</span>
          <h2 id="tr-title">{heading}</h2>
          {step === 0 && <>
            <p>{lesson.activity}</p>
            <p>Reach <b>{target}</b> this month to unlock this trophy. Reach <b>{award.def.thresholds![1]}</b> to upgrade it.
              Weekly, monthly and quarterly goals reset when a new period starts.</p>
            {!reached ? <button className="tr-tour-try" type="button" onClick={() => setReached(true)}>
              <Plus size={16} />Add one {lesson.unit}
            </button> : <p className="tr-tour-success"><Check size={16} />Milestone reached</p>}
          </>}
          {step === 1 && <>
            <p>{lesson.habit}</p>
            <p>The bar counts consecutive confirmed weeks. Earn <b>Sapphire at 5</b>, Emerald at 10 and Diamond at 15.
              Your best streak stays in history.</p>
            {!upgraded ? <button className="tr-tour-try" type="button" onClick={() => setUpgraded(true)}>
              <Flame size={16} />Complete week five
            </button> : <p className="tr-tour-success"><Check size={16} />Sapphire unlocked</p>}
          </>}
          {step === 2 && <>
            <p>A personal best is your own high. A firm individual record is the best result by <b>one person</b> in that group.
              Firm records track the <b>whole team’s totals</b>.</p>
            <p>{lesson.title} Find last week’s winners in Firm Trophies. Ties share the title.</p>
          </>}
          {step === 3 && <>
            <p>Weekly results close Monday at noon Central. Choose <b>Claim</b> for one confirmed win or <b>Claim all</b>. A single firm claim
              lights that trophy for everyone.</p>
            <p>Open a trophy to see its history and replay a celebration. A colored trophy can have a new goal in progress.</p>
            <p className="tr-tour-hint">Try the reveal here. Your awards stay unchanged.</p>
          </>}
        </div>
      </div>
      <footer>
        <button type="button" className="tr-tour-skip" onClick={finish}>{step === 3 ? "Finish tour" : "Skip tour"}</button>
        {step > 0 && <button type="button" className="tr-tour-prev" onClick={() => setStep(step - 1)}><ChevronLeft size={16} />Back</button>}
        {step === 3 ?
          <button className="tr-gold" type="button" onClick={() => setTheme(play())}><Trophy size={17} />Try a claim</button> :
          <button className="tr-gold" type="button" onClick={next}>Next<ChevronRight size={16} /></button>}
      </footer>
    </Modal>
  );
}
