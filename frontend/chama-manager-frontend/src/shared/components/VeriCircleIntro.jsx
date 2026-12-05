import { useEffect, useState } from "react";

/**
 * VeriCircle intro — the brand reveal (travelling light beam, emblem
 * stroke-draw, letter-rise wordmark, tagline, sheen pass).
 *
 * Plays once per browser session on first app load, then unmounts.
 * Click anywhere to skip; users with prefers-reduced-motion never see it.
 * Ported from the standalone "Vericircle intro" HTML into JSX — the SVG
 * emblem is the same geometry, animations are CSS + SMIL as designed.
 */

const SESSION_KEY = "vericircle-intro-seen";
const DISMISS_MS = 6800;

const CSS = `
.vci-root{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;background:#f7fbf6;font-family:"Poppins",system-ui,sans-serif;cursor:pointer;overflow:hidden;transition:opacity .9s ease}
.vci-root.vci-out{opacity:0;pointer-events:none}
.vci-beam{position:fixed;top:0;left:-60vw;width:55vw;height:100%;background:linear-gradient(90deg,transparent 44%,rgba(200,255,130,.95) 50%,transparent 56%),radial-gradient(ellipse at center,rgba(30,200,30,.7),rgba(30,200,30,0) 68%);filter:blur(22px);animation:vci-beam 2.2s ease-in-out .2s forwards;pointer-events:none;z-index:5}
@keyframes vci-beam{to{transform:translateX(150vw)}}
.vci-logo{position:relative;z-index:1;display:flex;align-items:center;gap:clamp(10px,2.4vw,36px);padding:48px;animation:vci-glow 3s ease-in-out 6s infinite}
.vci-emblem{width:clamp(110px,24vw,300px);height:auto;overflow:visible;filter:drop-shadow(0 6px 14px rgba(4,80,30,.35))}
.vci-draw{fill:none;stroke-linecap:round;stroke-dasharray:1;stroke-dashoffset:1;animation:vci-draw 1.3s cubic-bezier(.6,0,.3,1) forwards}
.vci-s1{animation-delay:1s}.vci-s2{animation-delay:1.4s}.vci-s3{animation-delay:1.9s}
@keyframes vci-draw{to{stroke-dashoffset:0}}
.vci-dot{transform-box:fill-box;transform-origin:center;transform:scale(0);animation:vci-pop .6s cubic-bezier(.3,1.6,.5,1) 2.7s forwards}
@keyframes vci-pop{to{transform:scale(1)}}
.vci-word{display:flex;flex-direction:column}
.vci-name{display:flex;font-weight:700;font-size:clamp(34px,9vw,110px);line-height:1;letter-spacing:-.02em;text-shadow:0 4px 16px rgba(4,80,30,.22)}
.vci-name span{opacity:0;animation:vci-rise .9s cubic-bezier(.2,.9,.3,1.2) forwards;animation-delay:calc(3s + var(--i)*.12s)}
.vci-name .v{color:#04331f}.vci-name .c{color:#0fa81a}
.vci-name .ii{position:relative}
.vci-name .ii::before{content:"";position:absolute;left:50%;top:.1em;width:.19em;height:.19em;margin-left:-.095em;border-radius:50%;background:radial-gradient(circle at 35% 30%,#d8ff7a,#7ee81a 45%,#12b030);box-shadow:0 0 .2em rgba(110,255,40,.9);animation:vci-ipulse 2.2s ease-in-out 5s infinite}
@keyframes vci-ipulse{0%,100%{transform:scale(1);box-shadow:0 0 .12em rgba(110,255,40,.6)}50%{transform:scale(1.3);box-shadow:0 0 .35em rgba(110,255,40,1),0 0 .7em rgba(110,255,40,.6)}}
.vci-reg{align-self:flex-start;font-size:.14em;width:1.7em;height:1.7em;margin:.7em 0 0 .8em;border:.14em solid #04331f;border-radius:50%;display:grid;place-items:center;line-height:1;font-weight:700;color:#04331f;text-shadow:none;opacity:0;animation:vci-fade .8s ease 4.3s forwards}
@keyframes vci-rise{0%{opacity:0;transform:translateY(.6em) scale(.7);filter:blur(14px)}55%{opacity:1;filter:blur(0);text-shadow:0 0 .35em rgba(90,255,60,1),0 0 .9em rgba(60,220,40,.8)}100%{opacity:1;transform:none;filter:none;text-shadow:0 4px 16px rgba(4,80,30,.22)}}
.vci-tag{margin-top:.5em;font-style:italic;font-weight:600;color:#04331f;font-size:clamp(12px,2.4vw,30px);letter-spacing:.05em;opacity:0;animation:vci-fade 1.2s ease 4.6s forwards}
@keyframes vci-fade{to{opacity:1}}
.vci-under{width:88%;margin:.4em 0 0 6%;height:auto;overflow:visible}
.vci-sheen{position:absolute;inset:0;pointer-events:none;mix-blend-mode:screen;background:linear-gradient(105deg,transparent 34%,rgba(200,255,100,1) 50%,transparent 66%);transform:translateX(-130%);animation:vci-sheen 5s ease-in-out 5.4s infinite}
.vci-halo{position:fixed;left:50%;top:50%;width:90vmin;height:90vmin;margin:-45vmin 0 0 -45vmin;border-radius:50%;background:radial-gradient(circle,rgba(70,220,50,.4),transparent 65%);opacity:0;transform:scale(.3);animation:vci-halo 3s ease-out 2.6s forwards,vci-breathe 4s ease-in-out 5.6s infinite;pointer-events:none}
@keyframes vci-halo{to{opacity:1;transform:scale(1.4)}}
@keyframes vci-breathe{0%,100%{transform:scale(1.4);opacity:1}50%{transform:scale(1.7);opacity:.7}}
.vci-ring{fill:none;stroke:#7ee81a;stroke-width:6;transform-box:fill-box;transform-origin:center;opacity:0;animation:vci-ring 1.4s ease-out forwards}
@keyframes vci-ring{0%{transform:scale(.6);opacity:1}100%{transform:scale(5);opacity:0}}
@keyframes vci-sheen{0%{transform:translateX(-130%)}35%,100%{transform:translateX(130%)}}
@keyframes vci-glow{0%,100%{filter:drop-shadow(0 0 6px rgba(30,200,30,.3))}50%{filter:drop-shadow(0 0 22px rgba(40,230,30,.9)) drop-shadow(0 0 48px rgba(40,210,30,.5))}}
.vci-under-main{stroke-dasharray:1;stroke-dashoffset:1;animation:vci-draw 1.2s ease 4.8s forwards}
.vci-under-run{stroke-dasharray:.12 1;stroke-dashoffset:.12;opacity:0;animation:vci-run 1.6s ease-in-out 5.6s forwards}
@keyframes vci-run{0%{opacity:1;stroke-dashoffset:.12}100%{opacity:1;stroke-dashoffset:-1}}
@media (prefers-reduced-motion:reduce){.vci-root{display:none}}
`;

