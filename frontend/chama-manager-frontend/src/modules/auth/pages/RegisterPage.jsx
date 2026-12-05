import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Building2,
  Store,
  Wallet,
  ArrowRight,
  PlusCircle,
  Users,
  UserPlus,
  UsersRound,
  PiggyBank,
  Sparkles,
} from "lucide-react";
import useAuth from "@/app/hooks/useAuth";
import useWorkspace from "@/app/hooks/useWorkspace";
import workspaceService from "@/app/services/workspace.service";
import api from "@/app/services/api";
import AuthLayout from "@/layouts/AuthLayout";
import AuthCard from "@/modules/auth/components/AuthCard";
import OtpInput from "@/modules/auth/components/OtpInput";
import OtpChannelSelect from "@/modules/auth/components/OtpChannelSelect";
import Input from "@/shared/components/ui/Input/Input";
import Button from "@/shared/components/ui/Button";
import { WorkspaceRequestModal } from '@/modules/workspaces/index.js';

/* ============================================================
   WORKSPACE TYPE HELPERS — same normalization used on LoginPage
   and across the workspace switcher / hub, so a workspace lands
   in the same bucket here as it does everywhere else.
============================================================ */

const TYPE_META = {
  chama: { label: "Chama", icon: Building2 },
  business: { label: "Business", icon: Store },
  contribution: { label: "Contribution Group", icon: Wallet },
};

function normalizeType(type) {
  const t = String(type || "").toLowerCase();
  if (t === "business") return "business";
  if (t === "contribution-group" || t === "contribution_group" || t === "contribution") {
    return "contribution";
  }
  return "chama";
}

// Kenyan phone normalization: accepts 07XXXXXXXX, 01XXXXXXXX, +254...,
// 254... and returns the 254XXXXXXXXX form the backend expects.
function normalizeKenyanPhone(raw) {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.startsWith("00254")) d = d.slice(2);
  if (d.startsWith("0")) d = `254${d.slice(1)}`;
  if (/^[17]\d{8}$/.test(d)) d = `254${d}`;
  return d;
}

const isKenyanPhone = (p) => /^254[17]\d{8}$/.test(p);
const maskPhone = (p) => (p ? `+${p.slice(0, 3)} *** *** ${p.slice(-3)}` : "");

const RESEND_SECONDS = 30;

// The four "what brings you here?" cards — mapped onto signup_intent.
const INTENTS = [
  { id: "invited", label: "I was invited or have a code", desc: "Someone invited you, or you have a group code", icon: UserPlus },
  { id: "join", label: "Join my group", desc: "Find and request to join an existing group", icon: UsersRound },
  { id: "create", label: "Start a group or business", desc: "Create a chama, contribution group or business", icon: Sparkles },
  { id: "personal", label: "Just manage my money", desc: "Personal budget, bills and goals — no group needed", icon: PiggyBank },
];

