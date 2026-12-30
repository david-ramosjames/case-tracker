"use client";

import Image from "next/image";
import { createContext, Suspense, useContext, useEffect, useState, type ReactNode } from "react";
import {
  DoorOpen, Gavel, Goal, Handshake, Heart, Landmark, LogOut, Megaphone, Menu, Music2, Settings2,
  Coins, Compass, RotateCcw, ShoppingBag, Trophy, Volume2, VolumeX, Wallet, X,
} from "lucide-react";
import { TrophyWallProvider, useTrophyWall } from "./trophy-wall-context";
import { hasTrophyShelves, TROPHY_NAV } from "@/lib/trophy/catalog";
import { VALUES, type Season, type Value } from "@/lib/trophy/showcase";
import { canManageTrophyAwards, canPreviewTrophyReveals } from "@/lib/trophy/access";
import type { SessionUser } from "@/lib/auth/types";
import { useRoomAudio } from "./room-audio";
import { RevealPreview } from "./reveal-preview";
import { SeasonalEntrance } from "./seasonal-entrance";
import { useSeasonalEntrance } from "./use-seasonal-entrance";
import "./trophy-room.css";
import "./reveal-effects.css";
import "./seasonal-entrance.css";
import "./shelf-effects.css";
import { useTrophyTour } from "./trophy-tour";
import "./trophy-tour.css";
import { PointCounter, TrophyAccount, useAccount } from "./trophy-account";
import { TermsLink } from "./terms-link";
import "./trophy-bank.css";

const icons = { home: Trophy, team: Landmark, bank: Wallet, store: ShoppingBag, points: Coins, admin: Settings2, terms: Gavel };
const valueIcons = { Integrity: Gavel, Compassion: Heart, Trust: Handshake, Advocacy: Megaphone, Results: Goal };
type SeasonChoice = Season | "auto";
const RoomContext = createContext<{
  tour: ReturnType<typeof useTrophyTour>;
  preview: boolean;
  previewReveals?: () => void;
  sound: ReturnType<typeof useRoomAudio>["sound"];
  prepareReveal: () => void;
  playReveal: ReturnType<typeof useRoomAudio>["playReveal"];
  stopReveal: () => void;
  season: SeasonChoice;
  setSeason: (chosen: SeasonChoice) => void;
} | null>(null);
export function useRoom() {
  const room = useContext(RoomContext);
  if (!room) throw new Error("Missing Trophy Room.");
  return room;
}

function Principles() {
  const [value, setValue] = useState<Value>("Integrity");
  return (
    <section className="tr-values" aria-label="Ramos James Law values">
      <h2 className="tr-label">Our values</h2>
      {(Object.keys(VALUES) as Value[]).map(key => {
        const Icon = valueIcons[key];
        return <button type="button" key={key} onClick={() => setValue(key)} aria-pressed={key === value}>
          <Icon size={17} aria-hidden />{key}
        </button>;
      })}
      <p aria-live="polite">{VALUES[value]}</p>
    </section>
  );
}

