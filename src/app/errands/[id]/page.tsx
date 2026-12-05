"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAccount, useWriteContract } from "wagmi";
import { Loader2, Lock, RefreshCw, ShieldAlert } from "lucide-react";
import { QuantumSeal, SealStatusPill } from "@/components/QuantumSeal";
import { ERRAND_VAULT_ABI } from "@/lib/abis";
import { AEVUM_CHAIN_ID, getContractAddresses } from "@/lib/chain";
import {
  CATEGORY_LABELS,
  buildWhatsAppShareUrl,
  explorerTxUrl,
  formatTusd8,
  shortenHash,
} from "@/lib/format";
import type { IndexedClaim, IndexedErrand } from "@/lib/indexer";
import {
  computeReclaimDigest,
  decryptWotsRecovery,
  deriveWotsKeypair,
  signWots,
  verifyWotsLocal,
} from "@/lib/wots";

export default function ErrandDetailPage() {
  const params = useParams<{ id: string }>();
  const id = Number(params.id);
  const { address } = useAccount();
  const { writeContractAsync } = useWriteContract();
  const addrs = getContractAddresses();

  const [errand, setErrand] = useState<IndexedErrand | null>(null);
  const [claims, setClaims] = useState<IndexedClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [passphrase, setPassphrase] = useState("idira-term2-seal");
  const [uploadedRecovery, setUploadedRecovery] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadErrand = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/errands/${id}`);
      const data = await res.json();
      if (res.ok) {
        setErrand(data.errand);
        setClaims(data.claims ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadErrand();
  }, [loadErrand]);

  async function handleSweep() {
    if (!errand) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/relay", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "sweep", errandId: String(errand.id) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sweep failed");
      setFeedback(`Swept unspent balance back to sender. Tx: ${data.txHash}`);
      await loadErrand();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Sweep failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleReclaimSealed() {
    if (!errand) return;
    setBusy(true);
    setFeedback(null);
    try {
      const stored =
        uploadedRecovery ??
        localStorage.getItem(`idira-seal-${errand.sealCommit.toLowerCase()}`);
      if (!stored) {
        throw new Error(
          "No WOTS+ recovery JSON found in browser storage. Upload your recovery .json file."
        );
      }
      const decrypted = await decryptWotsRecovery(stored, passphrase);
      const kp = deriveWotsKeypair(decrypted.masterSeed, decrypted.pubSeed);
      const digest = computeReclaimDigest(errand.id, AEVUM_CHAIN_ID, addrs.errandVault);
      const wotsProof = signWots(kp, digest);

      if (!verifyWotsLocal(digest, errand.sealCommit as `0x${string}`, wotsProof)) {
        throw new Error("Local WOTS+ verification failed against sealCommit.");
      }

      const txHash = await writeContractAsync({
        address: addrs.errandVault,
        abi: ERRAND_VAULT_ABI,
        functionName: "reclaimSealed",
        type: "legacy",
        args: [BigInt(errand.id), wotsProof],
      });
      setFeedback(`Early PQ reclaim submitted: ${txHash}`);
      await fetch("/api/indexer", { method: "POST" });
      await loadErrand();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Reclaim failed");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16 text-sm text-[var(--muted)]">
        Loading Errand #{id} from Aevum index...
      </div>
    );
  }

  if (!errand) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-16">
        <p className="font-voice text-2xl">Errand #{id} not found on-chain.</p>
        <Link href="/errands" className="mt-4 inline-block text-sm underline">
          Back to Errands
        </Link>
      </div>
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const isExpired = nowSec >= errand.expiry;
  const settledTotal = claims
    .filter((c) => c.status === "Settled")
    .reduce((acc, c) => acc + BigInt(c.amount), 0n);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b pb-6">
        <div>
          <p className="font-mono-hash text-xs uppercase tracking-wider text-[var(--muted)]">
            ERRAND #{String(errand.id).padStart(4, "0")} ·{" "}
            {CATEGORY_LABELS[errand.payeeCategory] ?? "Category"}
          </p>
          <h1 className="font-voice mt-1 text-3xl">{errand.purposeLabel}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <SealStatusPill spent={errand.sealSpent} />
            <Link
              href={`/r/${errand.id}`}
              className="rounded-md border px-3 py-1 text-xs font-medium hover:opacity-80"
            >
              Open Proof of Errand receipt
            </Link>
            <a
              href={buildWhatsAppShareUrl(
                `Proof of Errand #${errand.id}: ${window.location.origin}/r/${errand.id}`
              )}
              target="_blank"
              rel="noreferrer"
              className="rounded-md px-3 py-1 text-xs font-medium"
              style={{ backgroundColor: "var(--moss)", color: "#F7F5EF" }}
            >
              Share via wa.me
            </a>
          </div>
        </div>
        <QuantumSeal sealCommit={errand.sealCommit} spent={errand.sealSpent} size={82} />
      </div>

      {/* Balances & Trust UX */}
      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border p-4" style={{ backgroundColor: "var(--paper-elevated)" }}>
          <p className="text-xs text-[var(--muted)]">Available balance</p>
          <p className="tabular-nums-hero mt-1 text-2xl font-semibold">
            {formatTusd8(errand.balance)}
          </p>
        </div>
        <div className="rounded-xl border p-4" style={{ backgroundColor: "var(--paper-elevated)" }}>
          <p className="text-xs text-[var(--muted)]">Settled to purpose</p>
          <p className="tabular-nums-hero mt-1 text-2xl font-semibold" style={{ color: "var(--moss)" }}>
            {formatTusd8(settledTotal)}
          </p>
        </div>
        <div className="rounded-xl border p-4" style={{ backgroundColor: "var(--paper-elevated)" }}>
          <p className="text-xs text-[var(--muted)]">Pending guardian approval</p>
          <p className="tabular-nums-hero mt-1 text-2xl font-semibold" style={{ color: "var(--clay)" }}>
            {formatTusd8(errand.pendingAmount)}
          </p>
        </div>
      </div>

      {feedback && (
        <div className="mt-5 rounded-xl border p-4 font-mono-hash text-xs" style={{ backgroundColor: "var(--paper-elevated)" }}>
          {feedback}
        </div>
      )}

      {/* Claims timeline */}
      <section className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">Claim &amp; release timeline</h2>
          <button
            type="button"
            onClick={() => void loadErrand()}
            className="cursor-pointer inline-flex items-center gap-1.5 text-xs text-[var(--muted)] hover:underline"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>

        {claims.length === 0 ? (
          <p className="mt-3 rounded-xl border p-5 text-sm text-[var(--muted)]">
            No claims submitted yet. Verified payees can submit a claim in the{" "}
            <Link href="/payee" className="underline">
              Payee Console
            </Link>
            .
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {claims.map((c) => (
              <div
                key={c.claimId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 text-sm"
                style={{ backgroundColor: "var(--paper-elevated)" }}
              >
                <div>
                  <p className="font-mono-hash text-xs text-[var(--muted)]">
                    CLAIM #{c.claimId} · {shortenHash(c.payee, 6, 4)}
                  </p>
                  <p className="tabular-nums-hero mt-0.5 text-lg font-semibold">
                    {formatTusd8(c.amount)}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className="rounded-full px-3 py-1 font-mono-hash text-xs"
                    style={{
                      backgroundColor:
                        c.status === "Settled" ? "var(--moss-soft)" : "var(--clay-soft)",
                      color: c.status === "Settled" ? "var(--moss)" : "var(--clay)",
                    }}
                  >
                    {c.status}
                  </span>
                  <a
                    href={explorerTxUrl(c.txHash)}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono-hash text-xs underline"
                  >
                    {shortenHash(c.txHash, 6, 4)} ↗
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Undo: Sweep or Early PQ Reclaim */}
      {!errand.closed && (
        <section className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2">
          <div className="rounded-2xl border p-5" style={{ backgroundColor: "var(--paper-elevated)" }}>
            <h3 className="font-semibold">Permissionless expiry sweep (ERR-4)</h3>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Expires {new Date(errand.expiry * 1000).toLocaleString()}. Anyone can trigger{" "}
              <span className="font-mono-hash">sweep({errand.id})</span> once expired.
            </p>
            <button
              type="button"
              disabled={!isExpired || busy}
              onClick={() => void handleSweep()}
              className="cursor-pointer mt-4 inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-medium disabled:opacity-45"
              style={{ backgroundColor: "var(--ink)", color: "var(--paper)" }}
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isExpired ? "Sweep expired Errand" : "Not yet expired"}
            </button>
          </div>

          <div className="rounded-2xl border p-5" style={{ backgroundColor: "var(--paper-elevated)" }}>
            <h3 className="flex items-center gap-1.5 font-semibold">
              <Lock className="h-4 w-4 text-[var(--clay)]" />
              Early reclaim with WOTS+ seal (QS-1)
            </h3>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Requires sender ECDSA ({shortenHash(errand.sender, 4, 4)}) plus your one-time WOTS+
              key.
            </p>
            <input
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="Recovery passphrase"
              className="mt-3 w-full rounded-md border px-3 py-1.5 text-xs"
              style={{ backgroundColor: "var(--paper)" }}
            />
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <label className="cursor-pointer rounded-md border px-3 py-1.5 text-xs">
                Load recovery JSON
                <input
                  type="file"
                  accept="application/json"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setUploadedRecovery(await f.text());
                  }}
                />
              </label>
              <button
                type="button"
                disabled={busy || !address}
                onClick={() => void handleReclaimSealed()}
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-md px-4 py-1.5 text-xs font-medium disabled:opacity-45"
                style={{ backgroundColor: "var(--clay)", color: "#F7F5EF" }}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                Reclaim early (PQ)
              </button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
