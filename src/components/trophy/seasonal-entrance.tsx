"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight, Flame, Flower2, Leaf, Music2, Snowflake, Sun, Trophy, VolumeX } from "lucide-react";
import { collectionTotals, type Season } from "@/lib/trophy/showcase";
import type { TrophyWall } from "@/lib/trophy/wall";
import { entranceLights } from "./entrance-lights";

const icons = { winter: Snowflake, spring: Flower2, summer: Sun, autumn: Leaf };
const duration = 7250;

export function SeasonalEntrance({ season, wall, close, hushMusic }: {
  season: Season; wall: TrophyWall; close: () => void; hushMusic: () => (() => void) | undefined;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const soundtrack = useRef<HTMLAudioElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const [opening, setOpening] = useState(false);
  const [muted, setMuted] = useState(false);
  const [failed, setFailed] = useState(false);
  const SeasonIcon = icons[season];
  const { earned, active } = collectionTotals(wall.personal);
  const name = wall.person.name.trim().split(/\s+/)[0];

  useLayoutEffect(() => {
    const modal = dialog.current!;
    const audio = soundtrack.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    modal.showModal();
    return () => {
      audio.pause();
      modal.close();
      document.body.style.overflow = overflow;
    };
  }, []);
  useEffect(() => entranceLights(canvas.current!, season, opening), [season, opening]);

  useEffect(() => {
    if (!opening) return;
    const restore = hushMusic();
    const audio = soundtrack.current!;
    const modal = dialog.current!;
    let remaining = duration;
    let since = performance.now();
    let timer = window.setTimeout(close, remaining);
    let resume = false;
    function visibility() {
      modal.toggleAttribute("data-paused", document.hidden);
      if (document.hidden) {
        window.clearTimeout(timer);
        remaining -= performance.now() - since;
        resume = !audio.paused;
        audio.pause();
      } else {
        since = performance.now();
        timer = window.setTimeout(close, remaining);
        if (resume) void audio.play().catch(() => setFailed(true));
      }
    }
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", visibility);
      restore?.();
    };
  }, [opening, close, hushMusic]);

  function enter(music: boolean) {
    if (opening) return;
    const audio = soundtrack.current!;
    // The click supplies browser permission for this cue alone.
    if (music) {
      audio.volume = .57;
      void audio.play().catch(() => setFailed(true));
    }
    setMuted(!music);
    skip.current?.focus({ preventScroll: true });
    setOpening(true);
  }

  return (
    <dialog ref={dialog} className="tr-entrance" data-season={season} data-opening={opening}
      aria-label="Trophy Room seasonal welcome" onCancel={close}>
      <audio ref={soundtrack} preload="auto" src={"/trophy/entrance-" + season + ".mp3"} />
      <div className="tr-entrance-library" aria-hidden style={{ backgroundImage: "url(/trophy/" + season + ".webp)" }} />
      <div className="tr-entrance-doors" aria-hidden>
        <div className="tr-entrance-left" /><div className="tr-entrance-right" />
      </div>
      <div className="tr-entrance-beam" aria-hidden />
      <canvas ref={canvas} aria-hidden />
      <div className="tr-entrance-invite" aria-hidden={opening}>
        <span className="tr-entrance-brand" role="img" aria-label="Ramos James Law" />
        <p className="tr-entrance-season"><SeasonIcon size={18} />{season} in Austin</p>
        <h1>Trophy Room</h1>
        <p className="tr-entrance-motto">For every time you showed up for a client.</p>
        <button type="button" className="tr-entrance-start" disabled={opening} onClick={() => enter(true)}>
          <Music2 size={19} /> Enter with music <ChevronRight size={19} />
        </button>
        <button type="button" className="tr-entrance-quiet" disabled={opening} onClick={() => enter(false)}>
          <VolumeX size={16} /> Enter quietly
        </button>
      </div>
      {opening && <div className="tr-entrance-greeting" role="status">
        <p className="tr-entrance-season"><SeasonIcon size={18} />{season} in Austin</p>
        <h2>{name ? <>Welcome,<em style={{ fontSize: Math.min(1, 9 / name.length) + "em" }}>{name}.</em></> : "Welcome."}</h2>
        {earned > 0 ? <div className="tr-entrance-totals">
          <span><Trophy />{earned} {earned === 1 ? "trophy" : "trophies"} earned</span>
          {active > 0 && <span><Flame />{active} active {active === 1 ? "streak" : "streaks"}</span>}
        </div> : <p className="tr-entrance-new">Every win starts with someone who cares.</p>}
        <p className="tr-entrance-signature" lang="es">Sí se puede.</p>
      </div>}
      {opening && !muted && !failed && <button type="button" className="tr-entrance-mute" onClick={() => {
        soundtrack.current!.pause();
        setMuted(true);
      }}><VolumeX size={17} /> Mute</button>}
      {failed && <small className="tr-entrance-mute" role="status">Music unavailable</small>}
      <button type="button" ref={skip} className="tr-entrance-skip" onClick={close}>
        {opening ? "Go to trophies" : "Skip intro"}<ChevronRight size={17} />
      </button>
    </dialog>
  );
}
