/* ============================================================
   HERO SCENES (Light Theme Fallback)
   Four bright, airy SVG scenes aligned to the right side of the
   1600×900 hero frame so the left third stays calm for dark
   headline text. Real photography in public/landing/ renders
   over these scenes; if an image fails to load, these keep the
   light-theme look intact.
============================================================ */

function Frame({ children }) {
  return (
    <svg
      viewBox="0 0 1600 900"
      preserveAspectRatio="xMidYMid slice"
      className="h-full w-full"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  );
}

const MEMBER_COLORS = ["#10B981", "#84CC16", "#059669", "#34D399", "#F59E0B", "#14B8A6", "#22C55E", "#FBBF24"];
const CX = 1160;
const CY = 450;
const MEMBERS = MEMBER_COLORS.map((color, k) => {
  const a = (k * 45 - 90) * (Math.PI / 180);
  return { color, x: CX + 290 * Math.cos(a), y: CY + 290 * Math.sin(a) };
});

/* 1 — Chama: a circle of members around the shared pot on a sunlit mint canvas. */
export function SceneChama() {
  return (
    <Frame>
      <defs>
        <radialGradient id="s1bg" cx="72%" cy="50%" r="75%">
          <stop offset="0" stopColor="#DCFCE7" />
          <stop offset="0.55" stopColor="#ECFDF5" />
          <stop offset="1" stopColor="#F7FBF6" />
        </radialGradient>
        <radialGradient id="s1pot">
          <stop offset="0" stopColor="#FDE68A" stopOpacity="0.85" />
          <stop offset="1" stopColor="#F59E0B" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#s1bg)" />

      {[150, 240, 340, 450, 570].map((r, i) => (
        <circle
          key={r}
          cx={CX}
          cy={CY}
          r={r}
          fill="none"
          stroke="#0A7A1E"
          strokeOpacity={0.08 + (i % 3) * 0.03}
          strokeWidth="2"
          strokeDasharray={i % 2 ? "3 12" : undefined}
        />
      ))}

      {MEMBERS.map((m, i) => (
        <line
          key={`l${i}`}
          x1={m.x}
          y1={m.y}
          x2={CX}
          y2={CY}
          stroke="#10B981"
          strokeOpacity="0.35"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray="2 16"
        />
      ))}

      <circle cx={CX} cy={CY} r="175" fill="#FFFFFF" fillOpacity="0.75" stroke="#10B981" strokeOpacity="0.3" strokeWidth="2" />
      <circle cx={CX} cy={CY} r="130" fill="url(#s1pot)" />
      {[3, 2, 1, 0].map((k) => (
        <g key={k}>
          <rect x={CX - 46} y={CY + 12 - k * 15} width="92" height="15" fill="#D97706" />
          <ellipse cx={CX} cy={CY + 27 - k * 15} rx="46" ry="15" fill="#D97706" />
          <ellipse cx={CX} cy={CY + 12 - k * 15} rx="46" ry="15" fill="#FBBF24" stroke="#B45309" strokeWidth="2" />
        </g>
      ))}

      {MEMBERS.map((m, i) => (
        <g key={i} transform={`translate(${m.x} ${m.y})`}>
          <circle r="56" fill={m.color} opacity="0.14" />
          <circle r="42" fill={m.color} opacity="0.9" />
          <ellipse cx="0" cy="20" rx="24" ry="12" fill="#FFFFFF" opacity="0.45" />
          <circle cx="0" cy="-7" r="15" fill="#FFFFFF" opacity="0.55" />
        </g>
      ))}
    </Frame>
  );
}

/* 2 — Collections: an STK prompt on a phone, payments flowing to a bright ledger. */
export function SceneCollections() {
  const flows = [
    ["M 460 720 C 660 720 760 560 1040 560", "#10B981"],
    ["M 440 520 C 660 520 780 430 1050 450", "#84CC16"],
    ["M 480 320 C 680 320 800 410 1050 380", "#14B8A6"],
  ];
  return (
    <Frame>
      <defs>
        <radialGradient id="s2bg" cx="72%" cy="50%" r="80%">
          <stop offset="0" stopColor="#D1FAE5" />
          <stop offset="0.55" stopColor="#ECFDF5" />
          <stop offset="1" stopColor="#F7FBF6" />
        </radialGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#s2bg)" />

      {[200, 320, 440].map((r) => (
        <circle key={r} cx="1220" cy="450" r={r} fill="none" stroke="#10B981" strokeOpacity="0.1" strokeWidth="2" />
      ))}

      {flows.map(([d, c], i) => (
        <g key={i}>
          <path d={d} fill="none" stroke={c} strokeOpacity="0.16" strokeWidth="10" strokeLinecap="round" />
          <path d={d} fill="none" stroke={c} strokeOpacity="0.55" strokeWidth="4" strokeLinecap="round" strokeDasharray="2 24" />
        </g>
      ))}

      <g transform="rotate(8 1420 440)">
        <rect x="1250" y="210" width="320" height="440" rx="26" fill="#FFFFFF" stroke="#10B981" strokeOpacity="0.25" strokeWidth="2" />
        <rect x="1282" y="248" width="120" height="14" rx="7" fill="#10B981" opacity="0.4" />
        {[0, 1, 2, 3, 4, 5].map((r) => (
          <g key={r}>
            <rect x="1282" y={294 + r * 54} width={140 + (r % 3) * 26} height="12" rx="6" fill="#04331F" opacity="0.12" />
            <rect x="1480" y={294 + r * 54} width="58" height="12" rx="6" fill={r % 2 ? "#F59E0B" : "#10B981"} opacity="0.5" />
          </g>
        ))}
      </g>

      <g transform="translate(1050 130) rotate(-6 140 310)">
        <rect width="280" height="580" rx="44" fill="#0F172A" stroke="#CBD5E1" strokeWidth="4" />
        <rect x="14" y="14" width="252" height="552" rx="32" fill="#F8FAFC" />
        <rect x="34" y="100" width="212" height="250" rx="20" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="2" />
        <rect x="54" y="286" width="172" height="36" rx="18" fill="#16A34A" />
      </g>
    </Frame>
  );
}

