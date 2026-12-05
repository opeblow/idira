import Link from "next/link";
import { formatTusd8, shortenHash } from "@/lib/format";
import {
  getLedgerStats,
  listAuditLogs,
  listErrands,
  syncEventsOnDemand,
} from "@/lib/indexer";

export const dynamic = "force-dynamic";

export default async function ErrandLedgerPage() {
  const sync = await syncEventsOnDemand().catch(() => null);
  const [stats, errands, audit] = await Promise.all([
    getLedgerStats(),
    listErrands(),
    listAuditLogs(25),
  ]);

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-6">
        <div>
          <p className="font-mono-hash text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
            PUBLIC ERRAND LEDGER · LED-1
          </p>
          <h1 className="font-display mt-2 text-3xl font-semibold">Network Ledger</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Live metrics indexed on-demand from Aevum Testnet (chain 44005){" "}
            {sync?.latestBlock ? `at block #${sync.latestBlock}` : ""}.
          </p>
        </div>
        <form action="/api/keeper/sweep" method="POST">
          <button
            type="submit"
            className="cursor-pointer rounded-md border px-4 py-2 text-xs font-medium"
            style={{ backgroundColor: "var(--paper-elevated)" }}
          >
            Run permissionless keeper sweep
          </button>
        </form>
      </div>

      {/* North star & guardrails */}
      <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border p-5" style={{ backgroundColor: "var(--paper-elevated)" }}>
          <p className="font-mono-hash text-[11px] uppercase text-[var(--muted)]">
            Dollars delivered to purpose
          </p>
          <p className="tabular-nums-hero mt-2 text-2xl font-semibold" style={{ color: "var(--moss)" }}>
            {formatTusd8(stats.deliveredToPurpose)}
          </p>
        </div>
        <div className="rounded-xl border p-5" style={{ backgroundColor: "var(--paper-elevated)" }}>
          <p className="font-mono-hash text-[11px] uppercase text-[var(--muted)]">
            Errands sealed
          </p>
          <p className="tabular-nums-hero mt-2 text-2xl font-semibold">
            {stats.errandsSealed}
          </p>
        </div>
        <div className="rounded-xl border p-5" style={{ backgroundColor: "var(--paper-elevated)" }}>
          <p className="font-mono-hash text-[11px] uppercase text-[var(--muted)]">
            Claims refused
          </p>
          <p className="tabular-nums-hero mt-2 text-2xl font-semibold" style={{ color: "var(--clay)" }}>
            {stats.claimsRefused}
          </p>
        </div>
        <div className="rounded-xl border p-5" style={{ backgroundColor: "var(--paper-elevated)" }}>
          <p className="font-mono-hash text-[11px] uppercase text-[var(--muted)]">
            Funds returned
          </p>
          <p className="tabular-nums-hero mt-2 text-2xl font-semibold">
            {formatTusd8(stats.fundsReturned)}
          </p>
        </div>
      </div>

      {/* Recent Errands */}
      <section className="mt-10">
        <h2 className="font-display text-xl font-semibold">Recent Errands</h2>
        <div className="mt-3 overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-xs">
            <thead style={{ backgroundColor: "var(--paper-elevated)" }}>
              <tr className="border-b">
                <th className="px-4 py-3 font-mono-hash uppercase">ID</th>
                <th className="px-4 py-3 font-mono-hash uppercase">Purpose</th>
                <th className="px-4 py-3 font-mono-hash uppercase">Sealed</th>
                <th className="px-4 py-3 font-mono-hash uppercase">Remaining</th>
                <th className="px-4 py-3 font-mono-hash uppercase">Status</th>
                <th className="px-4 py-3 font-mono-hash uppercase">Receipt</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {errands.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-[var(--muted)]">
                    No Errands indexed yet.
                  </td>
                </tr>
              ) : (
                errands.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-3 font-mono-hash">#{e.id}</td>
                    <td className="px-4 py-3 font-medium">{e.purposeLabel}</td>
                    <td className="px-4 py-3 tabular-nums-hero">{formatTusd8(e.initialAmount)}</td>
                    <td className="px-4 py-3 tabular-nums-hero">{formatTusd8(e.balance)}</td>
                    <td className="px-4 py-3 font-mono-hash">{e.status}</td>
                    <td className="px-4 py-3">
                      <Link href={`/r/${e.id}`} className="underline">
                        Proof of Errand
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Audit log */}
      <section className="mt-10">
        <h2 className="font-display text-xl font-semibold">Audit &amp; Refusal Log</h2>
        <div className="mt-3 space-y-2">
          {audit.length === 0 ? (
            <p className="rounded-xl border p-5 text-sm text-[var(--muted)]">
              No audit events recorded yet.
            </p>
          ) : (
            audit.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-4 py-2.5 font-mono-hash text-xs"
                style={{ backgroundColor: "var(--paper-elevated)" }}
              >
                <span>
                  <strong className="text-[var(--ink)]">{a.action}</strong> · {a.subject}
                </span>
                <span className="text-[var(--muted)]">
                  {shortenHash(a.payloadHash, 6, 4)} · {new Date(a.ts).toLocaleTimeString()}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
