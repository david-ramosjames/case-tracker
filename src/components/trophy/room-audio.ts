"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { surprise, type RevealStyle } from "@/lib/trophy/reveals";
import { createBackgroundMusic } from "./background-music";
import { fanfare } from "./reveal-music";

type Cue = "open" | "navigate";
type Playback = { context: AudioContext; score: ReturnType<typeof createBackgroundMusic> };

// A short bell sound for buttons and trophy details.
function note(context: AudioContext, destination: AudioNode, frequency: number,
  delay: number, duration: number, volume: number) {
  const at = context.currentTime + delay;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = frequency;
  oscillator.connect(gain).connect(destination);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + .015);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  oscillator.start(at);
  oscillator.stop(at + duration + 0.01);
}

function ring(ctx: AudioContext, cue: Cue) {
  const pitches = cue === "open" ? [659.25, 987.77] : [523.25];
  pitches.forEach((pitch, i) => {
    note(ctx, ctx.destination, pitch, .055 * i, .26, .043);
    note(ctx, ctx.destination, pitch * 2.004, .055 * i, .18, .009);
  });
}

export function useRoomAudio() {
  const player = useRef<Playback | null>(null);
  const previous = useRef<RevealStyle | undefined>(undefined);
  const playing = useRef<(() => void) | undefined>(undefined);
  const [effects, setEffects] = useState(false);
  const [musicState, setMusicState] = useState<"off" | "loading" | "playing" | "error">("off");
  const music = musicState === "loading" || musicState === "playing";
  const [volume, setVolume] = useState(60);
  const [unavailable, setUnavailable] = useState(false);

  const stopReveal = useCallback(() => {
    playing.current?.();
    playing.current = undefined;
  }, []);
  const hushMusic = useCallback(() => player.current?.score.hush(), []);

  function prepareReveal() {
    // Resume within the original click before waiting for the server.
    if (effects) start();
  }
  function playReveal(withMusic = effects) {
    stopReveal();
    const style = surprise(previous.current);
    previous.current = style;
    if (withMusic) {
      const audio = start();
      if (audio) {
        const cue = fanfare(audio.context, style);
        audio.score.softenUntil(cue.releaseAt);
        playing.current = () => {
          cue.stop();
          audio.score.restore();
        };
      }
    }
    return style;
  }
  function start() {
    try {
      if (!player.current) {
        const context = new AudioContext();
        player.current = { context, score: createBackgroundMusic(context) };
      }
      const ctx = player.current.context;
      if (ctx.state === "suspended") void ctx.resume().catch(() => setUnavailable(true));
      return player.current;
    } catch { setUnavailable(true); }
  }
  useEffect(() => {
    function visibility() {
      const ctx = player.current?.context;
      if (!ctx || ctx.state === "closed") return;
      if (document.hidden) void ctx.suspend().catch(() => {});
      else void ctx.resume().catch(() => {});
    }
    document.addEventListener("visibilitychange", visibility);
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      stopReveal();
      const current = player.current;
      current?.score.stop();
      void current?.context.close().catch(() => {});
      player.current = null;
    };
  }, [stopReveal]);
  function sound(cue: Cue) {
    const ctx = effects && start()?.context;
    if (ctx) ring(ctx, cue);
  }
  function toggleEffects() {
    const audio = start();
    if (!audio) return;
    if (!effects) ring(audio.context, "open");
    else stopReveal();
    setEffects(!effects);
  }
  async function toggleMusic() {
    const audio = start();
    if (!audio) return;
    if (music) {
      audio.score.stop();
      setMusicState("off");
      return;
    }
    setMusicState("loading");
    try {
      if (await audio.score.play(volume)) setMusicState("playing");
    } catch {
      setMusicState("error");
    }
  }
  function changeVolume(percent: number) {
    setVolume(percent);
    player.current?.score.setVolume(percent);
  }
  return {
    sound, effects, music, musicState, volume, changeVolume, toggleEffects, toggleMusic,
    unavailable, prepareReveal, playReveal, stopReveal, hushMusic,
  };
}
