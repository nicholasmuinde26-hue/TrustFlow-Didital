import { useState } from "react";
import {
  Building2,
  Store,
  Plus,
  Trash2,
  ClipboardPaste,
  Sparkles,
  Info,
  UserRound,
  Landmark,
  BookUser,
  Users,
  ChevronDown,
} from "lucide-react";
import api from "@/app/services/api";
import { WorkspaceSetupPicker } from '@/modules/workspaces/index.js';

// ============================================================================
// Paste-to-fill parser
// ============================================================================
// Accepts free-form details copied from a doc/WhatsApp/chat, e.g.:
//   Chama Name: Umoja Women Welfare Chama
//   Monthly Contribution: 1000
//   Chairperson: Jane Wanjiru, 0712345678, jane@example.com
//   Treasurer: John Otieno 0722000111
//   Committee: Peter Kamau 0744000333, Grace Wanjiru 0755000444
// Lines may also be bare "Name, phone, email" rows — unlabeled contacts are
// offered to the committee (chama) or owner (business) slots.

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_RE = /(?:\+?254|0)?[17]\d{8}/g;

function normalizePhone(raw) {
  const d = String(raw).replace(/\D/g, "");
  if (d.startsWith("254") && d.length === 12) return "0" + d.slice(3);
  if (d.length === 9) return "0" + d;
  return d || String(raw).trim();
}

