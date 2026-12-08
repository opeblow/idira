import Link from "next/link";
import { ArrowRight, Plus, RefreshCw } from "lucide-react";
import { QuantumSeal, SealStatusPill } from "@/components/QuantumSeal";
import { areContractsDeployed } from "@/lib/chain";
import { formatTusd8, shortenHash } from "@/lib/format";
import { listErrands, syncEventsOnDemand } from "@/lib/indexer";

export const dynamic = "force-dynamic";

export default async function ErrandsHomePage() {
  const sync = await syncEventsOnDemand().catch(() => null);
  const errands = await listErrands();
  const deployed = areContractsDeployed();

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-6">
        <div>
          <p className="font-mono-hash text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
            SENDER HOME · STACKED ENVELOPES
          </p>
          <h1 className="font-display mt-2 text-3xl font-semibold">Your Errands</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Every envelope carries its purpose, verified payee allowlist, and one-time WOTS+ seal.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            href="/errands"
            className="inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-medium"
            style={{ backgroundColor: "var(--paper-elevated)" }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync logs {sync?.latestBlock ? `(#${sync.latestBlock})` : ""}
          </Link>
          <Link
            href="/errands/new"
            className="inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-medium"
            style={{ backgroundColor: "var(--ink)", color: "var(--paper)" }}
          >
            <Plus className="h-3.5 w-3.5" />
            New Errand
          </Link>
        </div>
      </div>

      {!deployed && (
        <div
          className="mt-6 rounded-xl border p-5 text-sm"
          style={{ borderColor: "var(--clay)", backgroundColor: "var(--clay-soft)" }}
        >
          <p className="font-semibold" style={{ color: "var(--clay)" }}>
            Contracts not yet pointed to an active Aevum Testnet deployment
          </p>
          <p className="mt-1 text-[var(--ink)]">
            Deploy via <span className="font-mono-hash text-xs">contracts/script/Deploy.s.sol</span>{" "}
            with <span className="font-mono-hash text-xs">--legacy</span> and populate{" "}
            all five <span className="font-mono-hash text-xs">NEXT_PUBLIC_*_ADDRESS</span> values in{" "}
            <span className="font-mono-hash text-xs">.env.local</span>. You can still test Confirmation
            of Payee, Invoice Intelligence, WOTS+ key generation, and the Errand Agent right now.
          </p>
        </div>
      )}

      {errands.length === 0 ? (
        <div
          className="mt-8 rounded-2xl border p-10 text-center"
          style={{ backgroundColor: "var(--paper-elevated)" }}
        >
          <p className="font-voice text-2xl">No Errands indexed yet.</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--muted)]">
            Seal your first Errand from a school fee schedule or pharmacy bill, or ask the Errand
            Agent to draft one for you.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <Link
              href="/errands/new"
              className="inline-flex items-center gap-2 rounded-md px-4 py-2.5 text-sm font-medium"
              style={{ backgroundColor: "var(--ink)", color: "var(--paper)" }}
            >
              Seal an Errand
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/agent"
              className="inline-flex items-center gap-2 rounded-md border px-4 py-2.5 text-sm font-medium"
              style={{ backgroundColor: "var(--paper)" }}
            >
              Ask Errand Agent
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
          {errands.map((e) => (
            <Link
              key={e.id}
              href={`/errands/${e.id}`}
              className="group block rounded-2xl border p-6 transition-editorial hover:-translate-y-0.5"
              style={{ backgroundColor: "var(--paper-elevated)" }}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-mono-hash text-[11px] uppercase tracking-wider text-[var(--muted)]">
                    ERRAND #{String(e.id).padStart(4, "0")} · {e.status.toUpperCase()}
                  </p>
                  <p className="font-voice mt-1 text-2xl">{e.purposeLabel}</p>
                </div>
                <QuantumSeal sealCommit={e.sealCommit} spent={e.sealSpent} size={54} />
              </div>

              <div className="mt-5 grid grid-cols-2 gap-4 border-t pt-4 text-xs">
                <div>
                  <p className="text-[var(--muted)]">Remaining balance</p>
                  <p className="tabular-nums-hero mt-0.5 text-lg font-semibold">
                    {formatTusd8(e.balance)}
                  </p>
                </div>
                <div>
                  <p className="text-[var(--muted)]">Initial sealed</p>
                  <p className="tabular-nums-hero mt-0.5 text-lg font-medium text-[var(--muted)]">
                    {formatTusd8(e.initialAmount)}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs">
                <SealStatusPill spent={e.sealSpent} />
                <span className="font-mono-hash text-[var(--muted)]">
                  Payees: {e.payees.map((p) => shortenHash(p, 4, 4)).join(", ")}
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
