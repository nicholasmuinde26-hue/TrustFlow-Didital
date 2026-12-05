import { BadgeCheck, CheckCircle2, Link2, Receipt, Smartphone } from "lucide-react";

import BrandMark from "@/shared/components/layout/BrandMark";
import { useCountUp } from "../hooks";

/* Right-hand "product" cards for each hero slide. Translucent frosted
   glass lets the background photography remain visible underneath while
   keeping every metric sharp and readable. */

const shell =
  "relative overflow-hidden rounded-3xl border border-white/65 bg-white/42 shadow-xl shadow-emerald-950/10 backdrop-blur-md";

const rise = (active, d) => ({
  className: active ? "lp-rise" : "opacity-0",
  style: { "--d": `${d}ms` },
});

function Sample() {
  return (
    <p className="mt-2.5 text-center text-[10px] uppercase tracking-widest text-slate-600/80">
      Sample data for illustration
    </p>
  );
}

/* ---------------------------------------------------------- 1 · Chama */
export function ChamaCard({ active }) {
  const treasury = useCountUp(482300, active, 1600);
  const collected = useCountUp(96000, active, 1600);
  const loans = useCountUp(7, active, 900);
  const fmt = (n) => `KES ${n.toLocaleString("en-KE")}`;

  const rows = [
    ["Wanjiku M.", "Monthly dues", "KES 2,000", "Paid"],
    ["Otieno K.", "MGR contribution", "KES 1,500", "Paid"],
    ["Amina S.", "Welfare", "KES 500", "Due"],
    ["Kamau P.", "Monthly dues", "KES 2,000", "Paid"],
  ];

  return (
    <div className="relative">
      <div className={`absolute -right-2 -top-4 z-10 hidden xl:block ${active ? "lp-pop-in" : "opacity-0"}`} style={{ "--d": "900ms" }}>
        <div className="lp-float flex items-center gap-2 rounded-2xl border border-white/75 bg-white/68 px-3 py-2 shadow-lg shadow-emerald-950/10 backdrop-blur-md">
          <span className="relative flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/15 text-[#0A7A1E]">
            <span className="lp-ping absolute inset-0 rounded-full bg-emerald-400/40" />
            <Smartphone size={13} className="relative" />
          </span>
          <div>
            <p className="text-[11px] font-bold text-slate-900">M-Pesa payment received</p>
            <p className="text-[10px] text-slate-700">KES 2,000 · matched to Wanjiku M.</p>
          </div>
        </div>
      </div>

      <div className={shell}>
        <div className="h-1 bg-gradient-to-r from-[#0A7A1E] via-[#12B50A] to-[#7EE81A]" />
        <div className="flex items-center justify-between border-b border-slate-900/10 px-4 py-3">
          <div className="flex items-center gap-2">
            <BrandMark size={26} title="" />
            <div>
              <p className="text-[13px] font-bold text-slate-950">Upper Kyati Women's Group</p>
              <p className="text-[11px] text-slate-600">Chama overview</p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-900 ring-1 ring-emerald-700/20">
            <span className="relative flex h-1.5 w-1.5">
              <span className="lp-ping absolute inset-0 rounded-full bg-emerald-500" />
              <span className="relative h-1.5 w-1.5 rounded-full bg-emerald-600" />
            </span>
            Ledger balanced
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2.5 px-4 pt-3.5 pb-3">
          {[
            ["Treasury", fmt(treasury)],
            ["Collected this month", fmt(collected)],
            ["Active loans", String(loans)],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-white/60 bg-white/45 p-2.5 backdrop-blur-sm">
              <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-600">{label}</p>
              <p className="mt-1 text-xs font-black tabular-nums text-[#04331F] sm:text-sm">{value}</p>
            </div>
          ))}
        </div>

        <div className="px-4">
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-700">June contributions</span>
            <span className="font-bold text-[#0A7A1E]">87%</span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-emerald-950/10">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#0A7A1E] to-[#12B50A] transition-[width] duration-[1600ms] ease-out"
              style={{ width: active ? "87%" : "0%" }}
            />
          </div>
        </div>

        <div className="p-4 pt-3">
          <div className="divide-y divide-slate-900/8 rounded-2xl border border-white/60 bg-white/42 backdrop-blur-sm">
            {rows.map(([name, plan, amount, status], i) => (
              <div key={name} {...rise(active, 500 + i * 130)} className={`${rise(active, 0).className} flex items-center justify-between gap-2 px-3.5 py-2`}>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold text-slate-950">{name}</p>
                  <p className="truncate text-[10px] text-slate-600">{plan}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <span className="text-xs font-bold text-slate-900">{amount}</span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${status === "Paid" ? "bg-emerald-500/15 text-emerald-900" : "bg-amber-500/20 text-amber-900"}`}>
                    {status}
                  </span>
                </div>
              </div>
            ))}
          </div>
          <Sample />
        </div>
      </div>
    </div>
  );
}

/* --------------------------------------------------- 2 · Collections */
export function CollectionsCard({ active }) {
  const steps = [
    ["STK push sent", "Wanjiku M. · Monthly dues"],
    ["Payment confirmed", "KES 2,000 received"],
    ["Matched & posted", "Dr Cash · Cr Member contributions"],
  ];
  const today = useCountUp(24500, active, 1400);

  return (
    <div className={shell}>
      <div className="h-1 bg-gradient-to-r from-emerald-500 via-teal-400 to-[#7EE81A]" />
      <div className="flex items-center justify-between border-b border-slate-900/10 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-[#0A7A1E]">
            <Smartphone size={16} />
          </span>
          <div>
            <p className="text-[13px] font-bold text-slate-950">Collections</p>
            <p className="text-[11px] text-slate-600">M-Pesa STK push</p>
          </div>
        </div>
        <span className="rounded-full bg-teal-500/15 px-2.5 py-0.5 text-[10px] font-bold text-teal-900 ring-1 ring-teal-700/20">Auto-matched</span>
      </div>

      <ol className="space-y-1 p-4">
        {steps.map(([title, text], i) => (
          <li key={title} {...rise(active, 300 + i * 260)} className={`${rise(active, 0).className} relative flex gap-3.5 pb-4 last:pb-0`}>
            {i < steps.length - 1 && <span className="absolute left-[13px] top-7 h-[calc(100%-1.25rem)] w-px bg-emerald-700/25" aria-hidden />}
            <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#0FA81A] text-white shadow-sm shadow-emerald-600/20">
              <CheckCircle2 size={15} />
            </span>
            <div>
              <p className="text-[13px] font-bold text-slate-950">{title}</p>
              <p className="text-[11px] text-slate-600">{text}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mx-4 mb-3 grid grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-white/60 bg-white/45 p-3 backdrop-blur-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">Today</p>
          <p className="mt-0.5 text-base font-black tabular-nums text-[#04331F]">KES {today.toLocaleString("en-KE")}</p>
        </div>
        <div className="rounded-xl border border-white/60 bg-white/45 p-3 backdrop-blur-sm">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">Unmatched</p>
          <p className="mt-0.5 text-base font-black text-[#0A7A1E]">0</p>
        </div>
      </div>
      <div className="px-4 pb-3.5">
        <Sample />
      </div>
    </div>
  );
}

/* ------------------------------------------------------ 3 · Business */
export function BusinessCard({ active }) {
  const items = [
    ["Maize flour 2kg × 2", "KES 280"],
    ["Cooking oil 1L × 1", "KES 320"],
    ["Sugar 1kg × 3", "KES 540"],
  ];
  const total = useCountUp(1140, active, 1200);

  return (
    <div className={shell}>
      <div className="h-1 bg-gradient-to-r from-amber-400 via-lime-500 to-[#0A7A1E]" />
      <div className="flex items-center justify-between border-b border-slate-900/10 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-500/15 text-amber-800">
            <Receipt size={16} />
          </span>
          <div>
            <p className="text-[13px] font-bold text-slate-950">Point of sale</p>
            <p className="text-[11px] text-slate-600">Receipt #1042</p>
          </div>
        </div>
        <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-900 ring-1 ring-emerald-700/20">Shift open</span>
      </div>

      <div className="p-4">
        <div className="divide-y divide-dashed divide-slate-900/12 rounded-2xl border border-white/60 bg-white/45 backdrop-blur-sm">
          {items.map(([name, price], i) => (
            <div key={name} {...rise(active, 300 + i * 200)} className={`${rise(active, 0).className} flex items-center justify-between px-3.5 py-2.5 text-[13px]`}>
              <span className="text-slate-700">{name}</span>
              <span className="font-bold tabular-nums text-slate-950">{price}</span>
            </div>
          ))}
          <div className="flex items-center justify-between px-3.5 py-3">
            <span className="text-xs font-semibold text-slate-600">Total</span>
            <span className="text-xl font-black tabular-nums text-[#0A7A1E]">KES {total.toLocaleString("en-KE")}</span>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div {...rise(active, 1000)} className={`${rise(active, 0).className} rounded-xl border border-white/60 bg-white/45 p-3 backdrop-blur-sm`}>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">Paid with</p>
            <p className="mt-0.5 text-[13px] font-bold text-slate-950">M-Pesa</p>
          </div>
          <div {...rise(active, 1150)} className={`${rise(active, 0).className} rounded-xl border border-white/60 bg-white/45 p-3 backdrop-blur-sm`}>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">Stock</p>
            <p className="mt-0.5 text-[13px] font-bold text-slate-950">3 items updated</p>
          </div>
        </div>
        <Sample />
      </div>
    </div>
  );
}

/* ---------------------------------------------------------- 4 · Trust */
export function TrustCard({ active }) {
  const events = [
    ["Loan #L-014 approved", "Treasurer", "9f3a…c1"],
    ["Contribution posted", "Wanjiku M.", "b72e…04"],
    ["Payout scheduled", "Merry-go-round", "5d1c…ae"],
    ["Role changed", "Secretary", "e08b…77"],
  ];
  return (
    <div className={shell}>
      <div className="h-1 bg-gradient-to-r from-[#04331F] via-[#0A7A1E] to-[#12B50A]" />
      <div className="flex items-center justify-between border-b border-slate-900/10 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-[#0A7A1E]">
            <Link2 size={16} />
          </span>
          <div>
            <p className="text-[13px] font-bold text-slate-950">Audit trail</p>
            <p className="text-[11px] text-slate-600">Every action, chained</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-900 ring-1 ring-emerald-700/20">
          <BadgeCheck size={12} />
          Chain intact
        </span>
      </div>

      <ul className="space-y-1.5 p-4">
        {events.map(([title, who, hash], i) => (
          <li key={hash} {...rise(active, 300 + i * 200)} className={`${rise(active, 0).className} flex items-center justify-between gap-2.5 rounded-xl border border-white/60 bg-white/45 px-3.5 py-2.5 backdrop-blur-sm`}>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold text-slate-950">{title}</p>
              <p className="text-[10px] text-slate-600">{who}</p>
            </div>
            <code className="shrink-0 rounded-md border border-emerald-700/20 bg-white/75 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#0A7A1E]">{hash}</code>
          </li>
        ))}
      </ul>
      <div className="px-4 pb-3.5">
        <Sample />
      </div>
    </div>
  );
}
