import Link from "next/link";
import { ArrowRight, BadgeCheck, Plus, Sparkles } from "lucide-react";
import { QuantumSeal } from "@/components/QuantumSeal";
import { areContractsDeployed } from "@/lib/chain";
import { CATEGORY_LABELS, formatTusd8 } from "@/lib/format";
import { listClaimsForErrand, listErrands, listPayees, syncEventsOnDemand } from "@/lib/indexer";

export const dynamic = "force-dynamic";

export default async function ErrandsHomePage() {
  await syncEventsOnDemand().catch(() => null);
  const [errands, claims, payees] = await Promise.all([
    listErrands(),
    listClaimsForErrand(),
    listPayees().catch(() => []),
  ]);
  const deployed = areContractsDeployed();
  const names = new Map(payees.map((p) => [p.address.toLowerCase(), p.legalName]));

  const open = errands.filter((e) => !e.closed);
  const totalOpen = open.reduce((acc, e) => acc + BigInt(e.balance) + BigInt(e.pendingAmount), 0n);
  const totalDelivered = claims
    .filter((c) => c.status === "Settled")
    .reduce((acc, c) => acc + BigInt(c.amount), 0n);
  const waiting = claims.filter((c) => c.status === "Pending").length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">My Errands</p>
          <h1 className="font-serif-display mt-1 text-4xl sm:text-5xl">
            Every send, <span className="font-voice">tracked.</span>
          </h1>
        </div>
        <Link href="/errands/new" className="btn btn-primary">
          <Plus className="h-4 w-4" />
          New Errand
        </Link>
      </div>

      <div className="mt-7 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[
          { label: "Set aside right now", value: formatTusd8(totalOpen), tone: "var(--ink)" },
          { label: "Delivered to purpose", value: formatTusd8(totalDelivered), tone: "var(--moss)" },
          { label: "Claims waiting for a guardian", value: String(waiting), tone: waiting ? "var(--amber)" : "var(--ink)" },
        ].map((s) => (
          <div key={s.label} className="card p-5">
            <p className="text-xs font-semibold text-[var(--muted)]">{s.label}</p>
            <p className="tabular-nums-hero mt-1.5 text-2xl font-semibold" style={{ color: s.tone }}>
              {s.value}
            </p>
          </div>
        ))}
      </div>

      {!deployed && (
        <div className="mt-6 rounded-2xl border p-5 text-sm" style={{ borderColor: "var(--amber)", backgroundColor: "var(--amber-soft)" }}>
          <p className="font-semibold" style={{ color: "var(--amber)" }}>
            Contracts aren&apos;t configured for this deployment
          </p>
          <p className="mt-1">
            Set the five <span className="font-mono-hash text-xs">NEXT_PUBLIC_*_ADDRESS</span> values after running{" "}
            <span className="font-mono-hash text-xs">contracts/script/Deploy.s.sol</span>. Payee checks and the
            Errand Agent still work in the meantime.
          </p>
        </div>
      )}

      {errands.length === 0 ? (
        <div className="card mt-6 flex flex-col items-center px-6 py-14 text-center">
          <span className="grid h-14 w-14 place-items-center rounded-2xl" style={{ backgroundColor: "var(--forest)", color: "var(--lime)" }}>
            <Sparkles className="h-6 w-6" />
          </span>
          <p className="font-serif-display mt-5 text-3xl">No Errands yet</p>
          <p className="mt-2 max-w-md text-sm text-[var(--muted)]">
            Start from a school fee schedule or a pharmacy bill, or tell the Errand Agent what the
            money is for and it will draft one for you.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Link href="/errands/new" className="btn btn-primary">
              Send your first Errand
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href="/agent" className="btn btn-ghost">
              Ask the Errand Agent
            </Link>
          </div>
        </div>
      ) : (
        <ul className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
          {errands.map((e) => {
            const initial = BigInt(e.initialAmount);
            const delivered = claims
              .filter((c) => c.errandId === e.id && c.status === "Settled")
              .reduce((acc, c) => acc + BigInt(c.amount), 0n);
            const pending = claims.some((c) => c.errandId === e.id && c.status === "Pending");
            const pct = initial > 0n ? Number((delivered * 100n) / initial) : 0;
            const pill = e.closed
              ? { cls: "pill-neutral", text: "Closed" }
              : pending
                ? { cls: "pill-amber", text: "Needs guardian" }
                : { cls: "pill-moss", text: delivered > 0n ? "Delivering" : "Active" };
            const payee = e.payees[0] ? names.get(e.payees[0].toLowerCase()) ?? "Verified payee" : "Verified payee";
            return (
              <li key={e.id}>
                <Link href={`/errands/${e.id}`} className="card group block p-6 transition-editorial hover:-translate-y-0.5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--muted)]">
                          #{e.id} · {CATEGORY_LABELS[e.payeeCategory] ?? "Payee"}
                        </span>
                        <span className={`pill ${pill.cls}`}>{pill.text}</span>
                      </div>
                      <p className="font-serif-display mt-2 truncate text-2xl">{e.purposeLabel}</p>
                      <p className="mt-1 flex items-center gap-1.5 text-sm text-[var(--muted)]">
                        <BadgeCheck className="h-4 w-4" style={{ color: "var(--moss)" }} />
                        {payee}
                      </p>
                    </div>
                    <QuantumSeal sealCommit={e.sealCommit} spent={e.sealSpent} size={52} />
                  </div>
                  <div className="mt-5 flex items-end justify-between gap-3">
                    <div>
                      <p className="text-xs text-[var(--muted)]">Delivered</p>
                      <p className="tabular-nums-hero text-lg font-semibold">
                        {formatTusd8(delivered)} <span className="text-sm font-medium text-[var(--muted)]">of {formatTusd8(initial)}</span>
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-sm font-semibold" style={{ color: "var(--forest-2)" }}>
                      Track
                      <ArrowRight className="h-4 w-4 transition-editorial group-hover:translate-x-0.5" />
                    </span>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full" style={{ backgroundColor: "var(--paper-sunk)" }}>
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, backgroundColor: "var(--moss)" }} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
