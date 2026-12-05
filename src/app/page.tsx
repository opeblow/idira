import Link from "next/link";
import { ArrowRight, CheckCircle2, Lock, ShieldAlert } from "lucide-react";
import { EnvelopeHero } from "@/components/EnvelopeHero";
import { formatTusd8 } from "@/lib/format";
import { getLedgerStats, syncEventsOnDemand } from "@/lib/indexer";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  await syncEventsOnDemand().catch(() => null);
  const stats = await getLedgerStats();

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 md:py-16">
      {/* Hero */}
      <section className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <p className="font-mono-hash text-xs uppercase tracking-[0.18em] text-[var(--clay)]">
            PURPOSE-BOUND REMITTANCES · AEVUM CHAIN 44005
          </p>
          <h1 className="font-display mt-4 text-4xl font-semibold leading-[1.06] sm:text-5xl md:text-6xl">
            Money that knows <span className="font-voice font-normal">why.</span>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-[var(--muted)] sm:text-lg">
            Idira turns a remittance into a sealed Errand. Funds settle in{" "}
            <span className="font-mono-hash text-sm text-[var(--ink)]">tUSD8</span> on QDay
            Aevum, can only reach the verified school, clinic, pharmacy, or landlord you named,
            and seal with a one-time post-quantum{" "}
            <span className="font-mono-hash text-sm text-[var(--ink)]">WOTS+</span> key.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link
              href="/errands/new"
              className="inline-flex items-center gap-2 rounded-md px-5 py-3 text-sm font-medium transition-editorial hover:opacity-90"
              style={{ backgroundColor: "var(--ink)", color: "var(--paper)" }}
            >
              Seal an Errand
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/ledger"
              className="inline-flex items-center gap-2 rounded-md border px-5 py-3 text-sm font-medium transition-editorial hover:opacity-80"
              style={{ borderColor: "var(--rule)", backgroundColor: "var(--paper-elevated)" }}
            >
              View Errand Ledger
            </Link>
          </div>

          {/* Live Ledger Strip */}
          <div className="mt-10 grid grid-cols-3 gap-4 border-t pt-6">
            <div>
              <p className="font-mono-hash text-[11px] uppercase tracking-wider text-[var(--muted)]">
                Errands sealed
              </p>
              <p className="tabular-nums-hero mt-1 text-2xl font-semibold">
                {stats.errandsSealed}
              </p>
            </div>
            <div>
              <p className="font-mono-hash text-[11px] uppercase tracking-wider text-[var(--muted)]">
                Delivered to purpose
              </p>
              <p className="tabular-nums-hero mt-1 text-2xl font-semibold" style={{ color: "var(--moss)" }}>
                {formatTusd8(stats.deliveredToPurpose)}
              </p>
            </div>
            <div>
              <p className="font-mono-hash text-[11px] uppercase tracking-wider text-[var(--muted)]">
                Claims refused
              </p>
              <p className="tabular-nums-hero mt-1 text-2xl font-semibold" style={{ color: "var(--clay)" }}>
                {stats.claimsRefused}
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6">
          <EnvelopeHero />
        </div>
      </section>

      {/* Three steps */}
      <section className="mt-20 border-t pt-14">
        <p className="font-mono-hash text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
          HOW AN ERRAND WORKS
        </p>
        <h2 className="font-display mt-2 text-2xl font-semibold sm:text-3xl">
          Start from the bill, not the wallet.
        </h2>
        <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
          <div className="rounded-xl border p-6" style={{ backgroundColor: "var(--paper-elevated)" }}>
            <p className="font-mono-hash text-xs text-[var(--clay)]">01 · VERIFY</p>
            <h3 className="mt-2 text-lg font-semibold">Confirmation of Payee</h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              Drop in a school fee schedule or pharmacy bill. Confirmation of Payee checks the
              recipient against the on-chain{" "}
              <span className="font-mono-hash text-xs">PayeeRegistry</span> before a single
              cent moves.
            </p>
          </div>
          <div className="rounded-xl border p-6" style={{ backgroundColor: "var(--paper-elevated)" }}>
            <p className="font-mono-hash text-xs text-[var(--clay)]">02 · SEAL</p>
            <h3 className="mt-2 text-lg font-semibold">Gasless EIP-3009 + WOTS+</h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              Sign one gasless authorization in{" "}
              <span className="font-mono-hash text-xs">tUSD8</span> and seal the Errand with a
              per-envelope <span className="font-mono-hash text-xs">WOTS+</span> commitment.
              You never hold <span className="font-mono-hash text-xs">tQDAY</span> for gas.
            </p>
          </div>
          <div className="rounded-xl border p-6" style={{ backgroundColor: "var(--paper-elevated)" }}>
            <p className="font-mono-hash text-xs text-[var(--clay)]">03 · SETTLE OR RETURN</p>
            <h3 className="mt-2 text-lg font-semibold">Direct payout &amp; receipt</h3>
            <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
              Verified payees claim with an invoice hash. Above your threshold, the guardian
              approves with a passkey. Unspent funds return automatically at expiry.
            </p>
          </div>
        </div>
      </section>

      {/* Quantum Seal explainer */}
      <section className="mt-20 grid grid-cols-1 gap-8 rounded-2xl border p-8 lg:grid-cols-12" style={{ backgroundColor: "var(--paper-elevated)" }}>
        <div className="lg:col-span-7">
          <p className="font-mono-hash text-xs uppercase tracking-[0.16em] text-[var(--clay)]">
            QUANTUM SEAL · WOTS+ ON SHANGHAI EVM
          </p>
          <h2 className="font-display mt-2 text-2xl font-semibold sm:text-3xl">
            A one-time post-quantum key for a one-time envelope.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">
            Long-lived school fee or surgery Errands sit locked for months—exposed to
            &ldquo;harvest now, forge later&rdquo; attacks on ECDSA keys. Early reclaim in Idira
            requires <strong className="text-[var(--ink)]">both</strong> the sender&apos;s ECDSA
            signature and a 2,176-byte <span className="font-mono-hash">WOTS+</span> proof (
            <span className="font-mono-hash">n=32, w=16, 67 chains</span>). The public key stays
            hidden behind <span className="font-mono-hash">sealCommit</span> until used once, then
            burns forever.
          </p>
          <div className="mt-5 flex flex-wrap gap-3 text-xs">
            <span className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono-hash">
              <Lock className="h-3.5 w-3.5 text-[var(--moss)]" />
              WotsVerifier.verify: 240,096 gas
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono-hash">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--moss)]" />
              reclaimSealed (tUSD8 fork): 381,328 gas
            </span>
          </div>
        </div>
        <div className="flex flex-col justify-between rounded-xl border p-5 lg:col-span-5" style={{ backgroundColor: "var(--paper)" }}>
          <div>
            <p className="font-mono-hash text-xs uppercase tracking-wider text-[var(--muted)]">
              Honest roadmap (P2 designs only)
            </p>
            <ul className="mt-3 space-y-2.5 text-sm text-[var(--muted)]">
              <li className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clay)]" />
                <span>
                  <strong className="text-[var(--ink)]">Recurring &amp; Group Errands:</strong>{" "}
                  specified in architecture; not yet live on-chain.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clay)]" />
                <span>
                  <strong className="text-[var(--ink)]">NGN Off-ramp interface:</strong>{" "}
                  <span className="font-mono-hash text-xs">IOffRampPartner.sol</span> is a written
                  specification only; no live fiat partner is claimed.
                </span>
              </li>
            </ul>
          </div>
          <Link
            href="/errands/new"
            className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium hover:underline"
            style={{ color: "var(--clay)" }}
          >
            Try the live P0 flow now
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      {/* FAQ */}
      <section className="mt-20 border-t pt-12">
        <h2 className="font-display text-2xl font-semibold">Frequently asked questions</h2>
        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          <div className="rounded-xl border p-5">
            <h3 className="font-semibold">Does the beneficiary need a crypto wallet or seed phrase?</h3>
            <p className="mt-2 text-sm text-[var(--muted)]">
              No. Mama Tunde opens a mobile-first link, sees what is earmarked for her nephew&apos;s
              fees, and approves claims above the threshold with a passkey (Face ID or fingerprint)
              via an ERC-4337 smart account.
            </p>
          </div>
          <div className="rounded-xl border p-5">
            <h3 className="font-semibold">What happens if the school does not claim all the money?</h3>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Anyone can call permissionless <span className="font-mono-hash text-xs">sweep(id)</span>{" "}
              after expiry (and our keeper route automates it) to return 100% of the unspent
              balance to the sender—or the sender can reclaim early with their WOTS+ seal.
            </p>
          </div>
          <div className="rounded-xl border p-5">
            <h3 className="font-semibold">Can the Errand Agent move my money?</h3>
            <p className="mt-2 text-sm text-[var(--muted)]">
              No. The Errand Agent holds a scoped session key enforced by{" "}
              <span className="font-mono-hash text-xs">AgentPolicy.sol</span> that can only call{" "}
              <span className="font-mono-hash text-xs">draftErrand()</span>. Calling fund, release,
              or reclaim from an agent key reverts on-chain.
            </p>
          </div>
          <div className="rounded-xl border p-5">
            <h3 className="font-semibold">Is this real money?</h3>
            <p className="mt-2 text-sm text-[var(--muted)]">
              No. Idira runs on QDay Aevum Testnet (chain 44005) using{" "}
              <span className="font-mono-hash text-xs">tUSD8</span>, which has no real-world value.
              Demo amounts like 4.20 tUSD8 stand in for £450 to fit faucet limits.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
