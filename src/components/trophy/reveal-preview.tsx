"use client";

import { useState } from "react";
import { Music2, Play } from "lucide-react";
import { SAMPLES, sampleReveal, type RevealStyle, type Sample } from "@/lib/trophy/reveals";
import { figure, streakTier } from "@/lib/trophy/showcase";
import { AwardReveal, Figurine, Modal } from "./sticker";

const examples = (Object.keys(SAMPLES) as Sample[]).map(sample => ({
  sample, items: sampleReveal(sample), labels: SAMPLES[sample],
}));
type Example = typeof examples[number];

export function RevealPreview({ play, stop, close, unavailable }: {
  play: (music: boolean) => RevealStyle;
  stop: () => void;
  close: () => void;
  unavailable: boolean;
}) {
  const [music, setMusic] = useState(true);
  const [playing, setPlaying] = useState<{ theme: RevealStyle; example: Example }>();
  function watch(example: Example) {
    setPlaying({ theme: play(music), example });
  }

  if (playing) return <AwardReveal key={playing.theme} theme={playing.theme} items={playing.example.items}
    firm={playing.example.sample === "firm"} close={close} preview={{
      shuffle: () => watch(playing.example),
      back: () => { stop(); setPlaying(undefined); }, unavailable,
    }} />;

  return (
    <Modal reveal close={close}>
      <div className="tr-preview-room">
        <p className="tr-label">Ramos James Law</p>
        <h2 id="tr-title">Preview reveals</h2>
        <p>Pick a sample win for a surprise celebration. You can play as often as you like without claiming real awards.</p>
        <label className="tr-preview-sound">
          <Music2 size={16} />Play preview music
          <input type="checkbox" checked={music} onChange={e => setMusic(e.target.checked)} />
        </label>
        {unavailable && <small role="status">Audio is unavailable in this browser.</small>}
        <div className="tr-examples">
          {examples.map(example => <button key={example.sample} type="button" onClick={() => watch(example)}>
            <span className="tr-example-art">
              {example.items.map(item => <Figurine key={item.def.id} index={figure(item)} tier={streakTier(item, "reveal")} />)}
            </span>
            <span><strong>{example.labels[0]}</strong><small>{example.labels[1]}</small></span>
            <Play size={16} fill="currentColor" aria-hidden />
          </button>)}
        </div>
      </div>
    </Modal>
  );
}
