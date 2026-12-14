"use client";

import { useState } from "react";
import { Crown, Flower2, Gamepad2, Music2, PartyPopper, Play, Shuffle } from "lucide-react";
import { REVEALS, SAMPLES, sampleReveal, styles, type RevealStyle, type Sample } from "@/lib/trophy/reveals";
import { AwardReveal, Modal } from "./sticker";

const icons = { gold: Crown, arcade: Gamepad2, bloom: Flower2, fiesta: PartyPopper };

export function RevealPreview({ play, stop, close, unavailable }: {
  play: (theme: RevealStyle | undefined, music: boolean) => RevealStyle;
  stop: () => void;
  close: () => void;
  unavailable: boolean;
}) {
  const [sample, setSample] = useState<Sample>("personal");
  const [music, setMusic] = useState(true);
  const [playing, setPlaying] = useState<{ theme: RevealStyle; take: number }>();
  function watch(style?: RevealStyle) {
    const theme = play(style, music);
    setPlaying({ theme, take: (playing?.take ?? 0) + 1 });
  }

  if (playing) return <AwardReveal key={playing.take} theme={playing.theme} items={sampleReveal(sample)}
    firm={sample === "firm"} close={close} preview={{
      replay: () => watch(playing.theme), shuffle: () => watch(),
      back: () => { stop(); setPlaying(undefined); }, unavailable,
    }} />;

  return (
    <Modal reveal close={close}>
      <div className="tr-preview-room">
        <p className="tr-label">Ramos James Law</p>
        <h2 id="tr-title">Preview reveals</h2>
        <p>Try a sample win as often as you like. No awards or claims will change.</p>
        <label className="tr-example">Sample win
          <select value={sample} onChange={e => setSample(e.target.value as Sample)}>
            {Object.entries(SAMPLES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label className="tr-preview-sound">
          <Music2 size={16} />Play preview music
          <input type="checkbox" checked={music} onChange={e => setMusic(e.target.checked)} />
        </label>
        {unavailable && <small role="status">Audio is unavailable in this browser.</small>}
        <div className="tr-choices">
          {styles.map(style => {
            const Icon = icons[style];
            return <button key={style} type="button" data-theme={style} onClick={() => watch(style)}>
              <Play size={12} fill="currentColor" aria-hidden />
              <Icon size={29} aria-hidden />
              <strong>{REVEALS[style].name}</strong>
              <small>{REVEALS[style].music}</small>
            </button>;
          })}
        </div>
        <button type="button" className="tr-gold" onClick={() => watch()}><Shuffle size={17} />Surprise me</button>
      </div>
    </Modal>
  );
}