const LETTERS = [
  ["V", "v"], ["e", "v"], ["r", "v"], ["i", "v"],
  ["C", "c"], ["ĩ", "c ii"], ["r", "c"], ["c", "c"], ["l", "c"], ["e", "c"],
];

export default function VeriCircleIntro() {
  const [visible, setVisible] = useState(() => {
    if (typeof window === "undefined") return false;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
    if (sessionStorage.getItem(SESSION_KEY)) return false;
    sessionStorage.setItem(SESSION_KEY, "1");
    return true;
  });
  const [out, setOut] = useState(false);

  useEffect(() => {
    if (!visible) return undefined;
    const timer = setTimeout(() => setOut(true), DISMISS_MS);
    const done = setTimeout(() => setVisible(false), DISMISS_MS + 950);
    return () => { clearTimeout(timer); clearTimeout(done); };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      className={`vci-root${out ? " vci-out" : ""}`}
      role="presentation"
      onClick={() => setOut(true)}
      aria-hidden="true"
    >
      <style>{CSS}</style>
      <div className="vci-halo" />
      <div className="vci-beam" />
      <div className="vci-logo">
        <svg className="vci-emblem" viewBox="30 220 450 410">
          <defs>
            <linearGradient id="vci-gd" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#0ab83a" />
              <stop offset="1" stopColor="#04331f" />
            </linearGradient>
            <linearGradient id="vci-gl" x1="0" y1="1" x2="1" y2="0">
              <stop offset="0" stopColor="#7ee81a" />
              <stop offset="1" stopColor="#0aa81a" />
            </linearGradient>
            <radialGradient id="vci-gdot">
              <stop offset="0" stopColor="#9cf01a" />
              <stop offset="1" stopColor="#18b030" />
            </radialGradient>
            <filter id="vci-blur"><feGaussianBlur stdDeviation="6" /></filter>
          </defs>
          <path className="vci-draw vci-s2" pathLength="1" stroke="url(#vci-gl)" strokeWidth="40" d="M75 335C30 430 60 560 190 603C330 640 470 540 455 370" />
          <path className="vci-draw vci-s1" pathLength="1" stroke="url(#vci-gd)" strokeWidth="40" d="M385 262C250 215 90 290 100 430C108 490 150 520 205 535" />
          <path className="vci-draw vci-s3" pathLength="1" stroke="url(#vci-gd)" strokeWidth="54" strokeLinejoin="round" d="M172 402L283 518L400 362Q430 340 458 338" />
          <circle className="vci-dot" cx="427" cy="287" r="38" fill="url(#vci-gdot)" />
          <circle className="vci-ring" cx="427" cy="287" r="30" style={{ animationDelay: "2.9s" }} />
          <circle className="vci-ring" cx="427" cy="287" r="30" style={{ animationDelay: "3.2s" }} />
          <circle r="26" fill="#d8ff9a" filter="url(#vci-blur)" opacity="0">
            <animateMotion dur="2.2s" begin="2.8s" fill="freeze" path="M385 262C250 215 90 290 100 430C108 490 150 520 205 535 M75 335C30 430 60 560 190 603C330 640 470 540 455 370" />
            <animate attributeName="opacity" values="0;1;1;0" keyTimes="0;.1;.85;1" dur="2.2s" begin="2.8s" fill="freeze" />
          </circle>
        </svg>
        <div className="vci-word">
          <div className="vci-name" aria-label="VeriCircle">
            {LETTERS.map(([ch, cls], i) => (
              <span key={i} className={cls} style={{ "--i": i }}>{ch}</span>
            ))}
            <span className="vci-reg" aria-hidden="true">R</span>
          </div>
          <div className="vci-tag">Together. Financially Stronger.</div>
          <svg className="vci-under" viewBox="0 0 800 40">
            <defs>
              <linearGradient id="vci-gu" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#0a7a1e" />
                <stop offset="1" stopColor="#7ee81a" />
              </linearGradient>
            </defs>
            <path className="vci-under-main" d="M5 36Q400 -6 795 34" fill="none" stroke="url(#vci-gu)" strokeWidth="5" strokeLinecap="round" pathLength="1" />
            <path className="vci-under-run" d="M5 36Q400 -6 795 34" fill="none" stroke="#eaffc8" strokeWidth="5" strokeLinecap="round" pathLength="1" />
          </svg>
        </div>
        <div className="vci-sheen" />
      </div>
    </div>
  );
}
