import type { RevealStyle } from "@/lib/trophy/reveals";

// Original short scores. Each step is an eighth note, pitches are MIDI note
// numbers, and the final chord is allowed to ring out over the landing.
type Score = {
  bpm: number;
  wave: OscillatorType;
  melody: number[];
  bass: number[];
  chord: number[];
  rhythm: number[];
};

const scores: Record<RevealStyle, Score> = {
  gold: {
    bpm: 148, wave: "triangle",
    melody: [62, 66, 69, 74, 0, 73, 74, 78, 81, 0, 78, 81, 86],
    bass: [38, 45, 43, 45, 38, 45, 38], chord: [50, 57, 66, 74],
    rhythm: [0, 3, 4, 6, 8, 10, 11, 11.5, 12],
  },
  arcade: {
    bpm: 173, wave: "square",
    melody: [64, 71, 76, 79, 78, 76, 71, 74, 76, 83, 79, 78, 76, 79, 83, 86, 88],
    bass: [40, 52, 36, 48, 43, 55, 38, 50, 40], chord: [52, 59, 67, 76],
    rhythm: [0, 2, 4, 6, 7, 8, 10, 11.5, 12, 14, 15, 16],
  },
  bloom: {
    bpm: 134, wave: "sine",
    melody: [76, 79, 83, 86, 0, 83, 81, 78, 74, 79, 83, 86, 91],
    bass: [48, 55, 52, 50, 57, 54, 43], chord: [55, 59, 67, 74],
    rhythm: [],
  },
  fiesta: {
    bpm: 158, wave: "triangle",
    melody: [69, 0, 73, 76, 78, 76, 73, 0, 74, 73, 71, 76, 0, 73, 76, 80, 81],
    bass: [45, 52, 42, 49, 38, 45, 40, 47, 45], chord: [57, 61, 64, 69],
    rhythm: [0, 1.5, 3, 4, 5.5, 7, 8, 9.5, 10, 12, 13.5, 15, 16],
  },
};

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

export function fanfare(ctx: AudioContext, style: RevealStyle) {
  const score = scores[style];
  const beat = 30 / score.bpm;
  const start = ctx.currentTime + 0.018;
  const mix = ctx.createGain();
  mix.gain.value = 0.72;
  mix.connect(ctx.destination);
  function voice(frequency: number, step: number, length: number, volume: number,
    wave: OscillatorType = "sine", fall = false) {
    const when = start + step * beat;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = wave;
    oscillator.frequency.setValueAtTime(frequency, when);
    if (fall) oscillator.frequency.exponentialRampToValueAtTime(frequency * .32, when + length);
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(volume, when + .008);
    if (style === "gold" && !fall && wave === "triangle") {
      gain.gain.linearRampToValueAtTime(volume * .66, when + Math.min(.105, length * .25));
    }
    gain.gain.exponentialRampToValueAtTime(.0001, when + length);
    oscillator.connect(gain).connect(mix);
    oscillator.start(when);
    oscillator.stop(when + length + .01);
  }
  const end = score.melody.length - 1;
  score.melody.forEach((pitch, i) => {
    if (!pitch) return;
    const time = style === "fiesta" && i % 2 ? i + .19 : i;
    const length = i === end ? 1.2 : style === "bloom" ? .96 : style === "arcade" ? .24 : .46;
    voice(hz(pitch), time, length, style === "arcade" ? .049 : .125, score.wave);
    if (style === "bloom" || style === "gold") voice(hz(pitch) * 2.006, time, length * .72, .028);
    if (style === "gold") voice(hz(pitch) * .5, time, length, .032, "sawtooth");
    if (style === "fiesta" && i % 3 === 0) voice(hz(pitch - 7), time, .28, .065, "triangle");
  });
  score.bass.forEach((pitch, i) => voice(hz(pitch), i * 2, .5, .105, "triangle"));
  score.rhythm.forEach((at, i) => {
    const kick = at % 4 === 0;
    voice(kick ? 165 : i % 2 ? 560 : 330, at, kick ? .19 : .09, kick ? .12 : .057, "sine", true);
  });
  if (style === "fiesta") {
    // Offbeat muted chords and short, high-passed shaker strokes.
    const strokes = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .09), ctx.sampleRate);
    const noise = strokes.getChannelData(0);
    for (let i = 0; i < noise.length; i++) noise[i] = (Math.random() * 2 - 1) * (1 - i / noise.length) ** 4;
    const shaker = ctx.createBiquadFilter();
    shaker.type = "highpass";
    shaker.frequency.value = 5400;
    shaker.connect(mix);
    for (let step = 0; step < end; step++) {
      const source = ctx.createBufferSource();
      source.buffer = strokes;
      const accent = ctx.createGain();
      accent.gain.value = step % 2 ? .061 : .026;
      source.connect(accent).connect(shaker);
      source.start(start + (step + .5) * beat);
    }
    [[57, 61, 64], [54, 57, 61], [54, 57, 62], [56, 59, 64]].forEach((chord, i) =>
      chord.forEach(pitch => voice(hz(pitch), i * 4 + 1.5, .29, .035, "triangle")));
  }
  score.chord.forEach((pitch, i) => voice(hz(pitch), end + i * .065, 1.55, .065, "triangle"));
  return {
    // Bring the room score back as the last chord dies away.
    releaseAt: start + end * beat + .8,
    stop() {
      mix.gain.setTargetAtTime(0, ctx.currentTime, .015);
      window.setTimeout(() => mix.disconnect(), 100);
    },
  };
}
