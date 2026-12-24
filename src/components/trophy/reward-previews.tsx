import { useId } from "react";
import type { StoreItem } from "@/lib/trophy/bank";

// These illustrations have no SKU or price. Listing a matching reward replaces its preview.
const rewards = [
  { name: "A day off", art: "day" },
  { name: "Gift card", art: "gift" },
  { name: "Three-day vacation", art: "island" },
  { name: "Cookie treat", art: "cookies" },
  { name: "Ramos James Law swag", art: "swag" },
] as const;

type Art = typeof rewards[number]["art"];

function Artwork({ art }: { art: Art }) {
  const id = useId().replaceAll(":", "");
  const paint = (color: string) => "url(#" + id + color + ")";
  const gold = paint("gold");
  const blue = paint("blue");
  const pink = paint("pink");
  const palettes = {
    gold: ["#fff8bd", "#ffca54", "#c06518"],
    blue: ["#93b9ff", "#374f9d", "#152151"],
    pink: ["#ffb3c4", "#dc436b", "#7c1443"],
    leaf: ["#d0f889", "#2cd797", "#087b76"],
    cookie: ["#ffe8a9", "#f8b14c", "#c16224"],
  };
  return <svg viewBox="0 0 160 132" className="tb-prize" aria-hidden="true">
    <defs>
      {Object.entries(palettes).map(([key, stops]) => <linearGradient key={key} id={id + key} x2=".38" y2="1">
        {stops.map((color, i) => <stop key={color} offset={i / 2} stopColor={color} />)}
      </linearGradient>)}
    </defs>
    <g strokeLinejoin="round" strokeLinecap="round">
      {art === "day" && <g transform="rotate(-9 80 65)">
        <rect x="32" y="28" width="98" height="90" rx="14" fill="#753924" stroke="#ffce75" strokeWidth="2" />
        <rect x="29" y="23" width="100" height="90" rx="13" fill={gold} />
        <rect x="34" y="28" width="90" height="79" rx="10" fill="#fff6e0" />
        <path d="M32 51V36Q32 25 43 25H115Q126 25 126 36V51Z" fill={pink} />
        {[52, 106].map(x => <g key={x}><circle cx={x} cy="38" r="7" fill="#811d45" />
          <rect x={x - 4} y="14" width="8" height="25" rx="4" fill={gold} stroke="#ffe8a6" /></g>)}
        <circle cx="79" cy="79" r="13" fill={gold} />
        {Array.from({ length: 8 }, (_, i) => <path key={i} d="M79 61V57" transform={"rotate(" + i * 45 + " 79 79)"} stroke="#ed8c23" strokeWidth="4" />)}
      </g>}
      {art === "gift" && <g transform="rotate(-13 80 68)">
        <rect x="23" y="36" width="116" height="76" rx="11" fill="#80301a" stroke="#ffc064" strokeWidth="2" />
        <rect x="20" y="31" width="118" height="76" rx="11" fill={pink} stroke={gold} strokeWidth="4" />
        <rect x="27" y="38" width="104" height="62" rx="6" fill="none" stroke="#ffdb8e" />
        <path d="M23 65H135M65 33V105" stroke={gold} strokeWidth="12" />
        <path d="M65 65L44 86L57 84L59 94L67 70L78 91L81 82L91 83Z" fill={gold} />
        <path d="M65 65C54 24 15 52 43 62Q49 65 65 65C102 67 95 36 78 47Q70 51 65 65Z" fill="#c36520" stroke={gold} strokeWidth="7" />
        <circle cx="65" cy="65" r="8" fill={gold} stroke="#fff2bd" />
        <path d="M110 73L113 81L121 84L113 87L110 95L107 87L99 84L107 81Z" fill="#fff2be" />
      </g>}
      {art === "island" && <>
        <circle cx="115" cy="48" r="23" fill={gold} />
        <ellipse cx="80" cy="106" rx="66" ry="15" fill="#118daa" stroke="#6cebe0" strokeWidth="2" />
        <path d="M25 105Q37 84 79 84Q124 85 137 105Q82 122 25 105Z" fill={gold} stroke="#ffedae" strokeWidth="2" />
        <path d="M72 96Q48 75 61 41Q55 73 88 96Z" fill="#aa521d" stroke="#ffb963" strokeWidth="3" />
        <path d="M60 41Q40 10 12 46Q35 36 54 44Q21 39 29 78Q42 52 60 47Q76 49 88 71Q95 43 67 41Q84 30 105 38Q93 12 62 37Q68 15 47 9Q58 26 60 41Z" fill={paint("leaf")} stroke="#80eed4" strokeWidth="1.3" />
        <circle cx="56" cy="48" r="6" fill="#9c4721" /><circle cx="66" cy="47" r="6" fill="#d9782f" />
        <path d="M102 98L111 70" stroke="#a44925" strokeWidth="4" />
        <path d="M85 69Q119 44 132 84Z" fill={pink} stroke="#ffddbd" strokeWidth="2" />
        <path d="M102 74Q106 61 115 62L117 79Z" fill="#fff4cd" />
      </>}
      {art === "cookies" && <>
        {[0, 1].map(i => <g key={i} transform={i ? "translate(96 66) rotate(20)" : "translate(62 86) rotate(-18) scale(1 .65)"}>
          <circle cy="6" r="45" fill="#9b471d" stroke="#e48536" strokeWidth="2" />
          <circle r="45" fill={paint("cookie")} stroke="#ffd988" strokeWidth="2" />
          <circle r="39" fill="none" stroke="#bd631b" strokeOpacity=".6" strokeWidth="2" strokeDasharray="2 7" />
          {[[1,-29],[-21,-16],[22,-13],[-6,2],[20,14],[-24,14],[-4,29]].map(([x,y],j) =>
            <path key={j} transform={"translate(" + x + " " + y + ") rotate(" + j * 53 + ")"}
              d="M-7 1L-3-6L5-5L7 2L2 7L-5 6Z" fill="#67301e" stroke="#9d5123" strokeWidth="2" />)}
        </g>)}
      </>}
      {art === "swag" && <g transform="rotate(-6 80 67)">
        <path d="M27 87Q20 25 78 23Q126 22 129 88L83 98Z" fill={blue} stroke="#b0bcff" strokeWidth="2" />
        <path d="M80 23Q48 40 56 85M80 23Q111 32 108 89" fill="none" stroke="#cbd3ff" strokeOpacity=".55" strokeDasharray="3 3" />
        <ellipse cx="78" cy="22" rx="8" ry="4" fill={gold} />
        <path d="M26 84Q65 72 114 87L144 102Q104 131 59 102L26 92Z" fill={blue} stroke={gold} strokeWidth="3" />
        <path d="M60 93Q100 117 133 102" fill="none" stroke="#96a4e9" strokeDasharray="3 3" />
        <text x="84" y="68" textAnchor="middle" fontFamily="Georgia,serif" fontSize="24" fontWeight="bold" fill="#ffe3a0">RJL</text>
      </g>}
    </g>
  </svg>;
}

export function RewardPreviews({ listed }: { listed: StoreItem[] }) {
  const names = new Set(listed.map(item => item.name.trim().toLowerCase()));
  const previews = rewards.filter(reward => !names.has(reward.name.toLowerCase()));
  if (!previews.length) return null;
  return <section className="tb-coming" aria-labelledby="tb-previews">
    <h2 id="tb-previews">Coming soon</h2>
    <p>These rewards are previews. Point prices and redemption will be available later.</p>
    <ul>{previews.map(({ name, art }) => <li className="tb-panel" data-art={art} key={art}>
      <div><Artwork art={art} /></div>
      <h3>{name}</h3>
    </li>)}</ul>
  </section>;
}
