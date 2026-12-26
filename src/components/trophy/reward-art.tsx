import { useId } from "react";
import type { RewardPreview } from "@/lib/trophy/reward-shelves";

export function RewardArt({ art, amount }: Pick<RewardPreview, "art" | "amount">) {
  const id = useId().replaceAll(":", "");
  const paint = (color: string) => "url(#" + id + color + ")";
  const gold = paint("gold");
  const blue = paint("blue");
  const pink = paint("pink");
  const leaf = paint("leaf");
  const silver = paint("silver");
  const violet = paint("violet");
  const palettes = {
    gold: ["#fff8bd", "#ffca54", "#c06518"],
    blue: ["#93b9ff", "#374f9d", "#152151"],
    pink: ["#ffb3c4", "#dc436b", "#7c1443"],
    leaf: ["#d0f889", "#2cd797", "#087b76"],
    silver: ["#ffffff", "#c3e7ff", "#586a9e"],
    violet: ["#f0c7ff", "#966aee", "#45287e"],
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
      {art === "gift" && <g transform="rotate(-10 80 68)">
        <rect x="23" y="36" width="116" height="76" rx="11" fill="#80301a" stroke="#ffc064" strokeWidth="2" />
        <rect x="20" y="31" width="118" height="76" rx="11" fill={amount === 25 ? blue : amount === 50 ? violet : pink} stroke={gold} strokeWidth="4" />
        <rect x="27" y="38" width="104" height="62" rx="6" fill="none" stroke="#ffdb8e" />
        <path d="M42 33V105" stroke={gold} strokeWidth="12" />
        <path d="M42 52L23 77L37 73L38 83L44 61L53 79L55 71L64 72Z" fill={gold} />
        <path d="M42 52C35 21 1 33 20 48Q28 53 42 52C76 55 73 26 56 35Q48 38 42 52Z" fill="#ac481a" stroke={gold} strokeWidth="6" />
        <circle cx="42" cy="52" r="7" fill={gold} stroke="#fff2bd" />
        <text x="94" y="81" textAnchor="middle" fontWeight="900" fontSize={amount === 100 ? 28 : 34}
          fill="#fff8ce" stroke="#4c193961" strokeWidth="3" paintOrder="stroke">${amount}</text>
      </g>}
      {art === "coffee" && <>
        <ellipse cx="80" cy="107" rx="61" ry="14" fill={gold} stroke="#ffebae" strokeWidth="2" />
        <ellipse cx="80" cy="105" rx="53" ry="9" fill="#774527" />
        <path d="M111 53C154 42 151 90 106 88" stroke={gold} strokeWidth="10" fill="none" />
        <path d="M29 47Q32 111 73 110Q114 111 117 47Z" fill={silver} stroke="#fff7cf" strokeWidth="3" />
        <ellipse cx="73" cy="47" rx="44" ry="12" fill="#682b18" stroke={gold} strokeWidth="4" />
        <path d="M51 46Q60 34 74 45Q94 34 97 45Q97 51 74 54Q54 51 51 46" fill="#ffe2b4" />
        <path d="M58 26C67 21 51 16 61 9M78 26C88 19 73 13 80 6M94 27Q102 22 95 17" fill="none" stroke="#fffbdfbf" strokeWidth="4" />
        <path d="M72 94C37 74 65 59 72 74C84 58 104 75 72 94Z" fill={pink} />
      </>}
      {art === "car" && <>
        {[27,103].map(x => <rect key={x} x={x} y="86" width="30" height="30" rx="7" fill="#11172f" stroke="#8191bb" strokeWidth="3" />)}
        <path d="M20 87V76Q20 64 34 60L46 32Q50 25 79 24Q111 25 115 32L126 60Q140 65 140 76V90Q140 104 125 104H35Q20 104 20 87Z" fill={blue} stroke="#cde1ff" strokeWidth="2" />
        <path d="M43 57L53 34Q79 29 107 34L117 57Z" fill="#142543" stroke="#8bc3fa" strokeWidth="3" />
        <path d="M59 54L76 35M71 54L87 35" stroke="#b5ebff8a" strokeWidth="4" />
        <path d="M58 80H102L95 95H65Z" fill="#111b38" stroke={gold} strokeWidth="3" />
        {[41,119].map(x => <ellipse key={x} cx={x} cy="76" rx="12" ry="8" fill="#fffbd7" stroke={gold} strokeWidth="3" />)}
        {[[24,40,11],[135,42,8],[35,19,5],[148,26,4]].map(([cx,cy,r]) => <circle key={cx} cx={cx} cy={cy} r={r} fill={silver} stroke="#d4fcff" />)}
        <path d="M119 5L123 17L135 21L123 25L119 37L115 25L103 21L115 17Z" fill="#fff8ad" />
      </>}
      {art === "clock" && <g transform="rotate(10 80 68)">
        <path d="M46 102L38 116M114 102L122 116M80 19V11" stroke={gold} strokeWidth="10" />
        <path d="M22 36Q21 2 56 14ZM104 14Q139 2 138 36Z" fill={pink} stroke="#ffb993" strokeWidth="3" />
        <circle cx="80" cy="68" r="51" fill={gold} stroke="#ffecbf" strokeWidth="2" />
        <circle cx="80" cy="68" r="42" fill={blue} stroke="#733524" strokeWidth="3" />
        {Array.from({ length: 12 }, (_, i) => <path key={i} d="M80 32V36" transform={"rotate(" + i * 30 + " 80 68)"} stroke="#fff4c2" strokeWidth="3" />)}
        <path d="M80 43V68L101 56" stroke="#ffe295" strokeWidth="7" fill="none" />
        <circle cx="80" cy="68" r="6" fill={gold} />
      </g>}
      {art === "spa" && <>
        <path d="M22 84Q20 41 45 40Q60 70 22 84M102 82Q108 42 142 37Q144 75 102 82" fill={leaf} />
        <ellipse cx="78" cy="104" rx="50" ry="16" fill={blue} stroke="#789ae3" strokeWidth="2" />
        <ellipse cx="82" cy="83" rx="42" ry="16" fill={silver} stroke="#f2f9ff" strokeWidth="2" />
        <ellipse cx="74" cy="62" rx="30" ry="13" fill={blue} />
        <path d="M75 61Q37 57 38 24Q72 24 75 61Q78 24 112 24Q113 57 75 61Z" fill={pink} stroke="#ffc3dc" strokeWidth="2" />
        <path d="M75 59Q48 35 75 8Q102 35 75 59Z" fill={violet} stroke="#f1cffa" strokeWidth="2" />
        <ellipse cx="75" cy="58" rx="11" ry="6" fill={gold} />
      </>}
      {art === "dinner" && <>
        <ellipse cx="79" cy="73" rx="48" ry="48" fill={gold} />
        <circle cx="79" cy="68" r="46" fill={silver} stroke="#fff5c1" strokeWidth="3" />
        <circle cx="79" cy="68" r="34" fill="#f8fbff" stroke={gold} strokeWidth="3" />
        <path d="M79 90C35 63 66 39 79 57C94 37 122 64 79 90Z" fill={pink} />
        <path d="M14 29V49Q21 61 28 49V29M21 29V109M139 108V27Q124 43 132 68H139" fill="none" stroke={gold} strokeWidth="5" />
        <path d="M108 6L112 20L125 24L112 28L108 42L104 28L91 24L104 20Z" fill="#fff1a4" />
      </>}
      {art === "house" && <>
        <path d="M39 51H121V112H39Z" fill={silver} stroke="#e7faff" strokeWidth="3" />
        <path d="M20 62L80 13L140 62L130 74L80 34L30 74Z" fill={pink} stroke="#ffcf90" strokeWidth="3" />
        <rect x="52" y="72" width="29" height="41" rx="4" fill={blue} stroke={gold} strokeWidth="3" />
        <circle cx="74" cy="93" r="3" fill="#ffe48e" />
        <path d="M94 71H112V92H94Z" fill={gold} stroke="#fff9d8" strokeWidth="3" />
        <path d="M124 3L129 20L145 25L129 29L124 47L119 29L103 25L119 20ZM29 17L32 25L41 28L32 31L29 40L26 31L17 28L26 25Z" fill="#fff3a9" />
      </>}
      {art === "tickets" && <>
        {[0,1].map(i => <g key={i} transform={i ? "rotate(-15 80 77)" : "rotate(14 80 41) translate(0 -19)"}>
          <path d="M24 45H136V65A11 11 0 0 0 136 87V106H24V87A11 11 0 0 0 24 65Z" fill={i ? violet : pink} stroke={gold} strokeWidth="4" />
          <path d="M103 47V104" stroke="#ffecb4" strokeWidth="3" strokeDasharray="4 6" />
          <path d="M67 55L73 69L89 70L77 81L80 96L67 88L53 96L56 81L45 70L61 69Z" fill={gold} stroke="#fff3c1" strokeWidth="2" />
        </g>)}
      </>}
      {art === "volunteer" && <>
        <path d="M80 81C-15 28 60 -10 80 31C108 -13 170 34 80 81Z" fill={pink} stroke="#ffcba0" strokeWidth="3" />
        <path d="M53 38Q54 26 64 28" fill="none" stroke="#ffd9de" strokeWidth="5" />
        <path d="M19 64L41 77L70 88L82 104L119 68Q135 57 141 66Q142 77 130 89L103 113H52Q37 112 15 78Z" fill={gold} stroke="#fff3bd" strokeWidth="3" />
        <path d="M19 64Q25 57 35 64L74 91L98 87Q111 88 108 99L80 110H44L15 78Z" fill={leaf} stroke="#aeffda" strokeWidth="3" />
      </>}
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
