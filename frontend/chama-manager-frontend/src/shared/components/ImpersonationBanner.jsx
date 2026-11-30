import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, LogOut } from "lucide-react";
import { getImpersonation, isImpersonating, stopImpersonationSession } from "@/shared/utils/impersonation";

// Fixed banner shown across member-facing layouts while an admin is in
// read-only "view as user" mode. Exit restores the admin's real session.
export default function ImpersonationBanner() {
  const navigate = useNavigate();
  const [session] = useState(() => (isImpersonating() ? getImpersonation() : null));

  if (!session) return null;

  const exit = () => {
    stopImpersonationSession();
    navigate("/admin/people", { replace: true });
    window.location.reload();
  };

  return (
    <div className="sticky top-0 z-[100] flex w-full items-center justify-center gap-3 bg-indigo-700 px-4 py-2 text-xs font-bold text-white shadow-lg">
      <Eye size={14} className="shrink-0" />
      <span className="truncate">
        Viewing as <span className="font-black">{session.userName}</span> — read-only mode
      </span>
      <button
        onClick={exit}
        className="flex shrink-0 items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1 text-[11px] font-black text-white transition hover:bg-white/25"
      >
        <LogOut size={12} /> Exit
      </button>
    </div>
  );
}
