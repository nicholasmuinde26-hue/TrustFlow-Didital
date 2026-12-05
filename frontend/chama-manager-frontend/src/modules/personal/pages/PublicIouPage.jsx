import { useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { HandCoins, AlertTriangle, CheckCircle2 } from "lucide-react";

import Card from "@/shared/components/ui/Card/Card";
import CardContent from "@/shared/components/ui/Card/CardContent";
import Spinner from "@/shared/components/ui/Spinner";
import Badge from "@/shared/components/ui/Badge";
import Button from "@/shared/components/ui/Button";

import { publicIouApi } from "../api/publicIou.api";

const kes = (n, currency = "KES") =>
  `${currency} ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;

export default function PublicIouPage() {
  const { token } = useParams();
  const queryClient = useQueryClient();
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState("");

  const { data: iou, isLoading, isError, error } = useQuery({
    queryKey: ["public-iou", token],
    queryFn: () => publicIouApi.getByToken(token).then((r) => r.data?.data ?? r.data),
    retry: false,
  });

  const ackMutation = useMutation({
    mutationFn: () => publicIouApi.acknowledge(token),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["public-iou", token] }),
  });

  const disputeMutation = useMutation({
    mutationFn: (reason) => publicIouApi.dispute(token, reason),
    onSuccess: () => {
      setDisputeOpen(false);
      queryClient.invalidateQueries({ queryKey: ["public-iou", token] });
    },
  });

  const status = error?.response?.status;

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-12 dark:bg-slate-950">
      <div className="mx-auto max-w-2xl">
        <div className="mb-8 flex items-center gap-2 text-sm font-semibold text-slate-500">
          <HandCoins size={18} />
          IOU record shared via ChamaManager
        </div>

        {isLoading && (
          <div className="py-16"><Spinner label="Loading record" /></div>
        )}

        {(isError || status === 410) && (
          <Card>
            <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
              <AlertTriangle size={32} className="text-red-500" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {status === 410 ? "This link is no longer active or has expired" : "This link is invalid"}
              </p>
              <p className="text-xs text-slate-400">
                Ask the person who shared it for a new link.
              </p>
            </CardContent>
          </Card>
        )}

        {!isLoading && !isError && iou && (
          <div className="space-y-6">
            <Card>
              <CardContent className="py-8 text-center">
                <p className="text-lg font-bold text-slate-900 dark:text-slate-50">
                  {iou.viewerOwes ? "You owe" : "You are owed"}
                </p>
                <p className="mt-1 text-4xl font-bold text-slate-900 dark:text-slate-50">
                  {kes(iou.outstanding, iou.currency)}
                </p>
                <p className="mt-2 text-xs text-slate-400">
                  of {kes(iou.principal, iou.currency)} total
                  {iou.repaid > 0 && ` · ${kes(iou.repaid, iou.currency)} repaid`}
                </p>
                <div className="mt-4 flex items-center justify-center gap-2">
                  {iou.status === "settled" && <Badge variant="success">Settled</Badge>}
                  {iou.shareState === "acknowledged" && <Badge variant="info">Acknowledged</Badge>}
                  {iou.disputed && <Badge variant="danger">Disputed</Badge>}
                  {iou.dueDate && iou.status === "active" && (
                    <Badge variant={new Date(iou.dueDate) < new Date() ? "warning" : "neutral"}>
                      due {new Date(iou.dueDate).toLocaleDateString()}
                    </Badge>
                  )}
                </div>
                <p className="mt-3 text-xs text-slate-400">
                  Recorded by {iou.lenderFirstName}
                  {iou.reason ? ` · ${iou.reason}` : ""}
                </p>
              </CardContent>
            </Card>

            {iou.repayments?.length > 0 && (
              <Card>
                <CardContent>
                  <p className="mb-3 text-sm font-semibold text-slate-800 dark:text-slate-100">
                    Repayment history
                  </p>
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {iou.repayments.map((r, i) => (
                      <li key={i} className="flex items-center justify-between py-2 text-sm">
                        <span className="text-slate-600 dark:text-slate-300">
                          {new Date(r.paidAt).toLocaleDateString()}
                          {r.note ? ` · ${r.note}` : ""}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {kes(r.amount, iou.currency)}
                          {r.confirmed && <CheckCircle2 size={14} className="ml-1 inline text-emerald-500" />}
                        </span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}

            {!iou.disputed && iou.shareState !== "acknowledged" && iou.status === "active" && (
              <Card>
                <CardContent className="flex flex-col gap-3 py-6">
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Is this record correct?
                  </p>
                  <div className="flex gap-3">
                    <Button onClick={() => ackMutation.mutate()} disabled={ackMutation.isPending}>
                      {ackMutation.isPending ? "Confirming…" : "Yes, it's correct"}
                    </Button>
                    <Button variant="outline" onClick={() => setDisputeOpen((v) => !v)}>
                      Something's wrong
                    </Button>
                  </div>
                  {disputeOpen && (
                    <div className="mt-2 flex flex-col gap-2">
                      <textarea
                        className="w-full rounded-lg border border-slate-200 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-900"
                        rows={3}
                        placeholder="Tell them what's wrong (optional)"
                        value={disputeReason}
                        onChange={(e) => setDisputeReason(e.target.value)}
                      />
                      <Button
                        variant="danger"
                        onClick={() => disputeMutation.mutate(disputeReason)}
                        disabled={disputeMutation.isPending}
                      >
                        {disputeMutation.isPending ? "Sending…" : "Mark as disputed"}
                      </Button>
                    </div>
                  )}
                  {ackMutation.isError && (
                    <p className="text-xs text-red-500">Could not confirm — try again.</p>
                  )}
                </CardContent>
              </Card>
            )}

            {iou.disputed && (
              <Card>
                <CardContent className="py-6 text-center">
                  <AlertTriangle size={24} className="mx-auto mb-2 text-amber-500" />
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    This record is disputed
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    The two sides need to sort it out directly. The record is paused until then.
                  </p>
                </CardContent>
              </Card>
            )}

            <p className="text-center text-xs text-slate-400">{iou.disclaimer}</p>
          </div>
        )}
      </div>
    </div>
  );
}