/* 3 — Business: a bright sunlit shopfront. */
const BOXES = [
  [930, 458, 46, 32, "#10B981"], [986, 450, 40, 40, "#F59E0B"], [1036, 462, 52, 28, "#34D399"], [1098, 454, 40, 36, "#84CC16"], [1148, 460, 56, 30, "#FBBF24"],
  [932, 538, 56, 32, "#14B8A6"], [998, 530, 40, 40, "#10B981"], [1048, 540, 50, 30, "#FB923C"], [1108, 532, 44, 38, "#F59E0B"], [1162, 542, 48, 28, "#22C55E"],
];

export function SceneBusiness() {
  return (
    <Frame>
      <defs>
        <linearGradient id="s3bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#F7FBF6" />
          <stop offset="0.6" stopColor="#FEF9E7" />
          <stop offset="1" stopColor="#EAF6E8" />
        </linearGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#s3bg)" />
      <rect y="760" width="1600" height="140" fill="#E2EFE0" />

      <rect x="870" y="300" width="620" height="460" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="2" />
      {Array.from({ length: 10 }).map((_, i) => {
        const c = i % 2 ? "#059669" : "#D1FAE5";
        return (
          <g key={i}>
            <rect x={860 + i * 64} y="300" width="64" height="62" fill={c} />
            <circle cx={892 + i * 64} cy="362" r="32" fill={c} />
          </g>
        );
      })}
      <rect x="912" y="426" width="324" height="250" rx="14" fill="#FEF3C7" opacity="0.55" stroke="#F59E0B" strokeOpacity="0.4" strokeWidth="2" />
      {[494, 574].map((y) => (
        <rect key={y} x="920" y={y} width="308" height="6" fill="#CBD5E1" />
      ))}
      {BOXES.map(([x, , w, h, c], i) => (
        <rect key={i} x={x} y={(i < 5 ? 494 : 574) - h} width={w} height={h} rx="5" fill={c} opacity="0.88" />
      ))}
      <rect x="1290" y="426" width="150" height="334" rx="12" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="2" />
      <rect x="1308" y="446" width="114" height="46" rx="10" fill="#FFFBEB" stroke="#F59E0B" strokeWidth="3" />
    </Frame>
  );
}

/* 4 — Trust: a verified chain of blocks under a crisp emerald shield on light canvas. */
const BLOCKS = [
  ["#1", "9f3a…c1"],
  ["#2", "b72e…04"],
  ["#3", "5d1c…ae"],
  ["#4", "e08b…77"],
];

export function SceneTrust() {
  return (
    <Frame>
      <defs>
        <radialGradient id="s4bg" cx="72%" cy="42%" r="80%">
          <stop offset="0" stopColor="#D1FAE5" />
          <stop offset="0.55" stopColor="#ECFDF5" />
          <stop offset="1" stopColor="#F7FBF6" />
        </radialGradient>
        <linearGradient id="s4shield" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#10B981" />
          <stop offset="1" stopColor="#047857" />
        </linearGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#s4bg)" />

      <g stroke="#0A7A1E" strokeOpacity="0.09" strokeWidth="1.5">
        {Array.from({ length: 19 }).map((_, i) => (
          <line key={i} x1="1080" y1="520" x2={-400 + i * 190} y2="900" />
        ))}
        {Array.from({ length: 8 }).map((_, i) => {
          const y = 520 + 380 * Math.pow((i + 1) / 8, 2);
          return <line key={`h${i}`} x1="0" y1={y} x2="1600" y2={y} />;
        })}
      </g>

      <g transform="translate(1160 240)">
        <circle r="145" fill="#10B981" opacity="0.1" />
        <path d="M0 -96 L84 -64 V12 C84 64 42 96 0 118 C-42 96 -84 64 -84 12 V-64 Z" fill="url(#s4shield)" />
        <path d="M-34 6 L-8 34 L40 -22" fill="none" stroke="#FFFFFF" strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" />
      </g>

      {BLOCKS.map(([n, h], i) => {
        const x = 700 + i * 210;
        return (
          <g key={n}>
            {i < BLOCKS.length - 1 && (
              <g>
                <line x1={x + 160} y1="520" x2={x + 210} y2="520" stroke="#10B981" strokeOpacity="0.6" strokeWidth="3" />
                <circle cx={x + 185} cy="520" r="7" fill="#10B981" />
              </g>
            )}
            <rect x={x} y="460" width="160" height="120" rx="18" fill="#FFFFFF" stroke="#10B981" strokeOpacity="0.45" strokeWidth="2.5" />
            <text x={x + 18} y="494" fontSize="15" fontWeight="800" fill="#047857" fontFamily="ui-monospace, monospace">
              BLOCK {n}
            </text>
            <text x={x + 18} y="524" fontSize="15" fill="#0F172A" opacity="0.8" fontFamily="ui-monospace, monospace">
              {h}
            </text>
          </g>
        );
      })}
    </Frame>
  );
}
