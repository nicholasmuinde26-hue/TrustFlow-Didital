import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, Clock3, FileHeart, HeartPulse, Users } from "lucide-react";
import api from "@/app/services/api";
import membersApi from "@/modules/members/api/members.api";
import Dialog from "@/shared/components/ui/Dialog";
import { Notice, SectionCard } from "../components/DeskUI";

const statusLabel = (status) => String(status || "reported").replace(/_/g, " ");

// Beneficiary.relationship has more values than the case form — collapse
// them onto the picker values the backend expects.
const depToRelationship = (rel) => {
  switch (rel) {
    case "self": return "self";
    case "spouse": return "spouse";
    case "child":
    case "adopted_child": return "child";
    case "parent":
    case "parent_in_law":
    case "grandparent": return "parent";
    case "sibling": return "sibling";
    default: return "dependant";
  }
};

const depName = (dep) => [dep?.first_name, dep?.other_names, dep?.last_name].filter(Boolean).join(" ") || dep?.full_name || "";

const INITIAL_FORM = { membership_id: "", beneficiary_id: "", first_name: "", last_name: "", relationship: "self", date_of_death: "", claimant_name: "", claimant_phone: "" };

// The benevolent payout journey every case follows — surfaced on each case
// card so officials can see exactly where a claim sits in the process.
const PAYOUT_JOURNEY = ["Reported", "Review", "Verified", "Eligibility", "Benefit", "Committee", "Approved", "Payout", "Disbursed"];
const JOURNEY_INDEX = {
  reported: 0, documents_pending: 0, under_review: 1, verified: 2,
  eligibility_check: 3, benefit_calculated: 4, committee_review: 5,
  approved: 6, payment_authorized: 7, disbursement: 8, confirmed: 8, closed: 8,
};
const journeyIndex = (status) => JOURNEY_INDEX[status] ?? -1;