export function TrophyShellChrome({ preview = false, sessionUser, children }: {
  preview?: boolean; sessionUser: SessionUser; children: ReactNode;
}) {
  const { view, navigate, wall, award } = useTrophyWall();
  const { balance } = useAccount();
  const [season, setSeason] = useState<SeasonChoice>("auto");
  const canTour = hasTrophyShelves(view) && !!wall;
  const ownRoom = canTour && wall.person.id === wall.viewerId;
  const entrance = useSeasonalEntrance(ownRoom && !award, preview, season);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [testing, setTesting] = useState(false);
  const tour = useTrophyTour(canTour && entrance.tour && !testing ? wall : null, view === "team", () => entrance.setTour(false));
  const currentView = tour ? tour.firm ? "team" : "home" : view;
  const canPreview = preview || (view === "admin" && canPreviewTrophyReveals(sessionUser.role));
  useEffect(() => {
    if (!canPreview) {
      setTesting(false);
      return;
    }
    const deepLink = () => { if (window.location.hash === "#reveals") setTesting(true); };
    deepLink();
    window.addEventListener("hashchange", deepLink);
    return () => window.removeEventListener("hashchange", deepLink);
  }, [canPreview]);
  const { effects, music, musicState, volume, changeVolume, toggleEffects, toggleMusic, sound, unavailable,
    playReveal, stopReveal, prepareReveal, hushMusic } = useRoomAudio();
  return (
    <RoomContext.Provider value={{ sound, preview, season, setSeason, playReveal, stopReveal, prepareReveal, tour,
      previewReveals: canPreview ? () => setTesting(true) : undefined }}>
      <div className="tr-room" data-admin={view === "admin"}>
        <header className="tr-mobile">
          <button type="button" aria-label={mobileOpen ? "Close menu" : "Open menu"} aria-controls="tr-sidebar"
            aria-expanded={mobileOpen} onClick={() => setMobileOpen(!mobileOpen)}>
            {mobileOpen ? <X /> : <Menu />}
          </button>
          <span>{currentView === "home" ? "Trophy Room" : currentView === "terms" ? "Rewards terms" : TROPHY_NAV.find(item => item.id === currentView)?.label}</span>
          <div className="tr-mobile-audio">
            <button type="button" aria-label="Sound effects" title="Clicks and award fanfares"
              aria-pressed={effects} onClick={toggleEffects}>
              {effects ? <Volume2 /> : <VolumeX />}
            </button>
            <button type="button" aria-label="Background music" title="Starlight in the Library"
              aria-pressed={music} onClick={toggleMusic}>
              <Music2 />
            </button>
          </div>
        </header>
        <aside id="tr-sidebar" data-open={mobileOpen} onKeyDown={e => {
          if (e.key === "Escape") setMobileOpen(false);
        }}>
          <div className="tr-sidebar-scroll">
            <Image src="/trophy/ramos-james.webp" alt="Ramos James Law" width={144} height={116}
              unoptimized className="tr-brand" priority />
            <span className="tr-filigree" aria-hidden>✦</span>
            <nav aria-label="Trophy room">
              {TROPHY_NAV.filter(item => !item.adminOnly || canManageTrophyAwards(sessionUser.role)).map(item => {
                const Icon = icons[item.id];
                return (
                  <button type="button" key={item.id} aria-current={currentView === item.id ? "page" : undefined}
                    onClick={() => {
                      setMobileOpen(false);
                      stopReveal();
                      sound("navigate");
                      tour?.finish();
                      navigate(item.id);
                      window.scrollTo(0, 0);
                    }}>
                    <Icon size={19} aria-hidden />{item.label}
                    {item.id === "bank" && balance != null && <span className="tb-nav-points" aria-hidden><PointCounter value={balance} /></span>}
                  </button>
                );
              })}
            </nav>
            <Principles />
            <div className="tr-controls">
              {ownRoom && <button type="button" className="tr-reenter" disabled={entrance.checking}
                onClick={() => { setMobileOpen(false); tour?.finish(); stopReveal(); entrance.replay(); }}>
                <DoorOpen size={17} aria-hidden />Replay entrance
              </button>}
              <button type="button" role="switch" aria-checked={effects} onClick={toggleEffects}
                title="Clicks and award fanfares">
                {effects ? <Volume2 size={16} /> : <VolumeX size={16} />} Sound effects<i />
              </button>
              <button type="button" role="switch" aria-checked={music} onClick={toggleMusic}
                title="Starlight in the Library">
                <Music2 size={16} /> Background music<i />
              </button>
              {music && <div className="tr-music-level">
                <span role="status">{musicState === "loading" ? "Loading music…" : "Starlight in the Library"}</span>
                <label>
                  <input type="range" min={1} max={100} value={volume} aria-label="Background music volume"
                    aria-valuetext={volume + "%"} onChange={e => changeVolume(e.target.valueAsNumber)} />
                  <span>{volume}%</span>
                </label>
              </div>}
              {musicState === "error" && <p role="alert">Music couldn’t load. Switch it on to retry.</p>}
              {unavailable && <p role="status">Audio is unavailable in this browser.</p>}
              {preview ? <p>Preview · Sample data</p> : <form action="/auth/signout" method="post">
                <button type="submit"><LogOut size={16} />Sign out</button>
              </form>}
            </div>
          </div>
          {canTour && <div className="tr-tour-dock">
            <button type="button" disabled={entrance.checking} onClick={() => {
              setMobileOpen(false);
              stopReveal();
              if (tour) tour.finish();
              else entrance.setTour(true);
            }}>
              <Compass size={19} aria-hidden />{tour ? <>End tour<X size={15} aria-hidden /></> : <>Replay tour<RotateCcw size={15} aria-hidden /></>}
            </button>
          </div>}
        </aside>
        {mobileOpen && <button aria-label="Dismiss menu" type="button" className="tr-shade" onClick={() => setMobileOpen(false)} />}
        <div className="tr-main" aria-busy={entrance.checking}>
          <main>{children}</main>
          <footer className="tr-program-footer"><TermsLink /></footer>
        </div>
        {wall && entrance.scene && !testing && <SeasonalEntrance season={entrance.scene} wall={wall}
          hushMusic={hushMusic} close={entrance.close} />}
        {canPreview && testing && <RevealPreview play={playReveal} stop={stopReveal} unavailable={unavailable}
          close={() => { stopReveal(); setTesting(false); }} />}
      </div>
    </RoomContext.Provider>
  );
}

export function TrophyShell({ sessionUser, children }: { sessionUser: SessionUser; children: ReactNode }) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080d21]" />}>
      <TrophyWallProvider key={sessionUser.id + "/" + sessionUser.role}>
        <TrophyAccount><TrophyShellChrome sessionUser={sessionUser}>{children}</TrophyShellChrome></TrophyAccount>
      </TrophyWallProvider>
    </Suspense>
  );
}
