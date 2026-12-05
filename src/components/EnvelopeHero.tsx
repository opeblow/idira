"use client";

import { useState } from "react";
import { QuantumSeal, SealStatusPill } from "./QuantumSeal";

export function EnvelopeHero() {
  const [sealed, setSealed] = useState(true);

  return (
    <div
      className="relative rounded-2xl border p-6 md:p-8 transition-editorial"
      style={{
        backgroundColor: "var(--paper-elevated)",
        borderColor: "var(--rule)",
      }}
    >
      <div className="flex items-start justify-between gap-4 border-b pb-4">
        <div>
          <p className="font-mono-hash text-[11px] uppercase tracking-[0.16em] text-[var(--muted)]">
            ERRAND #0142 · SCHOOL FEES
          </p>
          <p className="font-voice mt-1 text-2xl">Tunde&apos;s Term 2 fees</p>
        </div>
        <button
          type="button"
          onClick={() => setSealed((s) => !s)}
          className="cursor-pointer rounded-full border px-3 py-1 font-mono-hash text-[11px] uppercase tracking-wider transition-editorial hover:opacity-80"
          style={{ borderColor: "var(--rule)", color: "var(--ink)" }}
        >
          {sealed ? "Inspect envelope" : "Press seal"}
        </button>
      </div>

      {/* Flap / fold visual */}
      <div className="relative my-6 overflow-hidden rounded-xl border p-5" style={{ backgroundColor: "var(--paper)" }}>
        <div
          className="transition-editorial"
          style={{
            transform: sealed ? "translateY(0px)" : "translateY(-4px)",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-wider text-[var(--muted)]">
                Earmarked balance
              </p>
              <p className="tabular-nums-hero mt-1 text-3xl font-semibold tracking-tight md:text-4xl">
                4.20 <span className="text-lg font-normal text-[var(--muted)]">tUSD8</span>
              </p>
            </div>
            <QuantumSeal
              sealCommit="0x9c4e18f2b0d7a31542c89107f82a31c9012a4b6d8e7c9f0123456789abcdef01"
              spent={false}
              size={68}
              animate={sealed}
            />
          </div>

          <div className="mt-5 h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: "var(--paper-elevated)" }}>
            <div
              className="h-full rounded-full transition-editorial"
              style={{
                width: sealed ? "90%" : "0%",
                backgroundColor: "var(--moss)",
              }}
            />
          </div>
          <div className="mt-2 flex justify-between text-xs text-[var(--muted)]">
            <span>3.80 tUSD8 settled to Greenfield College Ltd</span>
            <span>0.40 tUSD8 returns at expiry</span>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 border-t pt-4 text-xs sm:grid-cols-3">
          <div>
            <p className="uppercase tracking-wider text-[var(--muted)]">Where it goes</p>
            <p className="mt-0.5 font-medium" style={{ color: "var(--moss)" }}>
              Greenfield College Ltd (Verified)
            </p>
          </div>
          <div>
            <p className="uppercase tracking-wider text-[var(--muted)]">Who decides</p>
            <p className="mt-0.5 font-medium">
              Guardian passkey above 2.00 tUSD8
            </p>
          </div>
          <div>
            <p className="uppercase tracking-wider text-[var(--muted)]">How to undo</p>
            <p className="mt-0.5 font-medium">
              Expiry sweep or WOTS+ reclaim
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <SealStatusPill spent={false} />
        <span className="font-mono-hash text-[var(--muted)]">
          Aevum Chain 44005 · EIP-3009 Gasless
        </span>
      </div>
    </div>
  );
}
