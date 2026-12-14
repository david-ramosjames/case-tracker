"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { surprise, type RevealStyle } from "@/lib/trophy/reveals";
import { fanfare } from "./reveal-music";

type Cue = "open" | "navigate";
type Playback = { context: AudioContext; stop: () => void };

// A short stack of bell partials. A separate gain envelope avoids clicks at
// either end and lets the room ambience continue beneath a trophy fanfare.
function note(context: AudioContext, destination: AudioNode, frequency: number,
  delay: number, duration: number, volume: number, attack = 0.015) {
  const at = context.currentTime + delay;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.frequency.value = frequency;
  oscillator.connect(gain).connect(destination);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(volume, at + attack);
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

function ambience(ctx: AudioContext) {
  const bed = ctx.createGain();
  bed.connect(ctx.destination);
  bed.gain.setValueAtTime(0, ctx.currentTime);
  bed.gain.linearRampToValueAtTime(1, ctx.currentTime + 1);
  // Soft filtered room tone and slowly overlapping chords. No remote audio or microphone.
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = (Math.random() - 0.5) * 0.07;
  const breeze = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 740;
  breeze.buffer = buffer;
  breeze.loop = true;
  breeze.connect(filter).connect(bed);
  breeze.start();
  const chords = [[196, 293.66, 392, 493.88], [164.81, 246.94, 392, 587.33],
    [130.81, 261.63, 329.63, 392], [146.83, 220, 369.99, 493.88]];
  let index = 0;
  function play() {
    const chord = chords[index++ % chords.length];
    chord.forEach((pitch, i) => note(ctx, bed, pitch, i * 0.19, 10, 0.013, 1.7));
    note(ctx, bed, chord[2] * 2, 2.5, 4.5, 0.005, 0.14);
  }
  play();
  const interval = window.setInterval(play, 6100);
  return () => {
    window.clearInterval(interval);
    bed.gain.cancelScheduledValues(ctx.currentTime);
    bed.gain.setTargetAtTime(0, ctx.currentTime, 0.07);
    breeze.stop(ctx.currentTime + 0.4);
    window.setTimeout(() => bed.disconnect(), 500);
  };
}

export function useRoomAudio() {
  const player = useRef<Playback | null>(null);
  const previous = useRef<RevealStyle | undefined>(undefined);
  const playing = useRef<(() => void) | undefined>(undefined);
  const [effects, setEffects] = useState(false);
  const [music, setMusic] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  const stopReveal = useCallback(() => {
    playing.current?.();
    playing.current = undefined;
  }, []);
  function prepareReveal() {
    // Resume within the original click before waiting for the server.
    if (effects) start();
  }
  function playReveal(choice?: RevealStyle, withMusic = effects) {
    stopReveal();
    const style = choice ?? surprise(previous.current);
    previous.current = style;
    if (withMusic) {
      const ctx = start()?.context;
      if (ctx) playing.current = fanfare(ctx, style);
    }
    return style;
  }
  function start() {
    try {
      if (!player.current) player.current = { context: new AudioContext(), stop: () => {} };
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
      current?.stop();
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
  function toggleMusic() {
    const audio = start();
    if (!audio) return;
    if (music) { audio.stop(); audio.stop = () => {}; }
    else audio.stop = ambience(audio.context);
    setMusic(!music);
  }
  return { sound, effects, music, toggleEffects, toggleMusic, unavailable, prepareReveal, playReveal, stopReveal };
}
