import React from "react";
import { Link, Outlet } from "react-router-dom";
import { LockKeyhole, ShieldCheck, Sparkles } from "lucide-react";
import { motion } from "framer-motion";

import ThemeToggle from "@/shared/components/layout/ThemeToggle/ThemeToggle";
import VeriCircleLogo from "@/shared/components/layout/VeriCircleLogo";
import authBackgroundVideo from "@/assets/auth-background.mp4";

const flowNodes = [
  { x: "8%", y: "22%", delay: 0.2, size: 10 },
  { x: "24%", y: "68%", delay: 1.4, size: 7 },
  { x: "74%", y: "19%", delay: 0.7, size: 8 },
  { x: "88%", y: "72%", delay: 1.9, size: 11 },
  { x: "69%", y: "84%", delay: 2.6, size: 6 },
];

function TechBackdrop() {
  return (
    <div className="auth-tech-backdrop" aria-hidden="true">
      <video
        className="auth-tech-backdrop__video"
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
      >
        <source src={authBackgroundVideo} type="video/mp4" />
      </video>
      <div className="auth-tech-backdrop__video-wash" />
      <div className="auth-tech-backdrop__mesh" />
      <div className="auth-tech-backdrop__aurora auth-tech-backdrop__aurora--blue" />
      <div className="auth-tech-backdrop__aurora auth-tech-backdrop__aurora--mint" />
      <div className="auth-tech-backdrop__aurora auth-tech-backdrop__aurora--violet" />
      <svg className="auth-tech-backdrop__routes" viewBox="0 0 1440 900" preserveAspectRatio="none">
        <path d="M-80 660 C260 510 320 850 630 610 S1020 280 1520 390" />
        <path d="M-40 250 C220 340 370 120 680 265 S1090 650 1480 525" />
        <path d="M120 930 C420 540 760 900 930 590 S1190 190 1450 80" />
      </svg>
      {flowNodes.map((node, index) => (
        <motion.span key={index} className="auth-tech-backdrop__node" style={{ left: node.x, top: node.y, width: node.size, height: node.size }} animate={{ y: [0, -18, 0], opacity: [0.35, 0.9, 0.35], scale: [1, 1.35, 1] }} transition={{ duration: 5 + index, delay: node.delay, repeat: Infinity, ease: "easeInOut" }} />
      ))}
      <motion.div className="auth-tech-backdrop__orbit auth-tech-backdrop__orbit--one" animate={{ rotate: 360 }} transition={{ duration: 34, repeat: Infinity, ease: "linear" }} />
      <motion.div className="auth-tech-backdrop__orbit auth-tech-backdrop__orbit--two" animate={{ rotate: -360 }} transition={{ duration: 28, repeat: Infinity, ease: "linear" }} />
      <div className="auth-tech-backdrop__status"><span className="auth-tech-backdrop__pulse" />Secure financial network</div>
    </div>
  );
}

function LandingBrandLogo({ height = 52, adaptive = false }) {
  return (
    <Link
      to="/"
      aria-label="VeriCircle home"
      className="group inline-flex origin-left items-center transition-transform duration-300 ease-out hover:scale-[1.06]"
    >
      {adaptive ? (
        <VeriCircleLogo height={height} className="transition-all duration-300 group-hover:drop-shadow-sm" />
      ) : (
        <img
          src="/vericircle-logo-lockup.png"
          alt="VeriCircle"
          style={{ height, width: "auto" }}
          className="block shrink-0 transition-all duration-300 group-hover:drop-shadow-sm"
          draggable={false}
        />
      )}
    </Link>
  );
}

export default function AuthLayout({ children, wide = false }) {
  return (
    <div className="auth-layout min-h-screen bg-[#F7FBF6] text-slate-900 dark:bg-[#03150D] dark:text-slate-100">
      <div className="auth-split">
        <aside className="auth-split__visual">
          <TechBackdrop />
          <div className="auth-split__brand">
            <LandingBrandLogo height={54} />
            <span className="rounded-full border border-emerald-700/15 bg-white/85 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#0A7A1E] shadow-sm backdrop-blur">
              Financial OS
            </span>
          </div>
          <div className="auth-split__message">
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-emerald-600/20 bg-emerald-500/10 px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-emerald-800 backdrop-blur-md">
              <Sparkles size={13} className="text-[#0FA81A]" />
              Built for collective progress
            </div>
            <h1>Move forward.<br /><span>Together.</span></h1>
            <p>Modern financial infrastructure for communities, contribution groups, and growing businesses.</p>
          </div>
          <div className="auth-split__visual-footer"><span className="auth-tech-backdrop__pulse" />Secure. Transparent. Connected.</div>
        </aside>
        <main className="auth-split__form-area">
          <header className="auth-split__form-header">
            <div className="flex items-center gap-2 lg:hidden">
              <LandingBrandLogo height={42} adaptive />
            </div>
            <div className="ml-auto rounded-full border border-emerald-900/10 bg-white p-1 shadow-sm dark:border-white/15 dark:bg-slate-900"><ThemeToggle /></div>
          </header>
          <motion.div initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }} className={`auth-split__form-wrap${wide ? " auth-split__form-wrap--wide" : ""}`}>
            <div className="mb-8 text-center">
              <div className="mx-auto mb-4 hidden justify-center lg:flex">
                <LandingBrandLogo height={56} adaptive />
              </div>
              <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">Welcome to VeriCircle</p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Your trusted workspace for progress</p>
            </div>
            <div className="auth-split__content"><div className="relative w-full">{children ?? <Outlet />}</div><div className="mt-6 flex items-center justify-center gap-2 text-[11px] font-medium text-slate-500 dark:text-slate-400"><LockKeyhole size={12} className="text-[#0A7A1E] dark:text-emerald-400" />Secure workspace authentication<ShieldCheck size={12} className="text-[#0A7A1E] dark:text-emerald-400" /></div></div>
          </motion.div>
        </main>
      </div>
    </div>
  );
}