export default function RegisterPage() {
  const { verifyOtp, sendOtp, completeProfile, setSuppressGuestRedirect } = useAuth();
  const { selectWorkspace } = useWorkspace();
  const navigate = useNavigate();
  const location = useLocation();
  // Phone-first flow: phone -> otp -> profile (new accounts only)
  //   -> invite (phone-bound invites waiting) -> workspace/onboarding.
  const [step, setStep] = useState("phone");
  const [phoneInput, setPhoneInput] = useState("");
  const [phone, setPhone] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [channel, setChannel] = useState("sms");
  const [needsProfile, setNeedsProfile] = useState(false);
  const [profile, setProfile] = useState({ name: "", birthYear: "", intent: "" });
  const [invitations, setInvitations] = useState([]);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  // Workspace-picker / onboarding state (kept from the previous flow).
  const [myWorkspaces, setMyWorkspaces] = useState([]);
  const [workspacesLoading, setWorkspacesLoading] = useState(false);
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState("");
  const [onboardingType, setOnboardingType] = useState("chama");
  const [directoryItems, setDirectoryItems] = useState([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [directorySearch, setDirectorySearch] = useState("");
  const [isRequestModalOpen, setIsRequestModalOpen] = useState(false);
  const directoryReqId = useRef(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return () => setSuppressGuestRedirect?.(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Resend countdown on the OTP step.
  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const hasExplicitRedirect = Boolean(location.state?.from);
  const redirectTo = location.state?.from
    ? `${location.state.from.pathname || "/home"}${location.state.from.search || ""}`
    : "/home";

  const otpDest = channel === "email" ? phone : maskPhone(phone);

  function applySendOtpResult(res) {
    if (res?.phone) setPhone(res.phone);
    if (res?.channel) setChannel(res.channel);
    setNeedsProfile(Boolean(res?.needsProfile));
    // Prefill (don't skip) the name — a provisioned member confirms or
    // corrects what the admin typed.
    if (res?.profileName) {
      setProfile((p) => (p.name.trim() ? p : { ...p, name: res.profileName }));
    }
    let noticeText = res?.message || `Security code sent to ${otpDest || "your phone"}`;
    if (res?.devOtp) {
      noticeText += res?.demoAutofill ? " (code auto-filled for this demo)" : ` (Dev Code: ${res.devOtp})`;
      setOtpCode(res.devOtp);
    }
    setNotice(noticeText);
    setResendIn(RESEND_SECONDS);
  }

  // ------------------------------------------------------------------
  // STEP 1: phone number -> OTP (works for brand-new AND returning
  // users: sendOtp creates a stub for unknown numbers, and returning
  // users get the same passwordless code path).
  // ------------------------------------------------------------------
  async function handlePhoneSubmit(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    const formatted = normalizeKenyanPhone(phoneInput);
    if (!isKenyanPhone(formatted)) {
      setError("Enter a valid Kenyan phone number, e.g. 0712 345 678.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await sendOtp({ phone: formatted, channel });
      setPhone(formatted);
      applySendOtpResult(res);
      setStep("otp");
    } catch (err) {
      setError(err?.response?.data?.message || "Couldn't send a code to that number.");
    } finally {
      setSubmitting(false);
    }
  }

  // ------------------------------------------------------------------
  // STEP 2: 6-digit OTP -> tokens. New accounts then collect profile.
  // ------------------------------------------------------------------
  async function handleOtpSubmit(code) {
    const otp = typeof code === "string" ? code : otpCode;
    if (String(otp).length !== 6) return;
    setError("");
    setSubmitting(true);
    setSuppressGuestRedirect?.(true);
    try {
      await verifyOtp({ identifier: phone, phone, otpCode: otp });
      if (needsProfile) {
        setStep("profile");
      } else {
        await routeAfterAuth();
      }
    } catch (err) {
      setError(err?.response?.data?.message || "Invalid or expired code. Check it and try again.");
      setOtpCode("");
      setSuppressGuestRedirect?.(false);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleResendOtp() {
    if (resendIn > 0 || submitting) return;
    setError("");
    setNotice("");
    setSubmitting(true);
    try {
      const res = await sendOtp({ phone, channel });
      applySendOtpResult(res);
    } catch (err) {
      setError(err?.response?.data?.message || "Failed to resend the code.");
    } finally {
      setSubmitting(false);
    }
  }

  // ------------------------------------------------------------------
  // STEP 3 (new accounts): "What should we call you?" + birth year +
  // intent. completeProfile is idempotent.
  // ------------------------------------------------------------------
  async function handleProfileSubmit(event) {
    event.preventDefault();
    setError("");
    if (profile.name.trim().length < 2) {
      setError("Please tell us what to call you.");
      return;
    }
    if (!profile.birthYear) {
      setError("Birth year helps us apply the right account limits.");
      return;
    }
    setSubmitting(true);
    try {
      await completeProfile({
        name: profile.name.trim(),
        birthYear: Number(profile.birthYear),
        intent: profile.intent || undefined,
      });
      await routeAfterAuth();
    } catch (err) {
      setError(err?.response?.data?.message || "Couldn't save your profile.");
    } finally {
      setSubmitting(false);
    }
  }

  // ------------------------------------------------------------------
  // STEP 4: phone-bound invitations addressed to this number get an
  // accept sheet before generic workspace routing.
  // ------------------------------------------------------------------
  async function routeAfterAuth() {
    if (hasExplicitRedirect) {
      navigate(redirectTo, { replace: true });
      return;
    }
    try {
      const res = await api.get("/chama-invitations/mine/invitations");
      const list = res.data?.data?.invitations || res.data?.invitations || [];
      if (list.length > 0) {
        setInvitations(list);
        setStep("invite");
        return;
      }
    } catch {
      // Invitations are best-effort — never block sign-up on them.
    }
    await finishRegistration();
  }

  async function respondToInvite(invitationId, action) {
    setInviteBusy(true);
    setError("");
    try {
      await api.patch(`/chama-invitations/${invitationId}/respond`, { action });
      await finishRegistration();
    } catch (err) {
      setError(err?.response?.data?.message || "Couldn't respond to that invitation.");
      setInviteBusy(false);
    }
  }

  // ------------------------------------------------------------------
  // Post-auth routing: workspace picker, personal home, or discovery.
  // ------------------------------------------------------------------
  async function finishRegistration() {
    if (hasExplicitRedirect) {
      navigate(redirectTo, { replace: true });
      return;
    }
    setWorkspacesLoading(true);
    try {
      const [items, dir] = await Promise.all([
        workspaceService.getWorkspaces().catch(() => []),
        workspaceService.getDirectory("chama").catch(() => []),
      ]);
      setMyWorkspaces(items);
      setDirectoryItems(dir);
      if (items.length > 0) {
        setSelectedWorkspaceId(items[0].id ?? items[0]._id);
        setStep("workspace");
      } else if (profile.intent === "personal") {
        // "Just manage my money" with no group -> Personal Space home.
        navigate("/personal", { replace: true });
      } else {
        setOnboardingType("chama");
        setStep("onboarding");
      }
    } catch {
      setStep("onboarding");
    } finally {
      setWorkspacesLoading(false);
    }
  }

  async function handleOnboardingTypeChange(newType) {
    setOnboardingType(newType);
    setDirectorySearch("");
    setDirectoryLoading(true);
    const reqId = ++directoryReqId.current;
    try {
      const items = await workspaceService.getDirectory(newType);
      if (reqId === directoryReqId.current) setDirectoryItems(items);
    } catch (err) {
      console.error(err);
    } finally {
      if (reqId === directoryReqId.current) setDirectoryLoading(false);
    }
  }

  async function handleSearchDirectory(query) {
    setDirectoryLoading(true);
    const reqId = ++directoryReqId.current;
    try {
      const items = await workspaceService.getDirectory(onboardingType, query);
      if (reqId === directoryReqId.current) setDirectoryItems(items);
    } catch (err) {
      console.error(err);
    } finally {
      if (reqId === directoryReqId.current) setDirectoryLoading(false);
    }
  }

  function handleOpenWorkspace(event) {
    event.preventDefault();
    const workspace = myWorkspaces.find(
      (w) => String(w.id ?? w._id) === String(selectedWorkspaceId)
    );
    if (!workspace) {
      setError("Please choose a workspace to continue.");
      return;
    }
    selectWorkspace(workspace);
    const workspaceId = workspace.id ?? workspace._id;
    const type = normalizeType(workspace.type);
    navigate(type === "business" ? `/workspace/${workspaceId}/business` : `/workspace/${workspaceId}`, {
      replace: true,
    });
  }

  const stepTitle =
    step === "phone" ? "Create Account"
    : step === "otp" ? "Check your phone"
    : step === "profile" ? "What should we call you?"
    : step === "invite" ? "You're invited"
    : step === "workspace" ? "Your Assigned Chama"
    : "Discover & Join Workspaces";

  const stepSubtitle =
    step === "phone" ? "Start managing your money — no password needed"
    : step === "otp" ? `We sent a 6-digit code to ${otpDest}`
    : step === "profile" ? "One last step — this unlocks the right features for you"
    : step === "invite" ? "Someone invited you to these groups"
    : step === "workspace"
    ? "You have been set as management for the workspace below. Select your Chama to enter:"
    : "Select an entity type to discover verified workspaces or submit a creation request for your committee.";

  return (
    <AuthLayout>
      <AuthCard>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">{stepTitle}</h2>
        <p className="mt-1 text-slate-500 dark:text-slate-400">{stepSubtitle}</p>

        {notice && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            {notice}
          </div>
        )}
        {error && (
          <div role="alert" aria-live="assertive" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700 dark:border-red-800 dark:bg-red-950/60 dark:text-red-300">
            {error}
          </div>
        )}

        {/* STEP 1: phone number */}
        {step === "phone" && (
          <form onSubmit={handlePhoneSubmit} className="mt-6 space-y-4">
            <Input
              label="Phone Number"
              type="tel"
              name="phone"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="0712 345 678"
              autoComplete="tel"
              inputMode="tel"
              required
              autoFocus
            />
            <p className="text-[11px] text-slate-400">
              We'll text you a 6-digit code. No password needed — your phone is your sign-in.
            </p>
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Sending code..." : "Send code"}
            </Button>
            <OtpChannelSelect
              channels={[
                { channel: "sms", label: "SMS" },
                { channel: "whatsapp", label: "WhatsApp" },
              ]}
              value={channel}
              onChange={setChannel}
              disabled={submitting}
            />
          </form>
        )}

        {/* STEP 2: OTP */}
        {step === "otp" && (
          <div className="mt-6 space-y-4">
            <form
              onSubmit={(e) => { e.preventDefault(); handleOtpSubmit(); }}
              className="space-y-4"
            >
              <OtpInput
                value={otpCode}
                onChange={setOtpCode}
                onComplete={handleOtpSubmit}
                disabled={submitting || workspacesLoading}
                autoFocus
              />
              <Button
                type="submit"
                className="w-full"
                disabled={submitting || workspacesLoading || otpCode.length !== 6}
              >
                {submitting || workspacesLoading ? "Verifying..." : "Verify"}
              </Button>
            </form>
            <div className="flex items-center justify-between pt-1 text-xs">
              <button
                type="button"
                onClick={handleResendOtp}
                disabled={submitting || resendIn > 0}
                className="font-semibold text-emerald-600 hover:underline dark:text-emerald-400 disabled:opacity-50"
              >
                {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
              </button>
              <button
                type="button"
                onClick={() => { setStep("phone"); setError(""); setNotice(""); setOtpCode(""); }}
                className="font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Wrong number?
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: profile (new accounts) */}
        {step === "profile" && (
          <form onSubmit={handleProfileSubmit} className="mt-6 space-y-4">
            <Input
              label="Your name"
              name="name"
              value={profile.name}
              onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))}
              placeholder="Jane Wanjiru"
              autoComplete="name"
              required
              autoFocus
            />
            <div>
              <label htmlFor="birth-year" className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Birth year
              </label>
              <Input
                id="birth-year"
                type="number"
                name="birthYear"
                value={profile.birthYear}
                onChange={(e) => setProfile((p) => ({ ...p, birthYear: e.target.value }))}
                placeholder="e.g. 1995"
                min={1900}
                max={new Date().getFullYear()}
                inputMode="numeric"
                required
              />
              <p className="mt-1 text-[11px] text-slate-400">
                We only use the year — it sets the right limits for your account.
              </p>
            </div>
            <div>
              <p className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-100">What brings you here?</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {INTENTS.map((intent) => {
                  const Icon = intent.icon;
                  const selected = profile.intent === intent.id;
                  return (
                    <button
                      key={intent.id}
                      type="button"
                      onClick={() => setProfile((p) => ({ ...p, intent: intent.id }))}
                      className={`flex items-start gap-3 rounded-2xl border p-3 text-left transition ${
                        selected
                          ? "border-emerald-500 bg-emerald-50 dark:border-emerald-500 dark:bg-emerald-950/40"
                          : "border-slate-200 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600"
                      }`}
                    >
                      <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl ${selected ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-500 dark:bg-slate-800"}`}>
                        <Icon size={15} />
                      </span>
                      <span>
                        <span className="block text-xs font-black text-slate-900 dark:text-white">{intent.label}</span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-slate-500 dark:text-slate-400">{intent.desc}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Saving..." : "Continue"}
            </Button>
          </form>
        )}

        {/* STEP 4: pending phone-bound invitations */}
        {step === "invite" && (
          <div className="mt-6 space-y-3">
            {invitations.map((inv) => {
              const chama = inv.chama_id || {};
              const name = typeof chama === "object" ? chama.name : chama;
              const inviter = inv.invited_by?.name;
              return (
                <div key={inv._id} className="rounded-2xl border border-violet-200 bg-violet-50/60 p-4 dark:border-violet-900/50 dark:bg-violet-950/30">
                  <p className="text-sm font-black text-slate-900 dark:text-white">{name || "A group"}</p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {inviter ? `Invited by ${inviter}` : "You've been invited to join"}
                  </p>
                  <div className="mt-3 flex gap-2">
                    <Button
                      type="button"
                      className="flex-1"
                      disabled={inviteBusy}
                      onClick={() => respondToInvite(inv._id, "accept")}
                    >
                      {inviteBusy ? "Joining..." : "Accept"}
                    </Button>
                    <button
                      type="button"
                      disabled={inviteBusy}
                      onClick={() => respondToInvite(inv._id, "decline")}
                      className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400"
                    >
                      Not now
                    </button>
                  </div>
                </div>
              );
            })}
            <button
              type="button"
              onClick={() => finishRegistration()}
              className="w-full rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Skip for now
            </button>
          </div>
        )}

        {/* STEP 5 (IF PRE-ASSIGNED): WORKSPACE PICKER */}
        {step === "workspace" && (
          <form onSubmit={handleOpenWorkspace} className="mt-6 space-y-4">
            <div className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 via-white to-blue-50 p-4 dark:border-violet-900/50 dark:from-slate-900 dark:via-slate-900 dark:to-violet-950/20">
              <div className="flex items-center gap-2 text-violet-700 dark:text-violet-300 mb-1">
                <Building2 size={18} />
                <h3 className="text-xs font-black uppercase tracking-wider">
                  Assigned Chama / Workspace Found!
                </h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                You have been set as management for the workspace below by the Platform Admin. Select your Chama to enter directly:
              </p>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Your Assigned Chama / Workspace
              </label>
              <select
                value={selectedWorkspaceId}
                onChange={(e) => {
                  const wid = e.target.value;
                  setSelectedWorkspaceId(wid);
                  setError("");
                }}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-medium text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500 dark:border-slate-600 dark:bg-slate-800 dark:text-white"
                required
              >
                <option value="" disabled>-- Select Your Chama or Workspace --</option>
                {myWorkspaces.map((workspace) => {
                  const wid = workspace.id ?? workspace._id;
                  const typeLabel = TYPE_META[normalizeType(workspace.type)]?.label || "Chama";
                  const roleLabel = workspace.role ? ` (${workspace.role.replace(/_/g, " ")})` : "";
                  return (
                    <option key={wid} value={wid}>
                      [{typeLabel}] {workspace.name}{roleLabel}
                    </option>
                  );
                })}
              </select>
            </div>
            <Button type="submit" className="w-full mt-2" disabled={!selectedWorkspaceId}>
              Enter Chama Workspace
              <ArrowRight size={16} />
            </Button>
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setStep("onboarding")}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
              >
                Or explore public directory / request new workspace
              </button>
            </div>
          </form>
        )}

        {/* STEP 6: POST-OTP ONBOARDING & ACCESS SELECTION */}
        {step === "onboarding" && (
          <div className="mt-6 space-y-6">
            <div>
              <h3 className="text-sm font-black text-slate-900 dark:text-white">
                What would you like to access?
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose an organization type to discover verified workspaces or submit a creation request
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {[
                {
                  type: "chama",
                  title: "Join a Chama",
                  desc: "Join an existing chama or request a new chama workspace",
                  icon: Building2,
                  color: "violet",
                },
                {
                  type: "business",
                  title: "Join a Business",
                  desc: "Access a business that has already been registered on VeriCircle",
                  icon: Store,
                  color: "blue",
                },
                {
                  type: "contribution_group",
                  title: "Join a Group",
                  desc: "Join an existing contribution or fundraising group",
                  icon: Wallet,
                  color: "emerald",
                },
              ].map((card) => {
                const Icon = card.icon;
                const isSelected = onboardingType === card.type;
                return (
                  <button
                    key={card.type}
                    type="button"
                    onClick={() => handleOnboardingTypeChange(card.type)}
                    className={`flex flex-col items-start rounded-2xl border p-3.5 text-left transition ${
                      isSelected
                        ? "border-violet-600 bg-violet-50/50 dark:border-violet-500 dark:bg-violet-950/40 shadow-sm"
                        : "border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 bg-white dark:bg-slate-900"
                    }`}
                  >
                    <div
                      className={`flex h-8 w-8 items-center justify-center rounded-xl mb-2 ${
                        isSelected
                          ? "bg-violet-600 text-white"
                          : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      <Icon size={16} />
                    </div>
                    <span className="text-xs font-black text-slate-900 dark:text-white">
                      {card.title}
                    </span>
                    <span className="text-[11px] text-slate-500 leading-snug mt-0.5">
                      {card.desc}
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  Select your {onboardingType === "chama" ? "Chama" : onboardingType === "business" ? "Business" : "Contribution Group"}
                </h4>
                {directoryLoading && (
                  <span className="text-[10px] font-bold text-violet-600">Searching...</span>
                )}
              </div>
              <input
                type="text"
                placeholder={`Search ${onboardingType === "chama" ? "Chamas (e.g. Umoja, Machakos...)" : "workspaces"}...`}
                value={directorySearch}
                onChange={(e) => {
                  setDirectorySearch(e.target.value);
                  handleSearchDirectory(e.target.value);
                }}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-medium outline-none focus:border-violet-600 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              {directoryLoading ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  Fetching verified {onboardingType}s...
                </div>
              ) : directoryItems.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-200 p-5 text-center dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    No existing {onboardingType}s found matching your search.
                  </p>
                </div>
              ) : (
                <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
                  {directoryItems.map((item) => (
                    <div
                      key={item.id || item._id}
                      className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:border-violet-300 hover:bg-violet-50/20 dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-black text-slate-900 dark:text-white">
                            {item.name}
                          </p>
                          <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[9px] font-black uppercase text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                            Active
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-0.5">
                          <span>{item.location || item.county || item.chama_type || "Standard"}</span>
                          {item.memberCount !== undefined && (
                            <>
                              <span>•</span>
                              <span className="flex items-center gap-0.5">
                                <Users size={12} />
                                {item.memberCount} members
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <Link
                        to="/chamas/join"
                        className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-violet-700 transition"
                      >
                        Request to Join
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 via-white to-blue-50 p-4 shadow-sm dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-violet-950/20">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h4 className="text-xs font-black text-slate-900 dark:text-white">
                    Can't find your {onboardingType === "chama" ? "Chama" : onboardingType === "business" ? "Business" : "Group"}?
                  </h4>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    Submit your committee details and VeriCircle platform administration will create your workspace.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRequestModalOpen(true)}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-violet-700 transition"
                >
                  <PlusCircle size={14} />
                  Request Workspace
                </button>
              </div>
            </div>
            {myWorkspaces.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 space-y-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Your Pre-Assigned Workspaces:
                </label>
                <div className="flex gap-2">
                  <select
                    value={selectedWorkspaceId}
                    onChange={(e) => setSelectedWorkspaceId(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="">Select workspace</option>
                    {myWorkspaces.map((w) => (
                      <option key={w.id ?? w._id} value={w.id ?? w._id}>
                        {w.name} ({w.type})
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    onClick={handleOpenWorkspace}
                    disabled={!selectedWorkspaceId}
                    className="px-4 py-2 text-xs font-bold"
                  >
                    Open
                  </Button>
                </div>
              </div>
            )}
            <div>
              <button
                type="button"
                onClick={() => navigate(profile.intent === "personal" ? "/personal" : "/home", { replace: true })}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800 transition"
              >
                {profile.intent === "personal" ? "Open My Money" : "Continue to App Home"}
                <ArrowRight size={14} />
              </button>
            </div>
          </div>
        )}

        <p className="mt-6 text-center text-sm text-slate-500">
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-primary">
            Sign in
          </Link>
        </p>
      </AuthCard>
      <WorkspaceRequestModal
        isOpen={isRequestModalOpen}
        onClose={() => setIsRequestModalOpen(false)}
        initialType={onboardingType}
        onSuccess={() => {
          setNotice("Your workspace request has been submitted to the Admin team for setup!");
        }}
      />
    </AuthLayout>
  );
}
