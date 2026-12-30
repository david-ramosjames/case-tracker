"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Eye, Star } from "lucide-react";
import type { StoreItem } from "@/lib/trophy/bank";
import { previewName, rewardShelves, type RewardPreview, type RewardShelf } from "@/lib/trophy/reward-shelves";
import { Modal } from "./sticker";
import { RewardArt } from "./reward-art";
import { TermsLink } from "./terms-link";

function Prize({ item }: { item: RewardPreview }) {
  return <span className="tb-plinth" aria-hidden><RewardArt art={item.art} amount={item.amount} /></span>;
}

function RewardDetail({ item, shelf }: { item: RewardPreview; shelf: RewardShelf }) {
  const [selected, select] = useState(0);
  return <div className="tb-reward-detail" data-rank={shelf.rank}>
    <p className="tr-label">{shelf.name} · Preview</p>
    <Prize item={item} />
    <h2 id="tr-title">{previewName(item)}</h2>
    <p>{item.detail}</p>
    {item.options && <>
      <div role="group" aria-label="Preview options" className="tb-choices">
        {item.options.map(({ label }, i) => <button key={label} type="button" aria-pressed={selected === i}
          onClick={() => select(i)}>{label}</button>)}
      </div>
      <p className="tb-option" aria-live="polite">{item.options[selected].detail}</p>
    </>}
    <p className="tb-preview-note">{item.limitPending ? "Spending limit and point price pending." : "Point price pending."} This reward isn’t available to redeem yet.</p>
    <TermsLink separate />
  </div>;
}

export function RewardPreviews({ listed }: { listed: StoreItem[] }) {
  const shelves = rewardShelves(listed);
  const [active, setActive] = useState<string>();
  const gallery = shelves.flatMap(shelf => shelf.rewards.map(item => ({ item, shelf })));
  const index = gallery.findIndex(({ item }) => previewName(item) === active);
  const current = gallery[index];
  if (!gallery.length) return null;

  function step(delta: number) {
    const next = (index + delta + gallery.length) % gallery.length;
    setActive(previewName(gallery[next].item));
  }

  return <section className="tb-coming" aria-label="Upcoming rewards">
    <div className="tb-preview-intro">
      <span><Eye size={16} aria-hidden />Preview only</span>
      <p>Select a reward to explore it. Point prices are coming soon.</p>
    </div>
    {shelves.map(shelf => <section key={shelf.name} className="tb-shelf" data-rank={shelf.rank} aria-label={shelf.name}>
      <h2>
        <span className="tb-stars" aria-hidden>{Array.from({ length: shelf.rank }, (_, i) =>
          <Star key={i} size={16} fill="currentColor" />)}</span>
        {shelf.name}
      </h2>
      <ul>{shelf.rewards.map(item => <li key={item.art}>
        <button type="button" className="tb-preview-item" data-art={item.art} aria-haspopup="dialog"
          aria-label={previewName(item)} onClick={() => setActive(previewName(item))}>
          <Prize item={item} />
          <span className="tb-prize-name">{item.name}</span>
        </button>
      </li>)}</ul>
    </section>)}
    {current && <Modal close={() => setActive(undefined)}>
      <RewardDetail key={active} {...current} />
      {gallery.length > 1 && <div className="tb-preview-nav">
        <button type="button" className="tb-link" onClick={() => step(-1)}><ChevronLeft size={18} />Previous</button>
        <span aria-live="polite">{index + 1} of {gallery.length}</span>
        <button type="button" className="tb-link" onClick={() => step(1)}>Next<ChevronRight size={18} /></button>
      </div>}
    </Modal>}
  </section>;
}