function extractContactBits(text) {
  const emails = text.match(EMAIL_RE) || [];
  const rawPhones = text.match(PHONE_RE) || [];
  let rest = text;
  emails.forEach((e) => { rest = rest.split(e).join(" "); });
  rawPhones.forEach((p) => { rest = rest.split(p).join(" "); });
  const name = rest
    .replace(/[,:;|]/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return { name, phones: rawPhones.map(normalizePhone), emails };
}

// Splits one line into contacts. Commas separate fields within a contact
// ("Jane, 0712, jane@x") but also separate contacts ("Peter 0744, Grace
// 0755") — a comma starts a new contact only when the segment carries its
// own name AND contact info while the current one is already complete.
function parseContactsFromLine(line) {
  const segments = line.split(",");
  const contacts = [];
  let cur = { name: "", phones: [], emails: [] };
  const flush = () => {
    if (cur.name || cur.phones.length || cur.emails.length) contacts.push(cur);
    cur = { name: "", phones: [], emails: [] };
  };
  for (const seg of segments) {
    const bits = extractContactBits(seg);
    const hasInfo = bits.phones.length > 0 || bits.emails.length > 0;
    const curHasInfo = cur.phones.length > 0 || cur.emails.length > 0;
    if (hasInfo && curHasInfo && bits.name) {
      flush();
      cur = { name: bits.name, phones: [...bits.phones], emails: [...bits.emails] };
    } else {
      if (bits.name) cur.name = cur.name ? `${cur.name} ${bits.name}` : bits.name;
      cur.phones.push(...bits.phones);
      cur.emails.push(...bits.emails);
    }
  }
  flush();
  return contacts;
}

const ROLE_PATTERNS = [
  [/chair/i, "chairperson"],
  [/treasur/i, "treasurer"],
  [/secretar/i, "secretary"],
  [/owner|proprietor|business\s*head/i, "owner"],
  [/committee|member|official|elder/i, "committee"],
];

const SKIP_LINE = /^(chairperson|chair|treasurer|secretary|committee|members?|officials?|owner|business owner|proprietor|contacts?|details?|management|name)\b/i;

function parsePastedDetails(raw) {
  const out = {
    name: "", entityType: null, monthlySavings: "", category: null,
    chairperson: null, treasurer: null, secretary: null, owner: null,
    committee: [], unassigned: [],
  };
  const bareLines = [];

  for (const rawLine of String(raw || "").split(/\r?\n|;/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const lower = line.toLowerCase();

    // Amount lines: "Monthly contribution: 1000", "KES 500 savings"
    if (/monthly|contribution|savings|amount|\bkes\b|shilling/i.test(lower)) {
      const n = line.replace(/,/g, "").match(/\d+/);
      if (n) { out.monthlySavings = n[0]; continue; }
    }

    // Category lines
    if (/categor/i.test(lower)) {
      if (/retail|shop|store|duka/i.test(lower)) out.category = "retail";
      else if (/restaurant|food|eatery|cafe|hotel|kitchen/i.test(lower)) out.category = "restaurant";
      else if (/rental|rent|property|landlord|housing/i.test(lower)) out.category = "rental";
      else if (/service|salon|cyber|workshop|repair/i.test(lower)) out.category = "service";
      else out.category = "other";
      continue;
    }

    // Entity name: "Chama Name: X", "Name: X", "Business - X"
    const nameMatch = line.match(/(?:chama|business|entity|group|organization|organisation|sacco|cooperative)?\s*name\s*[:\-–]\s*(.+)/i)
      || line.match(/^(?:chama|business|entity)\s*[:\-–]\s*(.+)/i);
    if (nameMatch && !/[\w.+-]+@[\w-]+\.[\w.]+|(?:\+?254|0)?[17]\d{8}/.test(nameMatch[1])) {
      out.name = nameMatch[1].replace(/^["']|["']$/g, "").trim();
      continue;
    }

    // Entity type hints
    if (/\bbusiness\b|\bshop\b|\bstore\b|\bcompany\b|\bltd\b/i.test(lower) && !out.entityType) {
      if (/chama|sacco|cooperative|welfare|group/i.test(lower)) out.entityType = "chama";
      else if (/business|shop|store|company|ltd/i.test(lower)) out.entityType = "business";
    }

    // Role-labeled contact lines
    const roleHit = ROLE_PATTERNS.find(([re]) => re.test(lower));
    if (roleHit) {
      const role = roleHit[1];
      const body = line.replace(/^[^:：\-–]*[:：\-–]\s*/, "");
      const contacts = parseContactsFromLine(body || line);
      contacts.forEach((c, i) => {
        if (role === "committee") out.committee.push(c);
        else if (i === 0) out[role] = c;
        else out.committee.push(c); // extra contacts on an official line → committee
      });
      continue;
    }

    // Unlabeled lines: contacts or a bare entity name. Name-only fragments
    // are name candidates, not contacts — a committee row needs a phone
    // or email anyway.
    const contacts = parseContactsFromLine(line);
    const withInfo = contacts.filter((c) => c.phones.length || c.emails.length);
    const nameOnly = contacts.filter((c) => !c.phones.length && !c.emails.length && c.name && c.name.length > 2);
    if (withInfo.length) {
      withInfo.forEach((c) => out.unassigned.push(c));
      nameOnly.forEach((c) => bareLines.push(c.name));
    } else if (!out.name && line.length > 3 && !SKIP_LINE.test(line)) {
      bareLines.push(line);
    }
  }

  if (!out.name && bareLines.length) out.name = bareLines[0].replace(/^["']|["']$/g, "").trim();
  return out;
}

function contactToFields(c) {
  if (!c) return {};
  return {
    name: c.name || "",
    phone: c.phones[0] || "",
    email: c.emails[0] || "",
  };
}

const EMPTY_CONTACT = { name: "", phone: "", email: "" };
const EMPTY_COMMITTEE = { name: "", phone: "", email: "", role: "Committee Member" };

// ============================================================================
// Page
// ============================================================================

export default function AdminCreateEntityPage() {
  const [entityType, setEntityType] = useState("chama");
  const [name, setName] = useState("");
  const [category, setCategory] = useState("standard");
  const [setup, setSetup] = useState({ preset: "", modules: [], organizationFamily: "chama", organizationType: "custom", moduleLabels: {} });
  const [monthlySavings, setMonthlySavings] = useState(1000);

  const [chairperson, setChairperson] = useState({ ...EMPTY_CONTACT });
  const [treasurer, setTreasurer] = useState({ ...EMPTY_CONTACT });
  const [secretary, setSecretary] = useState({ ...EMPTY_CONTACT });
  const [committeeMembers, setCommitteeMembers] = useState([
    { ...EMPTY_COMMITTEE },
    { ...EMPTY_COMMITTEE },
    { ...EMPTY_COMMITTEE },
  ]);
  const [businessOwner, setBusinessOwner] = useState({ ...EMPTY_CONTACT });

  const [pasteText, setPasteText] = useState("");
  const [pasteSummary, setPasteSummary] = useState("");
  const [pasteOpen, setPasteOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [officialsOpen, setOfficialsOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  // ---------- paste-to-fill ----------

  function mergeContact(current, incoming) {
    const fields = contactToFields(incoming);
    const merged = { ...current };
    ("name", "phone", "email").forEach((k) => {
      if (fields[k]) merged[k] = fields[k];
    });
    return merged;
  }

  function applyParsed(parsed) {
    const filled = [];
    const isChama = parsed.entityType !== "business";

    if (parsed.entityType === "business") {
      setEntityType("business");
      setCategory((prev) => (prev === "standard" ? "retail" : prev));
      filled.push("type");
    } else if (parsed.entityType === "chama") {
      setEntityType("chama");
      filled.push("type");
    }

    if (parsed.name) { setName(parsed.name); filled.push("name"); }
    if (parsed.monthlySavings) { setMonthlySavings(Number(parsed.monthlySavings) || 1000); filled.push("contribution"); }
    if (parsed.category) { setCategory(parsed.category); filled.push("category"); }

    const officials = [
      ["chairperson", setChairperson, "chairperson"],
      ["treasurer", setTreasurer, "treasurer"],
      ["secretary", setSecretary, "secretary"],
      ["owner", setBusinessOwner, "owner"],
    ];
    officials.forEach(([key, setter, label]) => {
      if (!parsed[key]) return;
      setter((prev) => mergeContact(prev, parsed[key]));
      filled.push(label);
    });

    // Committee pool: labeled committee contacts + unassigned leftovers.
    // For business workspaces unassigned contacts go to the owner instead.
    let pool = [...parsed.committee];
    if (isChama) pool = pool.concat(parsed.unassigned);
    else if (!parsed.owner && parsed.unassigned.length) {
      setBusinessOwner((prev) => mergeContact(prev, parsed.unassigned[0]));
      filled.push("owner");
      pool = parsed.unassigned.slice(1);
    }

    if (pool.length) {
      setOfficialsOpen(true);
      const rows = pool.slice(0, 5).map((c) => ({
        name: c.name || "",
        phone: c.phones[0] || "",
        email: c.emails[0] || "",
        role: "Committee Member",
      }));
      setCommitteeMembers((prev) => {
        // Fill existing empty slots first, then append — never drop rows
        // the admin already typed.
        const next = prev.map((row) => ({ ...row }));
        let ri = 0;
        rows.forEach((r) => {
          while (ri < next.length && (next[ri].phone || next[ri].email || next[ri].name)) ri++;
          if (ri < next.length) { next[ri] = { ...next[ri], ...Object.fromEntries(Object.entries(r).filter(([, v]) => v)) }; ri++; }
          else if (next.length < 5) next.push(r);
        });
        return next.length ? next : [{ ...EMPTY_COMMITTEE }];
      });
      filled.push(`${pool.length} contact${pool.length > 1 ? "s" : ""}`);
    }

    if (parsed.chairperson || parsed.treasurer || parsed.secretary || parsed.owner) setOfficialsOpen(true);

    setPasteSummary(
      filled.length
        ? `Filled: ${filled.join(", ")}. Review the fields below, then create.`
        : "Nothing recognizable found — try including names, phones (07…), emails, and role labels."
    );
    setPasteText("");
  }

  function handlePasteFill() {
    setError("");
    setNotice("");
    const parsed = parsePastedDetails(pasteText);
    if (!pasteText.trim()) { setPasteSummary("Paste the details first."); return; }
    applyParsed(parsed);
  }

  async function handlePasteFromClipboard() {
    try {
      const text = await navigator.clipboard.readText();
      if (text) { setPasteText(text); setPasteSummary(""); }
      else setPasteSummary("Clipboard is empty.");
    } catch {
      setPasteSummary("Clipboard access blocked — paste manually into the box.");
    }
  }

  // ---------- committee row helpers ----------

  function addCommitteeMember() {
    setCommitteeMembers((prev) => [...prev, { ...EMPTY_COMMITTEE }]);
  }

  function removeCommitteeMember(idx) {
    setCommitteeMembers((prev) => (prev.length > 3 ? prev.filter((_, i) => i !== idx) : prev));
  }

  function setCommitteeRow(idx, row) {
    setCommitteeMembers((prev) => prev.map((cm, i) => (i === idx ? { ...cm, ...row } : cm)));
  }

  // ---------- submit ----------

  async function handleCreate(e) {
    e.preventDefault();
    setError("");
    setNotice("");

    if (!name.trim()) {
      setError("Please provide an entity name.");
      return;
    }

    setLoading(true);

    try {
      if (entityType === "chama") {
        if (!chairperson.phone && !chairperson.email) {
          setOfficialsOpen(true);
          setError("Chairperson phone number or email is required.");
          setLoading(false);
          return;
        }
        if (!treasurer.phone && !treasurer.email) {
          setOfficialsOpen(true);
          setError("Treasurer phone number or email is required.");
          setLoading(false);
          return;
        }
        if (!secretary.phone && !secretary.email) {
          setOfficialsOpen(true);
          setError("Secretary phone number or email is required.");
          setLoading(false);
          return;
        }

        const validCommittee = committeeMembers
          .map((cm) => cm.phone || cm.email || cm.name)
          .filter(Boolean);
        if (validCommittee.length < 3) {
          setOfficialsOpen(true);
          setError("At least 3 Committee Members (phone or email) are required.");
          setLoading(false);
          return;
        }

        await api.post("/chamas", {
          name: name.trim(),
          monthlySavings: Number(monthlySavings) || 1000,
          chamaType: setup.modules.includes("burial_welfare") ? "burial" : "standard",
          organizationFamily: setup.organizationFamily,
          organizationType: setup.organizationType,
          workspaceModules: setup.modules.length
            ? { preset: setup.preset, modules: setup.modules, moduleLabels: setup.moduleLabels }
            : undefined,
          visibility: "public",
          chairpersonInput: chairperson.phone || chairperson.email,
          chairpersonName: chairperson.name || "Chairperson",
          chairpersonPhone: chairperson.phone,
          chairpersonEmail: chairperson.email,
          treasurerInput: treasurer.phone || treasurer.email,
          treasurerName: treasurer.name || "Treasurer",
          treasurerPhone: treasurer.phone,
          treasurerEmail: treasurer.email,
          secretaryInput: secretary.phone || secretary.email,
          secretaryName: secretary.name || "Secretary",
          secretaryPhone: secretary.phone,
          secretaryEmail: secretary.email,
          committeeInputs: validCommittee,
        });

        setNotice(
          `Chama "${name}" created successfully! The designated Chairperson (${chairperson.name || chairperson.phone}) and management team can now log in or register to access their workspace.`
        );
      } else if (entityType === "business") {
        if (!businessOwner.phone && !businessOwner.email) {
          setOfficialsOpen(true);
          setError("Business Owner phone number or email is required.");
          setLoading(false);
          return;
        }

        await api.post("/businesses", {
          name: name.trim(),
          category,
          category_label: category,
          ownerInput: businessOwner.phone || businessOwner.email,
          ownerName: businessOwner.name || "Business Owner",
          ownerPhone: businessOwner.phone,
          ownerEmail: businessOwner.email,
        });

        setNotice(
          `Business "${name}" created successfully! The client owner (${businessOwner.name || businessOwner.phone}) can now log in or register to access their business dashboard.`
        );
      }

      setName("");
      setChairperson({ ...EMPTY_CONTACT });
      setTreasurer({ ...EMPTY_CONTACT });
      setSecretary({ ...EMPTY_CONTACT });
      setCommitteeMembers([{ ...EMPTY_COMMITTEE }, { ...EMPTY_COMMITTEE }, { ...EMPTY_COMMITTEE }]);
      setBusinessOwner({ ...EMPTY_CONTACT });
      setPasteText("");
      setPasteSummary("");
    } catch (err) {
      setError(
        err?.response?.data?.message ||
          "Failed to create workspace. Please check all official contact inputs."
      );
    } finally {
      setLoading(false);
    }
  }

  // ---------- shared styles ----------

  const inputCls =
    "w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium outline-none transition focus:border-violet-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white";
  const cellInputCls =
    "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium outline-none transition focus:border-violet-600 dark:border-slate-700 dark:bg-slate-900 dark:text-white";

  const ROLE_META = {
    chairperson: { label: "Chairperson", icon: UserRound, badge: "bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-300" },
    treasurer: { label: "Treasurer", icon: Landmark, badge: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300" },
    secretary: { label: "Secretary", icon: BookUser, badge: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300" },
    owner: { label: "Owner", icon: UserRound, badge: "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300" },
    committee: { label: "Committee", icon: Users, badge: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" },
  };

  function OfficialRow({ roleKey, value, onChange, removable, onRemove, index }) {
    const meta = ROLE_META[roleKey];
    const Icon = meta.icon;
    return (
      <tr className="border-t border-slate-100 align-top dark:border-slate-800">
        <td className="px-3 py-2.5">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide ${meta.badge}`}>
            <Icon size={11} />
            {meta.label}{index !== undefined ? ` ${index + 1}` : ""}
          </span>
        </td>
        <td className="px-2 py-2">
          <input type="text" placeholder="Full name" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} className={cellInputCls} />
        </td>
        <td className="px-2 py-2">
          <input type="text" placeholder="07XXXXXXXX" value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} className={cellInputCls} />
        </td>
        <td className="px-2 py-2">
          <input type="email" placeholder="Email (optional)" value={value.email} onChange={(e) => onChange({ ...value, email: e.target.value })} className={cellInputCls} />
        </td>
        <td className="px-2 py-2 text-right">
          {removable ? (
            <button type="button" onClick={onRemove} className="p-1.5 text-slate-300 hover:text-red-500 transition" title="Remove">
              <Trash2 size={15} />
            </button>
          ) : null}
        </td>
      </tr>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-black text-slate-900 dark:text-white">
          Create Chama or Business for Client
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Admin privilege: create a Chama or Business and assign client management. Contribution Groups must be requested by their organizer and reviewed before activation.
        </p>
      </div>

      {/* Advisory Note */}
      <div className="flex items-start gap-3 rounded-2xl border border-blue-200 bg-blue-50/80 p-4 text-xs text-blue-900 dark:border-blue-900/50 dark:bg-blue-950/40 dark:text-blue-200">
        <Info size={18} className="shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
        <div className="leading-relaxed">
          <span className="font-bold">Client Provisioning Mode: </span>
          Enter the client's Chairperson and governance management below — or paste the whole details block and we'll fill it for you. When created, the management team can register or log in with their phone/email and select this workspace from their dropdown.
        </div>
      </div>

      {notice && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-xs font-semibold text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
          {error}
        </div>
      )}

      <form onSubmit={handleCreate} className="space-y-4">
        {/* ============ Quick paste fill (fast path) ============ */}
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
          <button
            type="button"
            onClick={() => setPasteOpen((o) => !o)}
            className="flex w-full items-center justify-between gap-3 text-left"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Sparkles size={15} className="shrink-0 text-emerald-600" />
              <span className="text-sm font-black text-slate-900 dark:text-white">Quick fill — paste client details</span>
              {!pasteOpen && pasteSummary && (
                <span className="truncate text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">{pasteSummary}</span>
              )}
            </span>
            <ChevronDown size={16} className={`shrink-0 text-emerald-700 transition-transform ${pasteOpen ? "rotate-180" : ""}`} />
          </button>
          {!pasteOpen && (
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Paste the whole details block — names, phones, emails and role labels are detected and placed automatically.
            </p>
          )}
          {pasteOpen && (
            <div className="mt-3 space-y-2.5">
              <textarea
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                rows={4}
                placeholder={"Chama Name: Umoja Women Welfare Chama\nMonthly Contribution: 1000\nChairperson: Jane Wanjiru, 0712345678, jane@example.com\nTreasurer: John Otieno 0722000111\nSecretary: Mary Achieng 0733000222\nCommittee: Peter Kamau 0744000333, Grace Wanjiru 0755000444, Samuel Njoroge 0766000555"}
                className="w-full rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5 font-mono text-xs leading-relaxed outline-none transition focus:border-emerald-600 dark:border-emerald-900/60 dark:bg-slate-900 dark:text-slate-200"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePasteFill}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-emerald-700"
                >
                  <ClipboardPaste size={14} /> Fill form from paste
                </button>
                <button
                  type="button"
                  onClick={handlePasteFromClipboard}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-white px-4 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-50 dark:border-emerald-800 dark:bg-slate-900 dark:text-emerald-300"
                >
                  Paste from clipboard
                </button>
                {pasteSummary && (
                  <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">{pasteSummary}</span>
                )}
              </div>
            </div>
          )}
        </section>

        {/* ============ Entity details ============ */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-slate-900 dark:text-white">Entity details</h2>
            <div className="flex rounded-xl border border-slate-200 p-0.5 dark:border-slate-700">
              {[
                { type: "chama", label: "Chama", icon: Building2 },
                { type: "business", label: "Business", icon: Store },
              ].map((et) => {
                const Icon = et.icon;
                const isSelected = entityType === et.type;
                return (
                  <button
                    key={et.type}
                    type="button"
                    onClick={() => {
                      setEntityType(et.type);
                      if (et.type === "chama") setCategory("standard");
                      else if (et.type === "business") setCategory("retail");
                    }}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      isSelected
                        ? "bg-violet-600 text-white"
                        : "text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200"
                    }`}
                  >
                    <Icon size={13} />
                    {et.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
              {entityType === "chama" ? "Chama Name *" : "Business Name *"}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={entityType === "chama" ? "e.g. Umoja Women Welfare Chama" : "e.g. Nairobi Hardware & Supplies"}
              className={inputCls}
            />
          </div>

          {entityType === "chama" && (
            <>
              <div className="max-w-[220px]">
                <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Monthly Contribution (KES)
                </label>
                <input
                  type="number"
                  min={100}
                  value={monthlySavings}
                  onChange={(e) => setMonthlySavings(e.target.value)}
                  className={inputCls}
                />
              </div>
              <button
                type="button"
                onClick={() => setSetupOpen((o) => !o)}
                className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-left transition hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/60"
              >
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Workspace setup — modules &amp; organization
                </span>
                <ChevronDown size={15} className={`text-slate-400 transition-transform ${setupOpen ? "rotate-180" : ""}`} />
              </button>
              {setupOpen && (
                <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
                  <WorkspaceSetupPicker
                    value={setup}
                    onChange={setSetup}
                    defaultPreset="standard"
                    showOrganization
                    allowRename
                  />
                </div>
              )}
            </>
          )}

          {entityType === "business" && (
            <div className="max-w-[280px]">
              <label className="mb-1 block text-xs font-bold text-slate-700 dark:text-slate-300">Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
                <option value="retail">Retail / Shop</option>
                <option value="restaurant">Restaurant / Eatery</option>
                <option value="rental">Property Rental</option>
                <option value="service">Services</option>
                <option value="other">Other</option>
              </select>
            </div>
          )}
        </section>

        {/* ============ Officials (collapsible) ============ */}
        <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-5">
          <button
            type="button"
            onClick={() => setOfficialsOpen((o) => !o)}
            className="flex w-full items-center justify-between gap-3 text-left"
          >
            <span className="min-w-0">
              <span className="block text-sm font-black text-slate-900 dark:text-white">
                {entityType === "chama" ? "Designate management (clients)" : "Designate client owner"}
              </span>
              {!officialsOpen && (
                <span className="mt-1 flex flex-wrap items-center gap-1.5">
                  {entityType === "chama" ? (
                    [
                      ["Chair", chairperson],
                      ["Treasurer", treasurer],
                      ["Secretary", secretary],
                    ].map(([label, c]) => (
                      <span
                        key={label}
                        className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ${
                          c.phone || c.email || c.name
                            ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                            : "bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500"
                        }`}
                      >
                        {label}{c.phone || c.email || c.name ? " ✓" : " —"}
                      </span>
                    ))
                  ) : (
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ${
                        businessOwner.phone || businessOwner.email || businessOwner.name
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500"
                      }`}
                    >
                      Owner{businessOwner.phone || businessOwner.email || businessOwner.name ? " ✓" : " —"}
                    </span>
                  )}
                  {entityType === "chama" && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      Committee {committeeMembers.filter((cm) => cm.phone || cm.email || cm.name).length}/3+
                    </span>
                  )}
                </span>
              )}
            </span>
            <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${officialsOpen ? "rotate-180" : ""}`} />
          </button>

          {officialsOpen && (
            <div className="mt-4 space-y-4">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {entityType === "chama"
                  ? "Phone or email is required for each official. Committee needs at least 3 contacts."
                  : "Phone or email is required for the owner."}
              </p>

              <div className="flex items-center justify-between">
                {entityType === "chama" && (
                  <button
                    type="button"
                    onClick={addCommitteeMember}
                    disabled={committeeMembers.length >= 5}
                    className="inline-flex items-center gap-1 text-xs font-bold text-violet-600 hover:text-violet-700 disabled:opacity-40"
                  >
                    <Plus size={14} /> Add committee member
                  </button>
                )}
                <span className="ml-auto" />
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                <table className="w-full min-w-[560px] border-collapse text-left">
                  <thead>
                    <tr className="bg-slate-50 text-[10px] font-black uppercase tracking-wider text-slate-400 dark:bg-slate-800/60 dark:text-slate-500">
                      <th className="px-3 py-2">Role</th>
                      <th className="px-2 py-2">Name</th>
                      <th className="px-2 py-2">Phone</th>
                      <th className="px-2 py-2">Email</th>
                      <th className="w-10 px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {entityType === "chama" ? (
                      <>
                        <OfficialRow roleKey="chairperson" value={chairperson} onChange={setChairperson} />
                        <OfficialRow roleKey="treasurer" value={treasurer} onChange={setTreasurer} />
                        <OfficialRow roleKey="secretary" value={secretary} onChange={setSecretary} />
                        {committeeMembers.map((cm, i) => (
                          <OfficialRow
                            key={i}
                            roleKey="committee"
                            index={i}
                            value={cm}
                            onChange={(v) => setCommitteeRow(i, v)}
                            removable={committeeMembers.length > 3}
                            onRemove={() => removeCommitteeMember(i)}
                          />
                        ))}
                      </>
                    ) : (
                      <OfficialRow roleKey="owner" value={businessOwner} onChange={setBusinessOwner} />
                    )}
                  </tbody>
                </table>
              </div>

              {entityType === "chama" && committeeMembers.length < 3 && (
                <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                  {3 - committeeMembers.length} more committee contact{3 - committeeMembers.length > 1 ? "s" : ""} needed (min 3).
                </p>
              )}
            </div>
          )}
        </section>

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-2xl bg-violet-600 py-3.5 text-sm font-bold text-white shadow-lg shadow-violet-600/20 transition hover:bg-violet-700 disabled:opacity-50"
        >
          {loading ? "Creating Workspace..." : "Create Workspace for Client"}
        </button>
      </form>
    </div>
  );
}
