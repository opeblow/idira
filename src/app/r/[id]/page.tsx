import type { Metadata } from "next";
import Link from "next/link";
import { ReceiptActions } from "@/components/ReceiptActions";
import { QuantumSeal, SealStatusPill } from "@/components/QuantumSeal";
import { explorerTxUrl, formatTusd8, shortenHash } from "@/lib/format";
import {
  getErrandById,
  listClaimsForErrand,
  listPayees,
  syncEventsOnDemand,
} from "@/lib/indexer";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return {
    title: `Proof of Errand #${id} · Idira`,
    description: "Shareable on-chain purpose-bound remittance receipt on Aevum Testnet.",
    openGraph: {
      images: [`/api/og/${id}`],
    },
  };
}

export default async function ProofOfErrandPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const numericId = Number(id);
  await syncEventsOnDemand().catch(() => null);

  const errand = Number.isInteger(numericId) ? await getErrandById(numericId) : null;
  const claims = errand ? await listClaimsForErrand(numericId) : [];
  const payees = await listPayees();

  if (!errand) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div className="rounded-2xl border p-8" style={{ backgroundColor: "var(--paper-elevated)" }}>
          <p className="font-mono-hash text-xs uppercase tracking-wider text-[var(--muted)]">
            PROOF OF ERRAND · #{id}
          </p>
          <h1 className="font-voice mt-2 text-3xl">No on-chain receipt for #{id} yet.</h1>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Once an Errand is sealed and indexed from Aevum Testnet (chain 44005), its public
            Proof of Errand receipt renders here automatically.
          </p>
          <div className="mt-6 flex gap-3">
            <Link
              href="/errands/new"
              className="rounded-md px-4 py-2 text-xs font-medium"
              style={{ backgroundColor: "var(--ink)", color: "var(--paper)" }}
            >
              Seal an Errand
            </Link>
            <Link href="/ledger" className="rounded-md border px-4 py-2 text-xs font-medium">
              View Errand Ledger
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const settledClaims = claims.filter((c) => c.status === "Settled");
  const totalDelivered = settledClaims.reduce((acc, c) => acc + BigInt(c.amount), 0n);
  const initialAmt = BigInt(errand.initialAmount);
  const pctDelivered =
    initialAmt > 0n ? Number((totalDelivered * 100n) / initialAmt) : 0;

  const primaryPayeeAddress = settledClaims[0]?.payee ?? errand.payees[0];
  const matchedPayee = payees.find(
    (p) => p.address.toLowerCase() === primaryPayeeAddress?.toLowerCase()
  );
  const latestSettled = settledClaims[0];

  return (
    <div className="mx-auto max-w-xl px-4 py-10 sm:px-6">
      <article
        className="overflow-hidden rounded-2xl border shadow-sm"
        style={{ borderColor: "var(--rule)", backgroundColor: "var(--paper-elevated)" }}
      >
        {/* Dark editorial envelope card header matching PRD p.18 */}
        <div className="p-6 sm:p-8" style={{ backgroundColor: "#0F100D", color: "#F3F0E7" }}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-mono-hash text-[11px] uppercase tracking-[0.16em] text-[#A6A397]">
                ERRAND #{String(errand.id).padStart(4, "0")} · {errand.purposeLabel.toUpperCase()}
              </p>
              <h1 className="font-voice mt-1.5 text-2xl sm:text-3xl">
                {errand.purposeLabel}
              </h1>
              <p className="tabular-nums-hero mt-4 text-4xl font-semibold tracking-tight">
                {formatTusd8(totalDelivered, { showCurrency: false })}{" "}
                <span className="text-base font-normal text-[#A6A397]">tUSD8 delivered</span>
              </p>
            </div>
            <QuantumSeal sealCommit={errand.sealCommit} spent={errand.sealSpent} size={66} />
          </div>

          <div className="mt-6 h-2 w-full overflow-hidden rounded-full bg-[#2A2C27]">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.min(100, pctDelivered)}%`,
                backgroundColor: "#E3846A",
              }}
            />
          </div>
          <p className="mt-2 text-xs text-[#A6A397]">
            {formatTusd8(errand.balance)} remaining ·{" "}
            {errand.closed
              ? errand.sealSpent
                ? "reclaimed with WOTS+ seal"
                : "swept back to sender"
              : `returns to sender at expiry (${new Date(errand.expiry * 1000).toLocaleDateString()})`}
          </p>
        </div>

        {/* Receipt rows */}
        <div className="divide-y px-6 py-2 text-sm sm:px-8" style={{ borderColor: "var(--rule)" }}>
          <div className="flex items-center justify-between py-3.5">
            <span className="text-[var(--muted)]">Paid to</span>
            <span className="font-medium" style={{ color: "var(--moss)" }}>
              {matchedPayee?.legalName ?? shortenHash(primaryPayeeAddress, 6, 4)} · verified
            </span>
          </div>
          <div className="flex items-center justify-between py-3.5">
            <span className="text-[var(--muted)]">Invoice hash</span>
            <span className="font-mono-hash text-xs">
              {latestSettled
                ? `${shortenHash(latestSettled.invoiceRefHash, 8, 6)} · match`
                : "Awaiting payee claim"}
            </span>
          </div>
          <div className="flex items-center justify-between py-3.5">
            <span className="text-[var(--muted)]">Approved by</span>
            <span className="font-medium">
              Guardian ({shortenHash(errand.guardian, 4, 4)})
            </span>
          </div>
          <div className="flex items-center justify-between py-3.5">
            <span className="text-[var(--muted)]">Settled on Aevum</span>
            <a
              href={explorerTxUrl(latestSettled?.txHash ?? errand.txHash)}
              target="_blank"
              rel="noreferrer"
              className="font-mono-hash text-xs underline"
            >
              {shortenHash(latestSettled?.txHash ?? errand.txHash, 6, 4)} ↗
            </a>
          </div>
          <div className="flex items-center justify-between py-3.5">
            <span className="text-[var(--muted)]">Quantum Seal</span>
            <SealStatusPill spent={errand.sealSpent} />
          </div>
          {errand.copOverrideHash !==
            "0x0000000000000000000000000000000000000000000000000000000000000000" && (
            <div className="flex items-center justify-between py-3.5">
              <span className="text-[var(--muted)]">CoP Override Hash</span>
              <span className="font-mono-hash text-xs text-[var(--clay)]">
                {shortenHash(errand.copOverrideHash, 8, 6)}
              </span>
            </div>
          )}
        </div>

        <ReceiptActions errandId={errand.id} purposeLabel={errand.purposeLabel} />
      </article>
    </div>
  );
}
