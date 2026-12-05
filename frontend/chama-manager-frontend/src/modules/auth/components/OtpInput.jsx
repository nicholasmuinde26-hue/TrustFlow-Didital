import { useRef, useState } from "react";

/**
 * Six-box OTP entry backed by ONE hidden real input, so paste, SMS
 * autofill (autocomplete="one-time-code") and password managers all
 * keep working — the boxes are display only.
 *
 * Props:
 *   value / onChange  — the 6-digit string (controlled)
 *   onComplete(code)  — fired once when the 6th digit lands
 *   disabled          — lock while verifying / resending
 *   autoFocus         — focus on mount
 *   id                — for label association
 */
export default function OtpInput({ value = "", onChange, onComplete, disabled, autoFocus, id = "otp-input" }) {
  const inputRef = useRef(null);
  const [focused, setFocused] = useState(false);

  const digits = String(value || "").replace(/\D/g, "").slice(0, 6).split("");

  function commit(next) {
    const clean = String(next || "").replace(/\D/g, "").slice(0, 6);
    onChange?.(clean);
    if (clean.length === 6) onComplete?.(clean);
  }

  function handleKeyDown(e) {
    if (e.key === "Backspace" && !value && inputRef.current) {
      // Empty hidden input + Backspace: let the browser handle it; the
      // real digits live in `value`, so emulate deleting the last one.
      e.preventDefault();
      const prev = String(value || "").slice(0, -1);
      commit(prev);
    }
  }

  return (
    <div className="relative">
      {/* The real input — invisible but focusable; everything the OS
          autofill/paste machinery needs lives here. */}
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        value={digits.join("")}
        disabled={disabled}
        autoFocus={autoFocus}
        onChange={(e) => commit(e.target.value)}
        onKeyDown={handleKeyDown}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        aria-label="6-digit verification code"
        className="absolute inset-0 h-full w-full cursor-text opacity-0"
        style={{ fontSize: 16 }} // prevents iOS zoom-on-focus
      />
      <div className="flex justify-center gap-2" aria-hidden="true">
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const filled = Boolean(digits[i]);
          const isCaret = focused && i === Math.min(digits.length, 5) && !filled;
          return (
            <div
              key={i}
              className={`grid h-12 w-11 place-items-center rounded-xl border-2 text-lg font-black transition-colors ${
                filled
                  ? "border-emerald-500 bg-emerald-50 text-slate-900 dark:bg-emerald-950/40 dark:text-white"
                  : isCaret
                    ? "border-emerald-500 text-emerald-500"
                    : "border-slate-200 bg-white text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              }`}
            >
              {digits[i] || (isCaret ? "|" : "")}
            </div>
          );
        })}
      </div>
    </div>
  );
}
