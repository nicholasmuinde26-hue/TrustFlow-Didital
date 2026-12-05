import { useCallback, useEffect, useState } from "react";
import { HandCoins, Landmark, Loader2 } from "lucide-react";

import chamaApi from "@/modules/chama/api/chama.api";
import { Button, InputField, money, Notice, SectionCard, SelectField } from "./DeskUI";

// ========================================
// MEETING CASH COLLECTIONS
// ========================================
//
// Kenyan chamas still count cash at meetings. The treasurer records what
// was counted, a second member witnesses it, and the money is banked
// afterwards — the deposit must match the collection or the difference is
// flagged as a variance. This card is that paper trail.
// ========================================

const STATUS_TONE = {
  collected: "bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  matched: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300",
  variance: "bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300",
  deposited: "bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300",
  cancelled: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400",
};

const STATUS_LABEL = {
  collected: "Awaiting deposit",
  matched: "Matched",
  variance: "Variance",
  deposited: "Deposited",
  cancelled: "Cancelled",
};

function memberLabel(member) {
  if (!member) return "—";
  const name = member.name || member.user_id?.name || "Member";
  const phone = member.phone || member.user_id?.phone || "";
  return phone ? `${name} · ${phone}` : name;
}

function CollectionRow({ collection, busyId, onDeposit }) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ amount: "", reference: "", notes: "" });
  const variance = collection.deposit?.variance_amount;

  const submit = (event) => {
    event.preventDefault();
    const amount = Number(form.amount);
    if (!amount || amount <= 0) return;
    onDeposit(collection, {
      amount,
      reference: form.reference.trim(),
      notes: form.notes.trim(),
    });
  };

  return (
    <li className="rounded-xl border border-slate-100 px-3.5 py-3 dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold text-slate-900 dark:text-white">
            {money(collection.total_amount)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Witnessed by {memberLabel(collection.witness)}
            {collection.deposit?.deposited_at &&
              ` · deposited ${new Date(collection.deposit.deposited_at).toLocaleDateString()}`}
          </p>
        </div>
        <span
          className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ${STATUS_TONE[collection.status] || STATUS_TONE.collected}`}
        >
          {STATUS_LABEL[collection.status] || collection.status}
        </span>
      </div>

      {collection.status === "variance" && variance !== undefined && variance !== null && (
        <p className="mt-1.5 text-[11px] font-bold text-rose-600">
          Deposit differed from the count by {money(Math.abs(Number(variance)))}
          {Number(variance) < 0 ? " short" : " over"} — resolve with the group.
        </p>
      )}
      {collection.status === "matched" && collection.deposit?.reference && (
        <p className="mt-1.5 text-[11px] text-slate-400">Bank ref: {collection.deposit.reference}</p>
      )}

      {collection.status === "collected" && (
        <div className="mt-2">
          <Button size="sm" variant="outline" onClick={() => setOpen((v) => !v)}>
            <Landmark size={13} />
            Record bank deposit
          </Button>
          {open && (
            <form onSubmit={submit} className="mt-3 grid gap-3 sm:grid-cols-3">
              <InputField
                label="Amount banked"
                type="number"
                min="0.01"
                step="0.01"
                value={form.amount}
                onChange={(v) => setForm((f) => ({ ...f, amount: v }))}
                placeholder={String(collection.total_amount)}
              />
              <InputField
                label="Bank reference"
                value={form.reference}
                onChange={(v) => setForm((f) => ({ ...f, reference: v }))}
                placeholder="Deposit slip / ref"
              />
              <InputField
                label="Notes"
                value={form.notes}
                onChange={(v) => setForm((f) => ({ ...f, notes: v }))}
                placeholder="Optional"
              />
              <div className="sm:col-span-3">
                <Button
                  type="submit"
                  size="sm"
                  disabled={busyId === collection._id || !(Number(form.amount) > 0)}
                >
                  {busyId === collection._id ? <Loader2 size={13} className="animate-spin" /> : null}
                  Confirm deposit
                </Button>
              </div>
            </form>
          )}
        </div>
      )}
    </li>
  );
}

export default function MeetingCashCard({ workspaceId, data, reload }) {
  const [collections, setCollections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ meeting_record_id: "", witness_membership_id: "", total_amount: "", notes: "" });

  const meetings = data?.meetings || [];
  const members = data?.members || [];

  const fetchCollections = useCallback(async () => {
    try {
      const res = await chamaApi.listMeetingCashCollections(workspaceId);
      setCollections(res?.data?.data || res?.data || []);
    } catch {
      setCollections([]);
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    fetchCollections();
  }, [fetchCollections]);

  const record = async (event) => {
    event.preventDefault();
    const total = Number(form.total_amount);
    if (!form.meeting_record_id || !form.witness_membership_id || !(total > 0)) return;

    setBusyId("new");
    setFeedback(null);
    try {
      await chamaApi.recordMeetingCashCollection(workspaceId, {
        meeting_record_id: form.meeting_record_id,
        witness_membership_id: form.witness_membership_id,
        total_amount: total,
        notes: form.notes.trim(),
      });
      setForm({ meeting_record_id: "", witness_membership_id: "", total_amount: "", notes: "" });
      setShowForm(false);
      setFeedback({ tone: "success", text: "Cash collection recorded with its witness." });
      await fetchCollections();
      reload?.();
    } catch (error) {
      if (error?.leadershipCancelled) return;
      setFeedback({
        tone: "error",
        text: error?.response?.data?.message || "Could not record that collection.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const deposit = async (collection, payload) => {
    setBusyId(collection._id);
    setFeedback(null);
    try {
      await chamaApi.depositMeetingCashCollection(workspaceId, collection._id, payload);
      setFeedback({ tone: "success", text: "Deposit recorded and matched against the collection." });
      await fetchCollections();
      reload?.();
    } catch (error) {
      if (error?.leadershipCancelled) return;
      setFeedback({
        tone: "error",
        text: error?.response?.data?.message || "Could not record that deposit.",
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <SectionCard
      icon={HandCoins}
      title="Cash collected at meetings"
      description="Counted in front of a witness, then banked — deposits must match the count."
      action={
        <Button size="sm" variant="soft" onClick={() => setShowForm((v) => !v)}>
          {showForm ? "Close" : "Record collection"}
        </Button>
      }
    >
      {feedback && <Notice tone={feedback.tone}>{feedback.text}</Notice>}

      {showForm && (
        <form onSubmit={record} className="mb-4 grid gap-3 rounded-xl border border-slate-100 p-3 dark:border-slate-800 sm:grid-cols-2">
          <SelectField
            label="Meeting"
            value={form.meeting_record_id}
            onChange={(v) => setForm((f) => ({ ...f, meeting_record_id: v }))}
            options={[
              { value: "", label: "Select a meeting" },
              ...meetings.map((m) => ({ value: String(m._id), label: m.title || "Meeting" })),
            ]}
          />
          <SelectField
            label="Witness (another member)"
            value={form.witness_membership_id}
            onChange={(v) => setForm((f) => ({ ...f, witness_membership_id: v }))}
            options={[
              { value: "", label: "Select the witness" },
              ...members.map((m) => ({
                value: String(m._id || m.membership_id),
                label: memberLabel({ name: m.user_id?.name, phone: m.user_id?.phone }),
              })),
            ]}
          />
          <InputField
            label="Total cash counted (KES)"
            type="number"
            min="1"
            step="0.01"
            value={form.total_amount}
            onChange={(v) => setForm((f) => ({ ...f, total_amount: v }))}
          />
          <InputField
            label="Notes"
            value={form.notes}
            onChange={(v) => setForm((f) => ({ ...f, notes: v }))}
            placeholder="Optional"
          />
          <div className="sm:col-span-2">
            <Button type="submit" size="sm" disabled={busyId === "new"}>
              {busyId === "new" ? <Loader2 size={13} className="animate-spin" /> : null}
              Save witnessed collection
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="text-xs text-slate-400">Loading collections…</p>
      ) : collections.length === 0 ? (
        <p className="text-xs text-slate-400">
          No cash collections yet. Record one after the treasurer counts cash at a meeting.
        </p>
      ) : (
        <ul className="space-y-2">
          {collections.map((collection) => (
            <CollectionRow
              key={collection._id}
              collection={collection}
              busyId={busyId}
              onDeposit={deposit}
            />
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
