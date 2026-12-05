import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, ShieldAlert } from "lucide-react";

import Card from "@/shared/components/ui/Card/Card";
import CardContent from "@/shared/components/ui/Card/CardContent";
import Spinner from "@/shared/components/ui/Spinner";
import Badge from "@/shared/components/ui/Badge";

import { publicPersonalTrustApi } from "../api/personalTrust.api";

const COMPONENT_LABELS = {
  billReliability: "Bill reliability",
  savingsConsistency: "Savings consistency",
  iouRepayment: "IOU repayment",
  verification: "Verification",
  activityHistory: "Activity history",
};

const TIER_LABELS = { self: "Self-reported", sms: "SMS-imported", verified: "Verified" };

export default function PublicPersonalTrustPage() {
  const { token } = useParams();

  const { data: report, isLoading, isError } = useQuery({
    queryKey: ["public-personal-trust", token],
    queryFn: async () => (await publicPersonalTrustApi.getByToken(token)).data?.data,
    retry: false,
  });

  if (isLoading) {
    return <div className="flex min-h-screen items-center justify-center"><Spinner /></div>;
  }
  if (isError || !report) {
    return (
      <div className="mx-auto max-w-md p-10 text-center">
        <ShieldAlert className="mx-auto text-rose-500" size={40} />
        <h1 className="mt-4 text-lg font-black text-slate-900">Link unavailable</h1>
        <p className="mt-2 text-sm text-slate-500">
          This trust score link is invalid, expired or has been revoked by its owner.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 p-6 pb-16">
      <div className="text-center">
        <ShieldCheck className="mx-auto text-violet-600" size={36} />
        <h1 className="mt-2 text-xl font-black text-slate-900">Personal Trust Score</h1>
        <p className="text-xs text-slate-500">Shared voluntarily by the account owner · grade and components only</p>
      </div>

      {report.status === "building" ? (
        <Card><CardContent className="p-6 text-center">
          <p className="text-sm font-bold text-slate-700">Still building</p>
          <p className="mt-1 text-xs text-slate-500">
            This user hasn't recorded enough history yet for a score. Check back later.
          </p>
        </CardContent></Card>
      ) : (
        <>
          <Card><CardContent className="p-6 text-center">
            <div className="text-5xl font-black text-violet-700">{report.grade}</div>
            <div className="mt-1 text-sm text-slate-500">Score {report.score} / 100</div>
            {report.evidenceCapped && (
              <p className="mt-3 text-[11px] font-semibold text-amber-600">
                Grade capped — all evidence is self-reported so far.
              </p>
            )}
          </CardContent></Card>

          <Card><CardContent className="p-4">
            <h2 className="text-[11px] font-black uppercase tracking-wider text-slate-400">Components</h2>
            <div className="mt-3 space-y-2.5">
              {Object.entries(report.components || {}).map(([key, c]) => (
                <div key={key} className="flex items-center justify-between text-sm">
                  <span className="font-semibold text-slate-700">{COMPONENT_LABELS[key] || key}</span>
                  <span className="flex items-center gap-2">
                    <span className="font-black text-slate-900">{c.value}</span>
                    <Badge variant="neutral">{TIER_LABELS[c.tier] || c.tier}</Badge>
                  </span>
                </div>
              ))}
            </div>
          </CardContent></Card>
        </>
      )}

      <p className="text-center text-[11px] leading-relaxed text-slate-400">
        Computed {report.computedAt ? new Date(report.computedAt).toLocaleDateString() : "—"}.
        This is a record of self-reported financial behaviour — not a credit decision,
        bank guarantee or legal assessment. Link expires{" "}
        {report.shareExpiresAt ? new Date(report.shareExpiresAt).toLocaleDateString() : "soon"}.
      </p>
    </div>
  );
}
