"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowRight, BadgeCheck, CalendarClock, Fingerprint, Fuel, Sparkles } from "lucide-react";
import { PURPOSE_OPTIONS } from "@/lib/format";

type PurposeKey = (typeof PURPOSE_OPTIONS)[number]["key"];

export interface SendCardPayee {
  legalName: string;
  category: number;
  city?: string;
}

const PURPOSE_EMOJI: Record<PurposeKey, string> = {
  SCHOOL_FEES: "🎓",
  MEDICATION: "💊",
  CLINIC_CARE: "🩺",
  RENT: "🏠",
};

function formatDate(days: number) {
  const d = new Date(Date.now() + days * 86400_000);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** Wise-style hero calculator: shows exactly what the Errand will do before the user starts. */
export function SendCard({ payees }: { payees: SendCardPayee[] }) {
  const router = useRouter();
  const [amount, setAmount] = useState("4.20");
  const [purpose, setPurpose] = useState<PurposeKey>("SCHOOL_FEES");
  const [agentPrompt, setAgentPrompt] = useState("");

  const purposeOpt = PURPOSE_OPTIONS.find((p) => p.key === purpose) ?? PURPOSE_OPTIONS[0];
  const candidates = useMemo(
    () => payees.filter((p) => p.category === purposeOpt.category),
    [payees, purposeOpt.category]
  );
  const [payeeName, setPayeeName] = useState<string>("");
  const payee = candidates.find((p) => p.legalName === payeeName) ?? candidates[0];

  const numeric = Number(amount);
  const valid = Number.isFinite(numeric) && numeric > 0 && numeric <= 1_000_000;
  const threshold = valid ? Math.max(0.01, Math.round(numeric * 50) / 100) : 0;

  function go() {
    const qs = new URLSearchParams({ amount: valid ? numeric.toFixed(2) : "4.20", purpose });
    if (payee) qs.set("payee", payee.legalName);
    router.push(`/errands/new?${qs.toString()}`);
  }

  function askAgent() {
    const prompt = agentPrompt.trim();
    router.push(prompt ? `/agent?prompt=${encodeURIComponent(prompt)}` : "/agent");
  }

  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="absolute -inset-4 -z-10 rounded-[36px] opacity-70 blur-2xl"
        style={{ background: "radial-gradient(60% 60% at 70% 30%, rgba(200,241,105,0.55), transparent 70%)" }}
      />
      <div className="card p-5 sm:p-6" style={{ boxShadow: "var(--shadow-float)", borderRadius: 28 }}>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="What is the money for?">
          {PURPOSE_OPTIONS.map((opt) => {
            const active = opt.key === purpose;
            return (
              <button
                key={opt.key}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => {
                  setPurpose(opt.key);
                  setPayeeName("");
                }}
                className="rounded-full px-3 py-1.5 text-xs font-semibold transition-editorial"
                style={{
                  backgroundColor: active ? "var(--forest)" : "var(--paper-sunk)",
                  color: active ? "#fff" : "var(--muted)",
                }}
              >
                <span aria-hidden="true">{PURPOSE_EMOJI[opt.key]}</span> {opt.label}
              </button>
            );
          })}
        </div>

        <label className="mt-5 block rounded-2xl border px-4 pb-3 pt-3" htmlFor="send-amount">
          <span className="text-xs font-semibold text-[var(--muted)]">You send exactly</span>
          <span className="mt-1 flex items-center justify-between gap-3">
            <input
              id="send-amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
              className="tabular-nums-hero w-full min-w-0 bg-transparent text-4xl font-semibold outline-none sm:text-[44px]"
              aria-describedby="send-amount-hint"
            />
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold" style={{ backgroundColor: "var(--paper-sunk)" }}>
              <span className="grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold" style={{ backgroundColor: "var(--forest)", color: "var(--lime)" }}>
                $
              </span>
              tUSD8
            </span>
          </span>
        </label>

        <div className="mt-2 rounded-2xl px-4 py-3" style={{ backgroundColor: "var(--moss-soft)" }}>
          <span className="text-xs font-semibold" style={{ color: "var(--moss)" }}>
            Only this payee can receive it
          </span>
          <div className="mt-1 flex items-center justify-between gap-3">
            {candidates.length > 1 ? (
              <select
                value={payee?.legalName ?? ""}
                onChange={(e) => setPayeeName(e.target.value)}
                className="min-w-0 flex-1 truncate bg-transparent text-lg font-semibold outline-none"
                aria-label="Verified payee"
              >
                {candidates.map((p) => (
                  <option key={p.legalName} value={p.legalName}>
                    {p.legalName}
                  </option>
                ))}
              </select>
            ) : (
              <span className="min-w-0 truncate text-lg font-semibold">
                {payee?.legalName ?? "Any verified payee"}
              </span>
            )}
            <span className="pill pill-moss shrink-0" style={{ backgroundColor: "#fff" }}>
              <BadgeCheck className="h-3.5 w-3.5" />
              Verified
            </span>
          </div>
          {payee?.city && <p className="text-xs text-[var(--muted)]">{payee.city}</p>}
        </div>

        <ul id="send-amount-hint" className="mt-4 space-y-2.5 text-sm">
          <li className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-[var(--muted)]">
              <Fingerprint className="h-4 w-4" />
              Guardian approves claims above
            </span>
            <span className="tabular-nums-hero font-semibold">{valid ? threshold.toFixed(2) : "—"} tUSD8</span>
          </li>
          <li className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-[var(--muted)]">
              <CalendarClock className="h-4 w-4" />
              Anything unspent comes back on
            </span>
            <span className="font-semibold">{formatDate(30)}</span>
          </li>
          <li className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-[var(--muted)]">
              <Fuel className="h-4 w-4" />
              Gas you pay
            </span>
            <span className="font-semibold" style={{ color: "var(--moss)" }}>
              None · one signature
            </span>
          </li>
        </ul>

        <button type="button" onClick={go} disabled={!valid} className="btn btn-lime mt-5 w-full" style={{ padding: "1rem" }}>
          Set up this Errand
          <ArrowRight className="h-4 w-4" />
        </button>
        <p className="mt-2 text-center text-xs text-[var(--muted)]">
          You can change every rule on the next screen. Nothing moves until you sign.
        </p>
      </div>

      <form
        className="mt-4 flex items-center gap-2 rounded-full border py-1.5 pl-4 pr-1.5"
        style={{ backgroundColor: "var(--paper-elevated)" }}
        onSubmit={(e) => {
          e.preventDefault();
          askAgent();
        }}
      >
        <Sparkles className="h-4 w-4 shrink-0" style={{ color: "var(--moss)" }} />
        <input
          value={agentPrompt}
          onChange={(e) => setAgentPrompt(e.target.value)}
          placeholder="Or just say it: “Pay Tunde’s term fees at Greenfield”"
          className="min-w-0 flex-1 bg-transparent text-sm outline-none"
          aria-label="Describe the Errand to the Errand Agent"
          maxLength={400}
        />
        <button type="submit" className="btn btn-primary btn-sm">
          Draft it
        </button>
      </form>
    </div>
  );
}
