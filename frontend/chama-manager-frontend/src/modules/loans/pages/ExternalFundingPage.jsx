import { useCallback, useEffect, useMemo, useState } from "react";
import { Banknote, ClipboardList, Package, Plus, RefreshCw, ShieldCheck, Trash2, Users } from "lucide-react";
import toast from "react-hot-toast";
import { useWorkspace } from "@/app/hooks/useWorkspace";
import membersService from "@/modules/members/services/members.service";
import externalLoansApi from "@/modules/externalLoans/externalLoans.api";

const money = (v) => `KES ${Number(v || 0).toLocaleString("en-KE", { maximumFractionDigits: 0 })}`;
const inputClass = "mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm dark:border-slate-700 dark:bg-slate-950";
const cardClass = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900";
const pick = (r) => r?._id || r?.id;

function Metric({ title, value, icon: Icon }) {
  return <div className={cardClass}><div className="flex items-center justify-between"><span className="text-xs font-bold uppercase tracking-wide text-slate-500">{title}</span><Icon size={17} className="text-violet-500" /></div><p className="mt-3 text-2xl font-black">{value}</p></div>;
}

function AllocationPlanner({ open, onClose, purpose, members, selectedItems, catalog, catalogLoadError, rows, onChange }) {
  if (!open) return null;
  const add = () => onChange([...rows, { membershipId: "", disbursementType: purpose === "items" ? "item" : "cash", cashAmount: "", itemId: "", quantity: "1", collateralType: "", collateralDescription: "", collateralValue: "" }]);
  const update = (index, key, value) => onChange(rows.map((row, i) => i === index ? { ...row, [key]: value } : row));
  const remove = (index) => onChange(rows.filter((_, i) => i !== index));
  const labelFor = (member) => member.user_id?.name || member.user?.name || member.name || `Member ${String(member._id || member.id).slice(-6)}`;
  const itemFor = (listingId) => catalog.find((item) => String(item.listingId || item.id) === String(listingId));
  const total = rows.reduce((sum, row) => sum + (row.disbursementType === "item"
    ? Number(itemFor(row.itemId)?.wholesalePrice || 0) * Number(row.quantity || 0)
    : Number(row.cashAmount || 0)), 0);
  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4">
    <section className="max-h-[90vh] w-full max-w-3xl space-y-4 overflow-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900">
      <header><p className="text-xs font-bold uppercase tracking-widest text-violet-600">Application plan</p><h2 className="mt-1 text-xl font-black">Assign proposed member allocations</h2><p className="mt-1 text-sm text-slate-500">Recipients will still go through the chama’s individual eligibility check after VeriCircle disburses the loan.</p></header>
      {purpose !== "cash" && !selectedItems.length && catalog.length > 0 && <p role="status" className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-sm font-medium text-violet-900 dark:border-violet-900 dark:bg-violet-950/30 dark:text-violet-100">Choose each member’s cash amount or marketplace item below. The request totals update from your assignments.</p>}
      {purpose !== "cash" && !catalog.length && catalogLoadError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm font-medium text-rose-900 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-100">The item catalog and prices did not load. Refresh the funding page before continuing.</p>}
      {purpose !== "cash" && !catalog.length && !catalogLoadError && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">No eligible catalog items were returned. VeriCircle needs to enable an item, set its wholesale price, and add external-loan stock.</p>}
      {!members.length && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-900 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100">No active members were returned. Refresh the funding page or check the chama member list.</p>}
      {rows.map((row, index) => <div key={`${index}-${row.membershipId}`} className="grid gap-3 rounded-xl border p-3 dark:border-slate-700 md:grid-cols-2">
        <label className="text-xs font-bold">Member<select className={inputClass} value={row.membershipId} onChange={(e) => update(index, "membershipId", e.target.value)}><option value="">Select active member</option>{members.map((member) => <option key={pick(member)} value={pick(member)}>{labelFor(member)}</option>)}</select></label>
        {purpose === "mixed" && <label className="text-xs font-bold">Allocation type<select className={inputClass} value={row.disbursementType} onChange={(e) => update(index, "disbursementType", e.target.value)}><option value="cash">Cash</option><option value="item">Marketplace item</option></select></label>}
        {row.disbursementType === "cash" ? <label className="text-xs font-bold">Proposed amount (KES)<input className={inputClass} type="number" min="1" value={row.cashAmount} onChange={(e) => update(index, "cashAmount", e.target.value)}/></label> : <><label className="text-xs font-bold">Requested item<select className={inputClass} value={row.itemId} onChange={(e) => update(index, "itemId", e.target.value)}><option value="">Select an item</option>{catalog.map((item) => { const listingId = String(item.listingId || item.id); return <option key={listingId} value={listingId}>{item.name || item.title || "Item"} · {money(item.wholesalePrice)} each · {item.availableQuantity ?? 0} available</option>; })}</select></label><label className="text-xs font-bold">Quantity<input className={inputClass} type="number" min="1" max={itemFor(row.itemId)?.availableQuantity || undefined} value={row.quantity} onChange={(e) => update(index, "quantity", e.target.value)}/></label></>}
        <details className="text-xs md:col-span-2"><summary className="cursor-pointer font-bold text-slate-600">Optional pledged collateral</summary><div className="mt-2 grid gap-2 sm:grid-cols-3"><input className={inputClass} placeholder="Collateral type" value={row.collateralType} onChange={(e) => update(index, "collateralType", e.target.value)}/><input className={inputClass} placeholder="Description" value={row.collateralDescription} onChange={(e) => update(index, "collateralDescription", e.target.value)}/><input className={inputClass} type="number" min="0" placeholder="Value (KES)" value={row.collateralValue} onChange={(e) => update(index, "collateralValue", e.target.value)}/></div></details>
        <button type="button" onClick={() => remove(index)} className="justify-self-start text-xs font-bold text-rose-600"><Trash2 size={13} className="mr-1 inline"/>Remove allocation</button>
      </div>)}
      <div className="flex flex-wrap items-center justify-between gap-3"><button type="button" onClick={add} className="rounded-xl border px-3 py-2 text-sm font-bold"><Plus size={15} className="mr-1 inline"/>Add member</button><p className="text-sm font-bold">Planned total: {money(total)}{purpose === "items" ? ` · ${rows.length} allocation${rows.length === 1 ? "" : "s"}` : ""}</p></div>
      {purpose !== "cash" && <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800">{selectedItems.map((selected) => { const assigned = rows.filter((row) => row.disbursementType === "item" && String(row.itemId) === String(selected.listingId)).reduce((sum, row) => sum + Number(row.quantity || 0), 0); const item = itemFor(selected.listingId); return <p key={selected.listingId} className="flex justify-between"><span>{item?.name || item?.title || "Requested item"}</span><b>{assigned} / {selected.quantity} units assigned</b></p>; })}</div>}
      <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="rounded-xl border px-4 py-2 text-sm font-bold">Done</button></div>
    </section>
  </div>;
}

function PlannedAllocations({ request, memberDisbursements, onAssess }) {
  if (!request) return null;
  const rows = memberDisbursements.filter((row) => row.status === "planned" && String(row.externalLoanId?._id || row.externalLoanId) === String(pick(request)));
  return <div className={`${cardClass} border-violet-200 dark:border-violet-900`}>
    <h3 className="font-bold">Planned member allocations</h3>
    <p className="mt-1 text-sm text-slate-500">Each planned recipient needs an eligibility assessment before the allocation can be approved or handed over.</p>
    {rows.length ? <div className="mt-3 space-y-2">{rows.map((row) => {
      const membershipId = row.membershipId?._id || row.membershipId;
      const planned = (request.intendedAllocations || []).find((allocation) => String(allocation.membershipId?._id || allocation.membershipId) === String(membershipId));
      const name = planned?.membershipId?.user_id?.name || row.membershipId?.user_id?.name || row.membershipId?.name || "Member";
      return <div key={pick(row)} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 dark:border-slate-700">
        <div><p className="text-sm font-bold">{name} · {money(row.repaymentObligation?.principal)}</p><p className="text-xs text-slate-500">{row.disbursementType === "item" ? `${row.itemDetails?.itemName || "Item"} × ${row.itemDetails?.quantity}` : "Cash allocation"} · Awaiting eligibility assessment</p></div>
        <button type="button" onClick={() => onAssess({ membershipId, disbursementType: row.disbursementType || "cash", requestedPrincipal: String(row.repaymentObligation?.principal || ""), itemId: row.disbursementType === "item" ? String(row.itemDetails?.itemId || "") : "", quantity: String(row.itemDetails?.quantity || 1) })} className="rounded-lg border border-violet-300 px-3 py-2 text-xs font-bold text-violet-700">Assess this member</button>
      </div>;
    })}</div> : <p className="mt-3 text-sm text-slate-500">No planned allocations for this request. Plans are created when VeriCircle records disbursement.</p>}
  </div>;
}

export default function ExternalFundingPage({ embedded = false }) {
  const { workspaceId, isChama, hasModule } = useWorkspace();
  const [tab, setTab] = useState("requests");
  const [requests, setRequests] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [catalogLoadError, setCatalogLoadError] = useState(false);
  const [report, setReport] = useState(null);
  const [policy, setPolicy] = useState(null);
  const [members, setMembers] = useState([]);
  const [allocations, setAllocations] = useState([]);
  const [memberDisbursements, setMemberDisbursements] = useState([]);
  const [registry, setRegistry] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showApply, setShowApply] = useState(false);
  const [planEditorOpen, setPlanEditorOpen] = useState(false);
  const [planEnabled, setPlanEnabled] = useState(false);
  const [allocationPlan, setAllocationPlan] = useState([]);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ purpose: "cash", requestedAmount: "", cashAmount: "", durationMonths: "12", annualInterestRate: "12", description: "", items: [] });
  const [assessment, setAssessment] = useState({ membershipId: "", disbursementType: "cash", requestedPrincipal: "", declaredMonthlyIncome: "", itemId: "", quantity: "1", notes: "" });
  const [repaymentForm, setRepaymentForm] = useState({ requestId: "", amount: "", method: "bank_transfer", reference: "" });

  const load = useCallback(async () => {
    if (!workspaceId) return;
    setLoading(true);
    try {
      const results = await Promise.allSettled([
        externalLoansApi.chama.list(workspaceId), externalLoansApi.chama.catalog(workspaceId), externalLoansApi.chama.report(workspaceId),
        externalLoansApi.chama.policy(workspaceId), membersService.list("chama", workspaceId), externalLoansApi.chama.memberDisbursements(workspaceId), externalLoansApi.chama.itemRegistry(workspaceId),
      ]);
      const values = results.map((result, index) => {
        if (result.status === "fulfilled") return result.value;
        console.error(`External funding data request ${index + 1} failed`, result.reason);
        return null;
      });
      setCatalogLoadError(results[1].status === "rejected");
      setRequests(values[0] || []); setCatalog(values[1] || []); setReport(values[2] || null); setPolicy(values[3] || null);
      setMembers((values[4] || []).filter((m) => (m.status || "active") === "active")); setMemberDisbursements(values[5] || []); setRegistry(values[6] || []);
      const failedLabels = results.flatMap((result, index) => result.status === "rejected" ? [
        ["funding requests", "item catalog", "portfolio figures", "loan policy", "active members", "member allocations", "item custody registry"][index],
      ] : []);
      if (failedLabels.length) toast.error(`Could not load ${failedLabels.join(", ")}. Other funding data is still available.`);
    } catch (error) { toast.error(error?.response?.data?.message || "Could not load external funding data"); }
    finally { setLoading(false); }
  }, [workspaceId]);
  useEffect(() => { load(); }, [load]);

  const selectedItems = useMemo(() => form.items.filter((x) => Number(x.quantity) > 0), [form.items]);
  const plannedTotal = allocationPlan.reduce((sum, row) => sum + (row.disbursementType === "item"
    ? Number(catalog.find((item) => String(item.listingId || item.id) === String(row.itemId))?.wholesalePrice || 0) * Number(row.quantity || 0)
    : Number(row.cashAmount || 0)), 0);
  const updateAllocationPlan = (rows) => {
    setAllocationPlan(rows);
    if (form.purpose === "cash") return;
    const quantities = new Map();
    let cashTotal = 0;
    rows.forEach((row) => {
      if (form.purpose === "mixed" && row.disbursementType === "cash") {
        cashTotal += Number(row.cashAmount || 0);
        return;
      }
      if (form.purpose === "cash") return;
      const itemId = String(row.itemId || "");
      const quantity = Number(row.quantity || 0);
      if (itemId && quantity > 0) quantities.set(itemId, (quantities.get(itemId) || 0) + quantity);
    });
    setForm((current) => {
      const items = quantities.size || form.purpose === "mixed" ? [...quantities].map(([listingId, quantity]) => ({ listingId, quantity: String(quantity) })) : current.items;
      const itemTotal = items.reduce((sum, row) => sum + Number(catalog.find((item) => String(item.listingId || item.id) === String(row.listingId))?.wholesalePrice || 0) * Number(row.quantity || 0), 0);
      return { ...current, ...(form.purpose === "mixed" ? { cashAmount: String(cashTotal), requestedAmount: String(cashTotal + itemTotal) } : {}), items };
    });
  };
  const planCashTotal = allocationPlan.filter((row) => row.disbursementType === "cash").reduce((sum, row) => sum + Number(row.cashAmount || 0), 0);
  const planComplete = allocationPlan.length > 0 && allocationPlan.every((row) => {
      if (!row.membershipId) return false;
      if (row.disbursementType === "cash") return Number(row.cashAmount) > 0;
      const item = catalog.find((candidate) => String(candidate.listingId || candidate.id) === String(row.itemId));
      return row.itemId && Number.isInteger(Number(row.quantity)) && Number(row.quantity) > 0 && Number(row.quantity) <= Number(item?.availableQuantity || 0);
    }) && (form.purpose === "cash" ? Math.abs(plannedTotal - Number(form.requestedAmount)) <= 0.01 : selectedItems.length > 0 && selectedItems.every((item) => {
      const assigned = allocationPlan.filter((row) => String(row.itemId) === String(item.listingId)).reduce((sum, row) => sum + Number(row.quantity || 0), 0);
      const catalogItem = catalog.find((candidate) => String(candidate.listingId || candidate.id) === String(item.listingId));
      return assigned === Number(item.quantity) && assigned <= Number(catalogItem?.availableQuantity || 0);
    }) && (form.purpose !== "mixed" || (planCashTotal > 0 && Math.abs(planCashTotal - Number(form.cashAmount)) <= 0.01)));
  const requestLoan = async (event) => {
    event.preventDefault();
    if (planEnabled && !planComplete) { toast.error("Finish assigning the full requested amount or item quantity before submitting"); return; }
    setSaving(true);
    try {
      const payload = { purpose: form.purpose, durationMonths: Number(form.durationMonths), annualInterestRate: Number(form.annualInterestRate), description: form.description.trim() };
      if (form.purpose === "cash") payload.requestedAmount = Number(form.requestedAmount);
      if (form.purpose === "mixed") payload.cashAmount = Number(form.cashAmount);
      if (form.purpose !== "cash") payload.items = selectedItems.map(({ listingId, quantity }) => ({ listingId, quantity: Number(quantity) }));
      if (planEnabled) payload.intendedAllocations = allocationPlan.map((row) => ({
        membershipId: row.membershipId,
        disbursementType: row.disbursementType || (form.purpose === "items" ? "item" : "cash"),
        ...(row.disbursementType === "cash" || (form.purpose === "cash" && !row.disbursementType) ? { cashAmount: Number(row.cashAmount) } : { itemDetails: { itemId: row.itemId, quantity: Number(row.quantity) } }),
        pledgedCollateral: { type: row.collateralType, description: row.collateralDescription, declaredValue: row.collateralValue === "" ? null : Number(row.collateralValue) },
      }));
      await externalLoansApi.chama.apply(workspaceId, payload); toast.success("External funding request submitted"); setShowApply(false); setPlanEditorOpen(false); setPlanEnabled(false); setAllocationPlan([]); setForm({ purpose: "cash", requestedAmount: "", cashAmount: "", durationMonths: "12", annualInterestRate: "12", description: "", items: [] }); await load();
    } catch (error) { toast.error(error?.response?.data?.message || "Could not submit funding request"); }
    finally { setSaving(false); }
  };

  const repayVeriCircle = async (event) => {
    event.preventDefault();
    const request = requests.find((row) => String(pick(row)) === String(repaymentForm.requestId));
    if (!request || !(Number(repaymentForm.amount) > 0)) { toast.error("Choose a loan and enter a positive repayment amount"); return; }
    const balance = Math.max(0, Number(request.approvedTerms?.totalRepayable || 0) - (request.repayments || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0));
    if (Number(repaymentForm.amount) > balance) { toast.error(`Repayment cannot exceed the outstanding balance of ${money(balance)}`); return; }
    setSaving(true);
    try { await externalLoansApi.chama.repay(workspaceId, repaymentForm.requestId, { amount: Number(repaymentForm.amount), method: repaymentForm.method, reference: repaymentForm.reference.trim() }); toast.success("Repayment to VeriCircle recorded"); setRepaymentForm({ ...repaymentForm, amount: "", reference: "" }); await load(); }
    catch (error) { toast.error(error?.response?.data?.message || "Could not record repayment"); }
    finally { setSaving(false); }
  };

  const openAllocations = async (request) => {
    setSelected(request);
    try { const rows = await externalLoansApi.chama.assessments(workspaceId, pick(request)); setAllocations(rows || []); setTab("members"); }
    catch (error) { toast.error(error?.response?.data?.message || "Could not load member assessments"); }
  };
  const assess = async (event) => {
    event.preventDefault(); if (!selected) return;
    setSaving(true);
    try {
      const data = { requestedPrincipal: Number(assessment.requestedPrincipal), declaredMonthlyIncome: Number(assessment.declaredMonthlyIncome), notes: assessment.notes };
      if (selected.purpose === "mixed") data.disbursementType = assessment.disbursementType;
      if (selected.purpose === "items" || (selected.purpose === "mixed" && assessment.disbursementType === "item")) { data.itemId = assessment.itemId; data.quantity = Number(assessment.quantity); }
      await externalLoansApi.chama.assessMember(workspaceId, pick(selected), assessment.membershipId, data);
      toast.success("Member eligibility assessment completed"); setAssessment({ membershipId: "", disbursementType: "cash", requestedPrincipal: "", declaredMonthlyIncome: "", itemId: "", quantity: "1", notes: "" }); await openAllocations(selected); await load();
    } catch (error) { toast.error(error?.response?.data?.message || "Assessment failed"); }
    finally { setSaving(false); }
  };
  const approveAllocation = async (row) => {
    const amount = Number(row.requestedPrincipal || 0);
    const firstDueDate = window.prompt("First repayment due date (YYYY-MM-DD)", new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    if (!firstDueDate) return;
    const overrideReason = row.decision === "manual_review" ? window.prompt("This assessment needs manual review. Enter the approval reason:") : "";
    if (row.decision === "manual_review" && !overrideReason?.trim()) return;
    setSaving(true);
    try {
      const payload = { firstDueDate, overrideReason };
      if (row.requestedItemId) payload.disbursementType = "item";
      else { payload.disbursementType = "cash"; payload.cashAmount = amount; }
      if (row.requestedItemId) payload.itemDetails = { itemId: String(row.requestedItemId), quantity: Number(row.requestedQuantity || 1) };
      await externalLoansApi.chama.approveMember(workspaceId, pick(selected), pick(row), payload); toast.success("Member allocation approved"); await openAllocations(selected); await load();
    } catch (error) { toast.error(error?.response?.data?.message || "Could not approve member allocation"); }
    finally { setSaving(false); }
  };

  const bulkApproveEligible = async () => {
    if (!selected) return;
    const eligible = allocations.filter((row) => row.decision === "approve");
    if (!eligible.length) { toast.error("There are no auto-eligible member assessments to approve"); return; }
    if (!window.confirm(`Approve ${eligible.length} eligible member allocation(s)? Manual-review and rejected assessments are excluded.`)) return;
    const firstDueDate = window.prompt("First repayment due date for these members (YYYY-MM-DD)", new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10));
    if (!firstDueDate) return;
    setSaving(true);
    try {
      const result = await externalLoansApi.chama.bulkApproveMembers(workspaceId, pick(selected), eligible.map((row) => ({ assessmentId: pick(row), body: { firstDueDate, disbursementType: row.requestedItemId ? "item" : "cash", ...(row.requestedItemId ? { itemDetails: { itemId: String(row.requestedItemId), quantity: Number(row.requestedQuantity || 1) } } : { cashAmount: Number(row.requestedPrincipal || 0) }) } })));
      if (result.failedCount) { const failures = (result.results || []).filter((item) => !item.success).slice(0, 3).map((item) => item.message).join("; "); toast.error(`${result.approvedCount} approved; ${result.failedCount} failed. ${failures}`); }
      else toast.success(`${result.approvedCount} eligible member allocation(s) approved`);
      await openAllocations(selected); await load();
    } catch (error) { toast.error(error?.response?.data?.message || "Bulk approval failed"); }
    finally { setSaving(false); }
  };

  const handover = async (row) => {
    const payload = { method: row.disbursementType === "item" ? "other" : "cash", reference: window.prompt("Handover reference (optional):") || "" };
    if (row.disbursementType === "item") {
      const units = [];
      for (let i = 0; i < Number(row.itemDetails?.quantity || 1); i += 1) {
        const serialNumber = window.prompt(`Serial number for item ${i + 1}:`);
        if (!serialNumber?.trim()) return;
        const condition = window.prompt(`Condition for item ${i + 1} (new, used, refurbished):`, "new");
        if (!condition) return;
        units.push({ serialNumber, condition: condition.toLowerCase() });
      }
      payload.units = units;
      const threshold = Number(policy?.insuranceRequiredAbove || 100000);
      if (Number(row.repaymentObligation?.principal || 0) >= threshold) {
        const provider = window.prompt("Insurance provider:");
        if (!provider?.trim()) return;
        const policyNumber = window.prompt("Insurance is required. Enter the policy number:");
        if (!policyNumber?.trim()) return;
        const coverageAmount = Number(window.prompt("Insurance coverage amount (KES):", String(row.repaymentObligation.principal)));
        const expiresAt = window.prompt("Insurance expiry date (YYYY-MM-DD):");
        if (!coverageAmount || !expiresAt) return;
        try { await externalLoansApi.chama.insurance(workspaceId, pick(row), { provider, policyNumber, coverageAmount, expiresAt }); }
        catch (error) { toast.error(error?.response?.data?.message || "Could not save the item insurance record"); return; }
      }
    }
    setSaving(true);
    try { await externalLoansApi.chama.handover(workspaceId, pick(row), payload); toast.success("Member handover recorded"); await load(); }
    catch (error) { toast.error(error?.response?.data?.message || "Could not record handover"); }
    finally { setSaving(false); }
  };

  const savePolicy = async (event) => {
    event.preventDefault(); setSaving(true);
    try {
      const payload = Object.fromEntries(Object.entries(policy).filter(([key]) => ["minimumContributionMonths", "minimumTotalContributions", "maximumMemberPrincipal", "maximumDebtToIncomeRatio", "collateralRequiredAbove", "insuranceRequiredAbove", "physicalInventoryCheckIntervalDays", "autoApproveScore", "defaultAfterDays", "delinquencyAlertThresholdDays"].includes(key)).map(([key, value]) => [key, Number(value)]));
      payload.contributionOffsetEnabled = Boolean(policy.contributionOffsetEnabled); const result = await externalLoansApi.chama.updatePolicy(workspaceId, payload); setPolicy(result); toast.success("External loan policy saved");
    } catch (error) { toast.error(error?.response?.data?.message || "Could not save the policy"); }
    finally { setSaving(false); }
  };

  if (!isChama || !hasModule("loans")) return <div className={cardClass}>External funding is available to Chamas with the Loans module enabled.</div>;
  const tabs = [{ id: "requests", label: "Funding requests" }, { id: "members", label: "Member allocations" }, { id: "repayments", label: "Repay VeriCircle" }, { id: "inventory", label: "Item custody" }, { id: "policy", label: "Eligibility policy" }];
  return <main className={`mx-auto max-w-7xl space-y-6 ${embedded ? "" : "p-4 md:p-7"}`}>
    <header className="flex flex-wrap items-end justify-end gap-3">{!embedded && <div className="mr-auto"><p className="text-xs font-bold uppercase tracking-[.18em] text-violet-600">Chama treasury</p><h1 className="mt-1 text-3xl font-black">VeriCircle Funding</h1><p className="mt-1 text-sm text-slate-500">Apply for cash or items and manage member allocations.</p></div>}<div className="flex gap-2"><button onClick={load} className="rounded-xl border px-3 py-2 text-sm"><RefreshCw size={15} className="inline mr-2"/>Refresh</button><button onClick={() => setShowApply(true)} className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white"><Plus size={16} className="inline mr-1"/>New request</button></div></header>
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"><Metric title="Requests" value={report?.summary?.requestCount ?? requests.length} icon={ClipboardList}/><Metric title="Approved principal" value={money(report?.summary?.approvedPrincipal)} icon={Banknote}/><Metric title="External outstanding" value={money(report?.summary?.externalOutstanding)} icon={ShieldCheck}/><Metric title="Member allocations" value={report?.summary?.memberAllocations ?? allocations.length} icon={Users}/></section>
    <nav className="flex gap-2 overflow-auto border-b border-slate-200 dark:border-slate-800">{tabs.map((item) => <button key={item.id} onClick={() => setTab(item.id)} className={`whitespace-nowrap border-b-2 px-3 py-3 text-sm font-bold ${tab === item.id ? "border-violet-600 text-violet-700" : "border-transparent text-slate-500"}`}>{item.label}</button>)}</nav>
    {loading ? <div className={cardClass}>Loading external loan workspace…</div> : null}
    {!loading && tab === "requests" && <section className={cardClass}><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-extrabold">Funding request history</h2><span className="text-xs text-slate-500">Statuses update as VeriCircle reviews requests</span></div>{requests.length ? <div className="space-y-3">{requests.map((r) => <article key={pick(r)} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="font-bold capitalize">{r.purpose} funding · {money(r.requestedAmount)}{r.purpose === "mixed" ? ` · Cash ${money(r.cashAmount)}` : ""}</p><p className="mt-1 text-xs text-slate-500">{r.description} · {new Date(r.createdAt).toLocaleDateString("en-KE")}</p></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold capitalize dark:bg-slate-800">{r.status}</span></div>{r.items?.length ? <p className="mt-2 text-xs text-slate-500">{r.items.map((i) => `${i.itemName} × ${i.quantity}`).join(" · ")}</p> : null}{r.approvedTerms && <p className="mt-2 text-xs">Approved {money(r.approvedTerms.principal)} · {r.approvedTerms.durationMonths} months · {r.approvedTerms.annualInterestRate}% p.a.</p>}{r.status === "disbursed" && <button onClick={() => openAllocations(r)} className="mt-3 rounded-lg bg-violet-50 px-3 py-2 text-xs font-bold text-violet-700 dark:bg-violet-950/40 dark:text-violet-300">Manage member allocations</button>}</article>)}</div> : <p className="py-10 text-center text-sm text-slate-500">No external funding requests yet.</p>}</section>}
    {!loading && tab === "members" && <section className="space-y-4"><div className={cardClass}><h2 className="text-lg font-extrabold">Member allocations</h2><p className="mt-1 text-sm text-slate-500">Choose a disbursed request, assess each eligible member and record cash or item handovers.</p><select className={inputClass} value={selected ? pick(selected) : ""} onChange={async (e) => { const row = requests.find((x) => pick(x) === e.target.value); if (row) await openAllocations(row); }}><option value="">Select a disbursed request</option>{requests.filter((r) => r.status === "disbursed").map((r) => <option key={pick(r)} value={pick(r)}>{r.purpose} · {money(r.requestedAmount)} · {new Date(r.createdAt).toLocaleDateString()}</option>)}</select></div>{selected && <><PlannedAllocations request={selected} memberDisbursements={memberDisbursements} onAssess={(values) => setAssessment((current) => ({ ...current, ...values }))}/><form onSubmit={assess} className={`${cardClass} grid gap-3 md:grid-cols-3`}><h3 className="md:col-span-3 font-bold">Assess a member</h3><select required className={inputClass} value={assessment.membershipId} onChange={(e) => setAssessment({ ...assessment, membershipId: e.target.value })}><option value="">Select member</option>{members.map((m) => <option key={pick(m)} value={pick(m)}>{m.user_id?.name || m.name || m.user?.name || pick(m)}</option>)}</select>{selected.purpose === "mixed" && <select className={inputClass} value={assessment.disbursementType} onChange={(e) => setAssessment({ ...assessment, disbursementType: e.target.value, requestedPrincipal: "", itemId: "", quantity: "1" })}><option value="cash">Cash allocation</option><option value="item">Marketplace item</option></select>}{selected.purpose === "items" || (selected.purpose === "mixed" && assessment.disbursementType === "item") ? <><select required className={inputClass} value={assessment.itemId} onChange={(e) => { const item = selected.items?.find((x) => String(x.listingId) === e.target.value); setAssessment({ ...assessment, itemId: e.target.value, requestedPrincipal: item ? String(item.unitCost) : "" }); }}><option value="">Select item</option>{(selected.items || []).map((i) => <option key={String(i.listingId)} value={String(i.listingId)}>{i.itemName} · {money(i.unitCost)} each</option>)}</select><input className={inputClass} required type="number" min="1" value={assessment.quantity} onChange={(e) => { const qty = e.target.value; const item = selected.items?.find((x) => String(x.listingId) === assessment.itemId); setAssessment({ ...assessment, quantity: qty, requestedPrincipal: item ? String(Number(qty) * Number(item.unitCost)) : "" }); }} placeholder="Quantity"/></> : <input required className={inputClass} type="number" min="1" value={assessment.requestedPrincipal} onChange={(e) => setAssessment({ ...assessment, requestedPrincipal: e.target.value })} placeholder="Requested principal (KES)"/>}<input required className={inputClass} type="number" min="1" value={assessment.declaredMonthlyIncome} onChange={(e) => setAssessment({ ...assessment, declaredMonthlyIncome: e.target.value })} placeholder="Declared monthly income (KES)"/><input className={inputClass} value={assessment.notes} onChange={(e) => setAssessment({ ...assessment, notes: e.target.value })} placeholder="Assessment notes (optional)"/><button disabled={saving} className="h-10 self-end rounded-xl bg-violet-600 px-4 text-sm font-bold text-white disabled:opacity-50">Run eligibility assessment</button></form><div className={cardClass}><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">Member assessments</h3><button disabled={saving || !allocations.some((row) => row.decision === "approve")} onClick={bulkApproveEligible} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Approve all eligible</button></div>{allocations.length ? <div className="space-y-2">{allocations.map((row) => <div key={pick(row)} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 dark:border-slate-700"><div><p className="text-sm font-bold">{row.membershipId?.user_id?.name || row.membership?.user?.name || row.membershipId?.name || "Member"} · {money(row.requestedPrincipal || row.repaymentObligation?.principal)}</p><p className="text-xs text-slate-500">Score {row.riskScore ?? "—"} · {row.decision || row.status} · {row.disbursementType || "assessment"}</p></div>{["approve", "manual_review"].includes(row.decision) && <button disabled={saving} onClick={() => approveAllocation(row)} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white">Approve allocation</button>}</div>)}</div> : <p className="text-sm text-slate-500">No member assessments for this request.</p>}</div></>}{<div className={cardClass}><h3 className="mb-3 font-bold">Approved handovers waiting to be recorded</h3>{memberDisbursements.filter((x) => x.status === "approved").length ? <div className="space-y-2">{memberDisbursements.filter((x) => x.status === "approved").map((row) => <div key={pick(row)} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 dark:border-slate-700"><div className="text-sm font-bold">{row.membershipId?.user_id?.name || "Member"} · {row.disbursementType} · {money(row.repaymentObligation?.principal)}<p className="text-xs font-normal text-slate-500">{row.itemDetails?.itemName || "Cash allocation"} {row.itemDetails?.quantity ? `× ${row.itemDetails.quantity}` : ""}</p></div><button disabled={saving} onClick={() => handover(row)} className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-bold text-white">Record handover</button></div>)}</div> : <p className="text-sm text-slate-500">No approved handovers are waiting.</p>}</div>}</section>}
    {!loading && tab === "repayments" && <section className={`${cardClass} max-w-3xl`}><h2 className="text-lg font-extrabold">Repay VeriCircle</h2><p className="mb-4 mt-1 text-sm text-slate-500">Record a chama repayment against a disbursed external loan. Payments post to the chama ledger and update the repayment schedule.</p><form onSubmit={repayVeriCircle} className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-bold sm:col-span-2">External loan<select required className={inputClass} value={repaymentForm.requestId} onChange={(e) => setRepaymentForm({ ...repaymentForm, requestId: e.target.value, amount: "" })}><option value="">Select an outstanding loan</option>{requests.filter((row) => ["disbursed", "defaulted"].includes(row.status)).map((row) => { const balance = Math.max(0, Number(row.approvedTerms?.totalRepayable || 0) - (row.repayments || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0)); return balance > 0 ? <option key={pick(row)} value={pick(row)}>{row.purpose} · {money(balance)} outstanding · {new Date(row.createdAt).toLocaleDateString()}</option> : null; })}</select></label><label className="text-xs font-bold">Amount (KES)<input required className={inputClass} type="number" min="1" step="0.01" value={repaymentForm.amount} onChange={(e) => setRepaymentForm({ ...repaymentForm, amount: e.target.value })}/></label><label className="text-xs font-bold">Method<select className={inputClass} value={repaymentForm.method} onChange={(e) => setRepaymentForm({ ...repaymentForm, method: e.target.value })}><option value="bank_transfer">Bank transfer</option><option value="cash">Cash</option><option value="mpesa">M-Pesa</option><option value="other">Other</option></select></label><label className="text-xs font-bold sm:col-span-2">Reference (optional)<input className={inputClass} value={repaymentForm.reference} onChange={(e) => setRepaymentForm({ ...repaymentForm, reference: e.target.value })}/></label><button disabled={saving} className="rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2">Record repayment</button></form></section>}
    {!loading && tab === "inventory" && <section className={cardClass}><div className="mb-4"><h2 className="text-lg font-extrabold">External item custody</h2><p className="mt-1 text-sm text-slate-500">Track each loaned unit from VeriCircle to chama custody and its assigned member.</p></div>{registry.length ? <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left text-sm"><thead><tr className="border-b text-xs uppercase text-slate-500"><th className="p-2">Item</th><th className="p-2">Serial / condition</th><th className="p-2">Current location</th><th className="p-2">Assigned member</th><th className="p-2">Last movement</th></tr></thead><tbody>{registry.map((item) => <tr key={pick(item)} className="border-b last:border-0"><td className="p-2 font-bold">{item.itemName}<div className="text-xs font-normal text-slate-500">{item.externalLoanId?.disbursement?.reference || item.externalLoanId?._id || "External loan"} · unit {Number(item.unitIndex) + 1}</div></td><td className="p-2">{item.serialNumber || "Serial pending"}<div className="text-xs text-slate-500">{item.condition || "Condition pending"} · {money(item.unitValue)}</div></td><td className="p-2 capitalize">{item.currentLocation}{item.physicalLocation ? <div className="text-xs text-slate-500">{item.physicalLocation}</div> : null}</td><td className="p-2">{item.membershipId?.user_id?.name || (item.membershipId ? "Assigned" : "Unassigned")}</td><td className="p-2">{item.movementHistory?.length ? new Date(item.movementHistory[item.movementHistory.length - 1].movedAt).toLocaleDateString() : "—"}</td></tr>)}</tbody></table></div> : <p className="py-8 text-center text-sm text-slate-500">No external loan items have been received by this chama yet.</p>}</section>}    {!loading && tab === "policy" && policy && <form onSubmit={savePolicy} className={cardClass}><h2 className="text-lg font-extrabold">Member eligibility policy</h2><p className="mb-5 mt-1 text-sm text-slate-500">These rules run during member assessments. Changes require chama leadership authorization. Members must opt in to contribution offsets, and required dues are always paid first.</p><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[["minimumContributionMonths","Minimum membership (months)"],["minimumTotalContributions","Minimum contributions (KES)"],["maximumMemberPrincipal","Maximum member principal (KES)"],["maximumDebtToIncomeRatio","Maximum debt to income ratio"],["collateralRequiredAbove","Require collateral above (KES)"],["insuranceRequiredAbove","Require insurance above (KES)"],["physicalInventoryCheckIntervalDays","Inventory check interval (days)"],["autoApproveScore","Automatic approval score"],["defaultAfterDays","Default after (days)"],["delinquencyAlertThresholdDays","Escalate overdue after (days)"]].map(([key,label]) => <label key={key} className="text-xs font-bold text-slate-600 dark:text-slate-300">{label}<input className={inputClass} type="number" min={["physicalInventoryCheckIntervalDays","defaultAfterDays","delinquencyAlertThresholdDays"].includes(key) ? "1" : "0"} step={key === "maximumDebtToIncomeRatio" ? "0.01" : "1"} max={key === "maximumDebtToIncomeRatio" ? "1" : ["physicalInventoryCheckIntervalDays","defaultAfterDays","delinquencyAlertThresholdDays"].includes(key) ? "365" : undefined} value={policy[key] ?? ""} onChange={(e) => setPolicy({ ...policy, [key]: e.target.value })}/></label>)}</div><label className="mt-4 flex items-start gap-3 rounded-xl border p-3 text-sm font-bold dark:border-slate-700"><input type="checkbox" checked={Boolean(policy.contributionOffsetEnabled)} onChange={(e) => setPolicy({ ...policy, contributionOffsetEnabled: e.target.checked })}/><span>Allow member-authorized contribution surplus to repay external loans<span className="mt-1 block text-xs font-normal text-slate-500">Offsets apply only after required contribution dues, up to each member’s authorized limit.</span></span></label><button disabled={saving} className="mt-5 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white">Save policy</button></form>}
    {showApply && <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"><form onSubmit={requestLoan} className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900"><div><p className="text-xs font-bold uppercase tracking-widest text-violet-600">VeriCircle funding</p><h2 className="mt-1 text-2xl font-black">New external loan request</h2></div><div className="grid gap-3 sm:grid-cols-2"><label className="text-xs font-bold">Funding type<select className={inputClass} value={form.purpose} onChange={(e) => { const purpose = e.target.value; setPlanEnabled(purpose === "mixed"); setPlanEditorOpen(purpose === "mixed"); setAllocationPlan([]); setForm({ ...form, purpose, requestedAmount: "", cashAmount: "", items: [] }); }}><option value="cash">Cash</option><option value="items">Marketplace items</option><option value="mixed">Cash and marketplace items</option></select></label>{form.purpose === "cash" ? <label className="text-xs font-bold">Amount (KES)<input required className={inputClass} type="number" min="1" value={form.requestedAmount} onChange={(e) => setForm({ ...form, requestedAmount: e.target.value })}/></label> : form.purpose === "mixed" ? <p className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-xs font-medium text-violet-800 dark:border-violet-900 dark:bg-violet-950/30 dark:text-violet-200">Cash amounts are assigned per member in the plan. Marketplace item prices and quantities are added there too.</p> : <div className="text-xs font-bold">Select items{catalog.map((item) => <label key={String(item.listingId || item.id)} className="mt-2 flex items-center justify-between gap-3 rounded-xl border p-3 font-medium dark:border-slate-700"><span><Package size={14} className="mr-1 inline"/>{item.name} · {money(item.wholesalePrice)} · {item.availableQuantity} available</span><input aria-label={`Quantity for ${item.name}`} type="number" min="0" max={item.availableQuantity} value={form.items.find((x) => String(x.listingId) === String(item.listingId || item.id))?.quantity || 0} onChange={(e) => { const id = String(item.listingId || item.id); const next = form.items.filter((x) => String(x.listingId) !== id); if (Number(e.target.value) > 0) next.push({ listingId: id, quantity: e.target.value }); setForm({ ...form, items: next }); }}/></label>)}<p className="mt-2">Selected total: {money(form.purpose === "mixed" ? plannedTotal : selectedItems.reduce((sum, x) => sum + Number(catalog.find((i) => String(i.listingId || i.id) === String(x.listingId))?.wholesalePrice || 0) * Number(x.quantity), 0))}</p></div>}<label className="text-xs font-bold">Repayment term (months)<input required className={inputClass} type="number" min="1" max="120" value={form.durationMonths} onChange={(e) => setForm({ ...form, durationMonths: e.target.value })}/></label><label className="text-xs font-bold">Annual interest (%)<input required className={inputClass} type="number" min="0" max="100" step="0.1" value={form.annualInterestRate} onChange={(e) => setForm({ ...form, annualInterestRate: e.target.value })}/></label></div><div className="rounded-xl border border-violet-200 bg-violet-50 p-3 dark:border-violet-900 dark:bg-violet-950/30"><label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" checked={planEnabled} onChange={(e) => { const enabled = form.purpose === "mixed" || e.target.checked; setPlanEnabled(enabled); if (!enabled) setPlanEditorOpen(false); }} />Plan who should receive this funding</label><p className="mt-1 text-xs text-slate-500">Optional. Selected members still need an individual eligibility assessment after disbursement.</p>{planEnabled && <div className="mt-2 flex items-center gap-3"><button type="button" onClick={() => setPlanEditorOpen(true)} className="rounded-lg bg-violet-600 px-3 py-2 text-xs font-bold text-white">Edit member plan</button><span className={`text-xs font-bold ${planComplete ? "text-emerald-700" : "text-amber-700"}`}>{planComplete ? `Plan total ${money(plannedTotal)} · ready` : `Plan total ${money(plannedTotal)} · finish the assignments`}</span></div>}</div><label className="block text-xs font-bold">Purpose and repayment plan<textarea required rows="3" className={`${inputClass} h-auto py-2`} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })}/></label><div className="flex justify-end gap-2"><button type="button" onClick={() => setShowApply(false)} className="rounded-xl border px-4 py-2 text-sm font-bold">Cancel</button><button disabled={saving || (form.purpose === "items" && !selectedItems.length) || (planEnabled && !planComplete)} className="rounded-xl bg-violet-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Submit request</button></div></form></div>}
    {showApply && <AllocationPlanner open={planEditorOpen} onClose={() => setPlanEditorOpen(false)} purpose={form.purpose} members={members} selectedItems={selectedItems} catalog={catalog} catalogLoadError={catalogLoadError} rows={allocationPlan} onChange={updateAllocationPlan} />}\n  </main>;
}
