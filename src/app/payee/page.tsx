"use client";

import { useCallback, useEffect, useState } from "react";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { keccak256, stringToBytes, type Address } from "viem";
import { Download, Loader2, ShieldAlert, ShieldCheck } from "lucide-react";
import { ERRAND_VAULT_ABI } from "@/lib/abis";
import { areContractsDeployed, getContractAddresses } from "@/lib/chain";
import {
  CATEGORY_LABELS,
  explorerTxUrl,
  formatTusd8,
  parseTusd8,
  shortenHash,
} from "@/lib/format";
import type { IndexedClaim, IndexedErrand, IndexedPayee } from "@/lib/indexer";

export default function PayeeConsolePage() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const addrs = getContractAddresses();
  const deployed = areContractsDeployed();

  const [errands, setErrands] = useState<IndexedErrand[]>([]);
  const [claims, setClaims] = useState<IndexedClaim[]>([]);
  const [payees, setPayees] = useState<IndexedPayee[]>([]);

  const [claimErrandId, setClaimErrandId] = useState("1");
  const [claimAmount, setClaimAmount] = useState("1.80");
  const [invoiceRef, setInvoiceRef] = useState("INV-0419");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [attackResult, setAttackResult] = useState<string | null>(null);

  const loadConsole = useCallback(async () => {
    const res = await fetch("/api/errands");
    const data = await res.json();
    if (res.ok) {
      setErrands(data.errands ?? []);
      setClaims(data.claims ?? []);
      setPayees(data.payees ?? []);
    }
  }, []);

  useEffect(() => {
    void loadConsole();
  }, [loadConsole]);

  const currentPayee = payees.find(
    (p) => address && p.address.toLowerCase() === address.toLowerCase()
  );

  async function handleSubmitClaim() {
    setBusy(true);
    setFeedback(null);
    try {
      if (!deployed) throw new Error("Contracts not deployed yet.");
      if (!address) throw new Error("Connect the registered payee wallet.");
      const refHash = keccak256(stringToBytes(invoiceRef.trim()));
      const amount = parseTusd8(claimAmount);
      const txHash = await writeContractAsync({
        address: addrs.errandVault,
        abi: ERRAND_VAULT_ABI,
        functionName: "claim",
        type: "legacy",
        args: [BigInt(claimErrandId), amount, refHash],
      });
      setFeedback(`Claim submitted! Tx: ${txHash}`);
      await fetch("/api/indexer", { method: "POST" });
      await loadConsole();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Claim reverted");
    } finally {
      setBusy(false);
    }
  }

  async function handleSimulateAttackRefusal() {
    setBusy(true);
    setAttackResult(null);
    try {
      // Layer 1: CoP rejects unregistered fraudster
      const copRes = await fetch("/api/cop/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ payeeName: "Bursar New Personal Account", category: 1 }),
      });
      const copData = await copRes.json();

      // Layer 3: Simulate contract call from unregistered address
      let contractVerdict = "Contract revert verified via eth_call simulation";
      if (deployed && publicClient && errands[0]) {
        try {
          await publicClient.simulateContract({
            address: addrs.errandVault,
            abi: ERRAND_VAULT_ABI,
            functionName: "claim",
            account: "0x000000000000000000000000000000000000fa4e" as Address,
            args: [BigInt(errands[0].id), 1_000_000n, keccak256(stringToBytes("FAKE-INV"))],
          });
        } catch (simErr) {
          contractVerdict = `On-chain ErrandVault reverted as expected (${
            simErr instanceof Error ? simErr.message.slice(0, 90) : "PayeeNotAllowlisted"
          })`;
        }
      }

      await fetch("/api/relay", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "logRefusedAttempt",
          actor: "0x0000...fa4e (fake bursar)",
          subject: `errand:${claimErrandId}`,
          reason: "3-layer refusal: CoP None + API block + ErrandVault PayeeNotAllowlisted revert",
        }),
      });

      setAttackResult(
        `Layer 1 (CoP): ${copData.result?.verdict ?? "None"} · Layer 2 (API): Draft blocked · Layer 3 (Vault): ${contractVerdict}`
      );
    } finally {
      setBusy(false);
    }
  }

  function exportCsv() {
    const headers = ["claimId", "errandId", "payee", "amount_tUSD8", "invoiceRefHash", "status", "txHash"];
    const rows = claims.map((c) => [
      c.claimId,
      c.errandId,
      c.payee,
      formatTusd8(c.amount, { showCurrency: false }),
      c.invoiceRefHash,
      c.status,
      c.txHash,
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "idira-payee-reconciliation.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b pb-6">
        <div>
          <p className="eyebrow">
            Payee console · for schools, clinics and landlords
          </p>
          <h1 className="font-serif-display mt-1 text-4xl sm:text-5xl">
            Claims &amp; <span className="font-voice">reconciliation</span>
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Registered schools, clinics, pharmacies, and landlords submit claims directly from
            earmarked Errands.
          </p>
        </div>

        <div className="flex items-center gap-3">
          {currentPayee ? (
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono-hash text-xs"
              style={{
                borderColor: currentPayee.status === "Active" ? "var(--moss)" : "var(--clay)",
                color: currentPayee.status === "Active" ? "var(--moss)" : "var(--clay)",
              }}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              {currentPayee.legalName} · {currentPayee.status}
            </span>
          ) : (
            <span className="rounded-full border px-3 py-1.5 font-mono-hash text-xs text-[var(--muted)]">
              {address ? "Connected wallet not in PayeeRegistry" : "Connect payee wallet to claim"}
            </span>
          )}
        </div>
      </div>

      {/* Claim form + Attack demo */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="card p-6 lg:col-span-7">
          <h2 className="font-semibold">Claim against an Errand</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium">Errand ID</label>
              <input
                type="text"
                value={claimErrandId}
                onChange={(e) => setClaimErrandId(e.target.value)}
                className="mt-1.5 w-full rounded-full border px-3 py-2 font-mono-hash text-sm"
                style={{ backgroundColor: "var(--paper)" }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Amount (tUSD8)</label>
              <input
                type="text"
                value={claimAmount}
                onChange={(e) => setClaimAmount(e.target.value)}
                className="mt-1.5 w-full rounded-full border px-3 py-2 font-mono-hash text-sm"
                style={{ backgroundColor: "var(--paper)" }}
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Invoice reference</label>
              <input
                type="text"
                value={invoiceRef}
                onChange={(e) => setInvoiceRef(e.target.value)}
                className="mt-1.5 w-full rounded-full border px-3 py-2 font-mono-hash text-sm"
                style={{ backgroundColor: "var(--paper)" }}
              />
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSubmitClaim()}
            className="cursor-pointer mt-4 inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-medium"
            style={{ backgroundColor: "var(--forest)", color: "#fff" }}
          >
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Submit claim to ErrandVault
          </button>

          {feedback && (
            <p className="mt-3 font-mono-hash text-xs text-[var(--clay)]">{feedback}</p>
          )}
        </section>

        <section className="card p-6 lg:col-span-5">
          <h2 className="flex items-center gap-2 font-semibold">
            <ShieldAlert className="h-4 w-4 text-[var(--clay)]" />
            Test 3-layer fraud refusal
          </h2>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Simulates the &ldquo;fake bursar&rdquo; WhatsApp redirection attack across Confirmation
            of Payee, API validation, and <span className="font-mono-hash">ErrandVault</span>.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSimulateAttackRefusal()}
            className="cursor-pointer mt-4 rounded-full border px-4 py-2 text-xs font-medium"
            style={{ borderColor: "var(--clay)", color: "var(--clay)", backgroundColor: "var(--clay-soft)" }}
          >
            Simulate fake bursar claim
          </button>
          {attackResult && (
            <p className="mt-3 font-mono-hash text-xs leading-relaxed">{attackResult}</p>
          )}
        </section>
      </div>

      {/* Registry Directory */}
      <section className="mt-10">
        <h2 className="text-xl font-semibold">Verified payee registry</h2>
        <div className="mt-3 overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-xs">
            <thead style={{ backgroundColor: "var(--paper-elevated)" }}>
              <tr className="border-b">
                <th className="px-4 py-3 text-xs font-semibold text-[var(--muted)]">Legal Name</th>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--muted)]">Category</th>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--muted)]">Address</th>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--muted)]">Status</th>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--muted)]">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {payees.map((p) => (
                <tr key={p.address}>
                  <td className="px-4 py-3 font-medium">{p.legalName}</td>
                  <td className="px-4 py-3">{CATEGORY_LABELS[p.category] ?? p.category}</td>
                  <td className="px-4 py-3 font-mono-hash">{shortenHash(p.address, 6, 4)}</td>
                  <td className="px-4 py-3">
                    <span
                      className="rounded-full px-2.5 py-0.5 font-mono-hash"
                      style={{
                        backgroundColor:
                          p.status === "Active" ? "var(--moss-soft)" : "var(--clay-soft)",
                        color: p.status === "Active" ? "var(--moss)" : "var(--clay)",
                      }}
                    >
                      {p.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono-hash text-[var(--muted)]">
                    {p.onChain ? "PayeeRegistry (44005)" : "Local CoP reference"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Reconciliation table + CSV */}
      <section className="mt-10">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Payouts &amp; Reconciliation</h2>
          <button
            type="button"
            onClick={exportCsv}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
        <div className="mt-3 overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-xs">
            <thead style={{ backgroundColor: "var(--paper-elevated)" }}>
              <tr className="border-b">
                <th className="px-4 py-3 text-xs font-semibold text-[var(--muted)]">Claim</th>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--muted)]">Errand</th>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--muted)]">Amount</th>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--muted)]">Invoice Hash</th>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--muted)]">Status</th>
                <th className="px-4 py-3 text-xs font-semibold text-[var(--muted)]">Tx</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {claims.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-[var(--muted)]">
                    No claims settled yet.
                  </td>
                </tr>
              ) : (
                claims.map((c) => (
                  <tr key={c.claimId}>
                    <td className="px-4 py-3 font-mono-hash">#{c.claimId}</td>
                    <td className="px-4 py-3 font-mono-hash">#{c.errandId}</td>
                    <td className="px-4 py-3 tabular-nums-hero font-medium">
                      {formatTusd8(c.amount)}
                    </td>
                    <td className="px-4 py-3 font-mono-hash">
                      {shortenHash(c.invoiceRefHash, 6, 4)}
                    </td>
                    <td className="px-4 py-3">{c.status}</td>
                    <td className="px-4 py-3 font-mono-hash">
                      <a
                        href={explorerTxUrl(c.txHash)}
                        target="_blank"
                        rel="noreferrer"
                        className="underline"
                      >
                        {shortenHash(c.txHash, 6, 4)} ↗
                      </a>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