export default function BurialCasesTab({ workspaceId, role }) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [evidenceForms, setEvidenceForms] = useState({});
  const [form, setForm] = useState(INITIAL_FORM);
  const canReportForMember = ["chairperson", "treasurer", "secretary"].includes(role);

  const casesQuery = useQuery({
    queryKey: ["burial-cases", workspaceId],
    queryFn: async () => (await api.get(`/burial-chama/chama/${workspaceId}/cases`)).data?.data || [],
    enabled: Boolean(workspaceId),
  });
  const membersQuery = useQuery({
    queryKey: ["leadership-burial-case-members", workspaceId],
    queryFn: async () => (await membersApi.list("burial-chama", workspaceId)).data?.data?.members || [],
    enabled: Boolean(workspaceId && canReportForMember),
  });
  const depsQuery = useQuery({
    queryKey: ["burial-member-beneficiaries", form.membership_id],
    queryFn: async () => (await api.get(`/burial-chama/membership/${form.membership_id}/beneficiaries`)).data?.data || [],
    enabled: Boolean(reportOpen && form.membership_id),
  });
  const dependants = (depsQuery.data || []).filter((dep) => dep.eligibility_status !== "deceased");
  const matchingDeps = dependants.filter((dep) => depToRelationship(dep.relationship) === form.relationship);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["burial-cases", workspaceId] });

  const createMutation = useMutation({
    mutationFn: async () => {
      const relationship = form.relationship;
      const caseType = relationship === "self" ? "member_death" : relationship === "spouse" ? "spouse_death" : relationship === "child" ? "child_death" : relationship === "parent" ? "parent_death" : "dependant_death";
      return api.post("/burial-chama/cases", {
        chamaId: workspaceId,
        burial_chama_profile_id: workspaceId,
        member: { membership_id: form.membership_id },
        case_type: caseType,
        deceased: { ...(form.beneficiary_id ? { beneficiary_id: form.beneficiary_id } : {}), first_name: form.first_name.trim(), last_name: form.last_name.trim(), full_name: `${form.first_name.trim()} ${form.last_name.trim()}`, relationship_to_member: relationship, date_of_death: form.date_of_death },
        claimant: { name: form.claimant_name.trim(), phone: form.claimant_phone.trim(), relationship: relationship === "self" ? "member" : relationship },
      });
    },
    onSuccess: () => {
      setNotice({ message: "Case reported and added to the review queue." });
      setReportOpen(false);
      setForm(INITIAL_FORM);
      refresh();
    },
    onError: (error) => setNotice({ message: error.response?.data?.message || "Could not report the case.", isError: true }),
  });

  const actionMutation = useMutation({
    mutationFn: async ({ caseItem, action, documentId }) => {
      if (action === "review") return api.put(`/burial-chama/cases/${caseItem._id}/status`, { status: "under_review" });
      if (action === "eligibility") return api.put(`/burial-chama/cases/${caseItem._id}/status`, { status: "eligibility_check" });
      if (action === "calculate") return api.post(`/burial-chama/cases/${caseItem._id}/calculate-benefit`, {});
      if (action === "committee") return api.put(`/burial-chama/cases/${caseItem._id}/status`, { status: "committee_review" });
      if (action === "verify-case") return api.put(`/burial-chama/cases/${caseItem._id}/status`, { status: "verified" });
      if (action === "add-document") return api.post(`/burial-chama/cases/${caseItem._id}/documents`, { documents: [{ document_type: evidenceForms[caseItem._id]?.type || "death_certificate", document_url: evidenceForms[caseItem._id]?.url || "" }] });
      if (action === "verify-document") return api.put(`/burial-chama/cases/${caseItem._id}/documents/${documentId}/verify`, { verified: true });
      if (action === "home-visit") return api.put(`/burial-chama/cases/${caseItem._id}/home-visit`, { completed: true, notes: "Home visit completed by leadership." });
      return api.post(`/burial-chama/cases/${caseItem._id}/committee-vote`, { vote: action, comments: "Leadership Desk review" });
    },
    onSuccess: () => { setNotice({ message: "Leadership decision recorded." }); refresh(); },
    onError: (error) => setNotice({ message: error.response?.data?.message || "Could not update this case.", isError: true }),
  });

  const selectDependant = (dep) => {
    setForm((current) => ({
      ...current,
      beneficiary_id: String(dep._id || dep.id),
      first_name: dep.first_name || "",
      last_name: dep.last_name || "",
    }));
  };

  const cases = casesQuery.data || [];
  const pending = cases.filter((item) => !["closed", "rejected", "cancelled", "approved", "payment_authorized", "disbursement", "confirmed"].includes(item.status));

  return <div className="space-y-5">
    {notice && <Notice tone={notice.isError ? "error" : "success"}>{notice.message}</Notice>}
    <SectionCard icon={HeartPulse} title="Burial case review" description="Review member reports, record committee decisions, and track cover eligibility before benefits are calculated." action={canReportForMember ? <button type="button" onClick={() => setReportOpen(true)} className="rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-semibold text-white hover:bg-emerald-500">Report for a member</button> : null}>
        {casesQuery.isLoading ? <p className="p-5 text-sm text-slate-500">Loading cases…</p> : casesQuery.isError ? <div className="p-5 text-sm text-rose-700">Could not load burial cases. Refresh the desk and try again.</div> : pending.length === 0 ? <div className="flex items-center gap-3 p-6 text-sm text-slate-500"><FileHeart size={18} />No burial cases currently need leadership review.</div> : <div className="divide-y divide-slate-100 dark:divide-slate-800">{pending.map((item) => {
        const eligible = item.eligibility?.is_eligible;
        return <article key={item._id} className="space-y-3 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-slate-900 dark:text-white">{item.deceased?.full_name || "Bereavement report"}</h3><span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold capitalize text-slate-600 dark:bg-slate-800 dark:text-slate-300">{statusLabel(item.status)}</span></div><p className="mt-1 text-xs text-slate-500">{item.case_number} · Reported {item.reported_at ? new Date(item.reported_at).toLocaleDateString() : "recently"} · {item.member?.first_name} {item.member?.last_name}</p></div>
            <div className="flex flex-wrap gap-2">{["reported", "documents_pending"].includes(item.status) && <button type="button" disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ caseItem: item, action: "review" })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200">Start review</button>}{item.status === "under_review" && role === "treasurer" && <button type="button" disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ caseItem: item, action: "verify-case" })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200">Verify case</button>}{["verified"].includes(item.status) && <button type="button" disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ caseItem: item, action: "eligibility" })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200">Check eligibility</button>}{item.status === "eligibility_check" && ["chairperson", "treasurer"].includes(role) && <button type="button" disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ caseItem: item, action: "calculate" })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200">Calculate benefit</button>}{item.status === "benefit_calculated" && <button type="button" disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ caseItem: item, action: "committee" })} className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200">Send to committee</button>}{item.status === "committee_review" && <><button type="button" disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ caseItem: item, action: "yes" })} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50">Approve vote</button><button type="button" disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ caseItem: item, action: "no" })} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50">Reject vote</button></>}</div>
          </div>
          {journeyIndex(item.status) >= 0 && <div className="flex flex-wrap items-center gap-1" aria-label="Payout process">
            {PAYOUT_JOURNEY.map((stage, i) => {
              const current = i === journeyIndex(item.status);
              const done = i < journeyIndex(item.status);
              return <span key={stage} className="flex items-center gap-1">
                {i > 0 && <span className={`h-px w-3 ${done || current ? "bg-emerald-400" : "bg-slate-200 dark:bg-slate-700"}`} />}
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${current ? "bg-emerald-600 text-white" : done ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300" : "bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500"}`}>{stage}</span>
              </span>;
            })}
          </div>}
          <p className="text-sm text-slate-600 dark:text-slate-300">Claimant: {item.claimant?.name || "Not listed"} · {item.claimant?.phone || "No phone"} · {item.deceased?.relationship_to_member?.replace(/_/g, " ") || "Relationship not listed"}</p>
          {Number(item.case_money?.levy_expected) > 0 && <p className="text-xs text-slate-500">Case levy: KES {Number(item.case_money?.levy_collected || 0).toLocaleString("en-KE")} of KES {Number(item.case_money.levy_expected).toLocaleString("en-KE")} collected{item.benefit?.approved_amount ? ` · Benefit KES ${Number(item.benefit.approved_amount).toLocaleString("en-KE")}` : ""}</p>}
          <div className={`flex items-start gap-2 rounded-xl px-3.5 py-3 text-xs ${eligible === false ? "bg-amber-50 text-amber-900 dark:bg-amber-950/30 dark:text-amber-200" : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200"}`}><AlertCircle size={15} className="mt-0.5 shrink-0" /><span><strong>{eligible === false ? "Eligibility requires review" : eligible === true ? "Eligible at report time" : "Eligibility not yet assessed"}</strong>{item.eligibility?.reasons?.length ? ` · ${item.eligibility.reasons.join("; ")}` : " · Case review can proceed; benefit calculation still follows the configured cover rules."}</span></div>
          {item.status === "committee_review" && <p className="flex items-center gap-1.5 text-xs text-slate-500"><Users size={14} />{item.committee_review?.votes?.length || 0} committee vote(s) recorded. Your own family claim cannot be voted on.</p>}
          {item.status === "eligibility_check" && <p className="flex items-center gap-1.5 text-xs text-slate-500"><Clock3 size={14} />Benefit calculation is blocked until evidence is verified and cover rules pass. Waiting-period cases remain reportable, but are not payable until eligible.</p>}
          <div className="rounded-xl border border-slate-200 px-4 py-3 dark:border-slate-700">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Verification checklist</p>
            <div className="mt-2 space-y-1.5">
              {[['death_certificate', 'Death certificate'], ['deceased_id', 'Deceased ID'], ['burial_permit', 'Burial permit'], ['relationship_proof', 'Relationship proof'], ['matanga_photo', 'Funeral photo']].map(([type, label]) => {
                const doc = (item.documents || []).find((d) => d.document_type === type);
                const state = doc?.status === 'verified' ? 'verified' : doc ? 'submitted' : 'missing';
                return <div key={type} className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                    <span className={`h-2 w-2 rounded-full ${state === 'verified' ? 'bg-emerald-500' : state === 'submitted' ? 'bg-amber-400' : 'bg-slate-300 dark:bg-slate-600'}`} />
                    {label}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize ${state === 'verified' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : state === 'submitted' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'}`}>{state === 'missing' ? 'not received' : state}</span>
                    {role === 'treasurer' && state === 'submitted' && <button type="button" disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ caseItem: item, action: 'verify-document', documentId: doc._id })} className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200">Verify</button>}
                  </span>
                </div>;
              })}
              <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
                <span className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <span className={`h-2 w-2 rounded-full ${item.home_visit?.completed ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`} />
                  Home visit
                </span>
                {item.home_visit?.completed
                  ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">completed</span>
                  : ["chairperson", "secretary"].includes(role) && <button type="button" disabled={actionMutation.isPending} onClick={() => actionMutation.mutate({ caseItem: item, action: 'home-visit' })} className="rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200">Mark complete</button>}
              </div>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
              <select value={evidenceForms[item._id]?.type || 'death_certificate'} onChange={(event) => setEvidenceForms((current) => ({ ...current, [item._id]: { ...current[item._id], type: event.target.value } }))} aria-label="Evidence type" className="h-10 rounded-lg border border-slate-200 bg-white px-2 text-xs dark:border-slate-700 dark:bg-slate-900">{[['death_certificate', 'Death certificate'], ['burial_permit', 'Burial permit'], ['deceased_id', 'Deceased ID'], ['relationship_proof', 'Relationship proof'], ['matanga_photo', 'Funeral photo'], ['other', 'Other']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
              <input type="url" placeholder="Paste evidence link" value={evidenceForms[item._id]?.url || ''} onChange={(event) => setEvidenceForms((current) => ({ ...current, [item._id]: { ...current[item._id], url: event.target.value } }))} className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-xs dark:border-slate-700 dark:bg-slate-900" />
              <button type="button" disabled={actionMutation.isPending || !evidenceForms[item._id]?.url} onClick={() => actionMutation.mutate({ caseItem: item, action: 'add-document' })} className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Add</button>
            </div>
          </div>
        </article>;
      })}</div>}
    </SectionCard>

    <Dialog open={reportOpen} onClose={() => setReportOpen(false)} title="Report a case for a member" description="This creates a case for leadership review. Eligibility is recorded for the reviewers and checked again before benefits are calculated." icon={FileHeart} size="lg">
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={(event) => { event.preventDefault(); createMutation.mutate(); }}>
        <label className="text-sm font-medium text-slate-700 sm:col-span-2 dark:text-slate-200">Member<select required value={form.membership_id} onChange={(event) => setForm({ ...INITIAL_FORM, membership_id: event.target.value, relationship: form.relationship })} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"><option value="">Choose a member</option>{(membersQuery.data || []).filter((member) => member.status === "active").map((member) => <option key={member._id} value={member._id}>{member.user_id?.name || `${member.user_id?.first_name || "Member"} ${member.user_id?.last_name || ""}`} · {member.membership_number || member._id.slice(-6)}</option>)}</select></label>
        <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Relationship to member<select required value={form.relationship} onChange={(event) => setForm({ ...form, relationship: event.target.value, beneficiary_id: "", first_name: "", last_name: "" })} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900"><option value="self">Member</option><option value="spouse">Spouse</option><option value="child">Child</option><option value="parent">Parent</option><option value="sibling">Sibling</option><option value="dependant">Other dependant</option></select></label>
        {form.membership_id && <div className="space-y-2 sm:col-span-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Registered dependants</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {matchingDeps.map((dep) => {
              const selected = form.beneficiary_id === String(dep._id || dep.id);
              return <button key={String(dep._id || dep.id)} type="button" onClick={() => selectDependant(dep)} className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${selected ? "border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-100 dark:bg-emerald-950/30" : "border-slate-200 bg-white hover:border-emerald-300 dark:border-slate-700 dark:bg-slate-900"}`}>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900 dark:text-white">{depName(dep)}</span><span className="block text-xs text-slate-500">{dep.eligibility_status === "pending_verification" ? "pending confirmation" : "registered dependant"}</span></span>
                {selected && <span className="text-emerald-600">✓</span>}
              </button>;
            })}
            <button type="button" onClick={() => setForm({ ...form, beneficiary_id: "", first_name: "", last_name: "" })} className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${!form.beneficiary_id ? "border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-100 dark:bg-emerald-950/30" : "border-slate-200 bg-white hover:border-emerald-300 dark:border-slate-700 dark:bg-slate-900"}`}>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-slate-900 dark:text-white">Not on the dependants list</span><span className="block text-xs text-slate-500">Report someone not recorded as a dependant</span></span>
              {!form.beneficiary_id && <span className="text-emerald-600">✓</span>}
            </button>
          </div>
        </div>}
        <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Date of death<input required type="date" max={new Date().toISOString().slice(0, 10)} value={form.date_of_death} onChange={(event) => setForm({ ...form, date_of_death: event.target.value })} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" /></label>
        {form.beneficiary_id
          ? <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-sm sm:col-span-2 dark:border-emerald-800 dark:bg-emerald-950/30"><span className="font-semibold text-slate-900 dark:text-white">{depName(matchingDeps.find((d) => String(d._id || d.id) === form.beneficiary_id) || { first_name: form.first_name, last_name: form.last_name })}</span><span className="text-xs text-slate-500">Registered dependant — details come from the cover record.</span></div>
          : <>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Deceased first name<input required={!form.beneficiary_id} maxLength={100} value={form.first_name} onChange={(event) => setForm({ ...form, first_name: event.target.value })} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" /></label>
            <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Deceased last name<input required={!form.beneficiary_id} maxLength={100} value={form.last_name} onChange={(event) => setForm({ ...form, last_name: event.target.value })} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" /></label>
          </>}
        <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Claimant name<input required maxLength={200} value={form.claimant_name} onChange={(event) => setForm({ ...form, claimant_name: event.target.value })} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" /></label>
        <label className="text-sm font-medium text-slate-700 dark:text-slate-200">Claimant phone<input required type="tel" value={form.claimant_phone} onChange={(event) => setForm({ ...form, claimant_phone: event.target.value })} className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-900" /></label>
        <div className="flex justify-end gap-2 border-t border-slate-100 pt-4 sm:col-span-2 dark:border-slate-800"><button type="button" onClick={() => setReportOpen(false)} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200">Cancel</button><button type="submit" disabled={createMutation.isPending || !form.membership_id} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{createMutation.isPending ? "Submitting…" : "Submit report"}</button></div>
      </form>
    </Dialog>
  </div>;
}
