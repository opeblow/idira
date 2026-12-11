"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useAccount, useWriteContract } from "wagmi";
import {
  ArrowLeft,
  BadgeCheck,
  Check,
  Clock3,
  ExternalLink,
  Fingerprint,
  Loader2,
  Lock,
  MessageCircle,
  ReceiptText,
  RefreshCw,
  ShieldAlert,
  Undo2,
  X,
} from "lucide-react";
import { QuantumSeal } from "@/components/QuantumSeal";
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
  const [passphrase, setPassphrase] = useState("");
  const [payeeNames, setPayeeNames] = useState<Record<string, string>>({});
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
        const names: Record<string, string> = {};
        for (const p of (data.payees ?? []) as { address: string; legalName: string }[]) {
          names[p.address.toLowerCase()] = p.legalName;
        }
        setPayeeNames(names);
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
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-10">
        <div className="h-8 w-48 animate-pulse rounded-lg" style={{ backgroundColor: "var(--paper-sunk)" }} />
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-96 animate-pulse rounded-[18px] lg:col-span-7" style={{ backgroundColor: "var(--paper-sunk)" }} />
          <div className="h-64 animate-pulse rounded-[18px] lg:col-span-5" style={{ backgroundColor: "var(--paper-sunk)" }} />
        </div>
        <p className="mt-4 text-sm text-[var(--muted)]">Reading Errand #{id} from Aevum…</p>
      </div>
    );
  }

  if (!errand) {
    return (
      <div className="mx-auto max-w-xl px-4 py-20 text-center">
        <p className="font-serif-display text-4xl">Errand #{id} not found</p>
        <p className="mt-2 text-sm text-[var(--muted)]">It may not be indexed yet, or the link is wrong.</p>
        <Link href="/errands" className="btn btn-primary mt-6">
          Back to my Errands
        </Link>
      </div>
    );
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const isExpired = nowSec >= errand.expiry;
  const settledTotal = claims
    .filter((c) => c.status === "Settled")
    .reduce((acc, c) => acc + BigInt(c.amount), 0n);
  const threshold = BigInt(errand.guardianThreshold);
  const bigClaims = claims.filter((c) => BigInt(c.amount) > threshold);
  const pendingClaims = claims.filter((c) => c.status === "Pending");
  const payeeLabel = (addr: string) => payeeNames[addr.toLowerCase()] ?? shortenHash(addr, 6, 4);
  const primaryPayee = errand.payees[0] ? payeeLabel(errand.payees[0]) : "Verified payee";
  const expiryLabel = new Date(errand.expiry * 1000).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const initial = BigInt(errand.initialAmount);
  const deliveredPct = initial > 0n ? Number((settledTotal * 100n) / initial) : 0;

  type StepState = "done" | "current" | "waiting" | "skipped" | "failed";
  const steps: { title: string; detail: string; state: StepState; tx?: string }[] = [
    {
      title: "Sealed and funded",
      detail: `${formatTusd8(errand.initialAmount)} locked for ${errand.purposeLabel.toLowerCase()}. Only ${primaryPayee} can claim it.`,
      state: "done",
      tx: errand.txHash,
    },
    {
      title: `${primaryPayee} claims against an invoice`,
      detail:
        claims.length === 0
          ? `Waiting for a claim. Each claim is capped at ${formatTusd8(errand.perClaimCap)}.`
          : `${claims.length} claim${claims.length === 1 ? "" : "s"} submitted.`,
      state: claims.length > 0 ? "done" : errand.closed ? "skipped" : "current",
      // The indexer replaces a claim's tx hash once it settles, so only a still-pending claim points at its own claim tx.
      tx: claims.find((c) => c.status === "Pending")?.txHash,
    },
    {
      title: "Guardian approves large claims",
      detail:
        bigClaims.length === 0
          ? `Only needed for claims above ${formatTusd8(errand.guardianThreshold)}.`
          : pendingClaims.length > 0
            ? `${pendingClaims.length} claim${pendingClaims.length === 1 ? " is" : "s are"} waiting for Face ID approval.`
            : "Guardian decided on every large claim.",
      tx: bigClaims.find((c) => c.status !== "Pending")?.txHash,
      state:
        bigClaims.length === 0
          ? claims.length > 0 ? "skipped" : "waiting"
          : pendingClaims.length > 0
            ? "current"
            : "done",
    },
    {
      title: "Paid to purpose",
      detail:
        settledTotal > 0n
          ? `${formatTusd8(settledTotal)} delivered to ${primaryPayee}.`
          : "Funds go straight to the payee, never to an intermediary.",
      state: settledTotal > 0n ? "done" : "waiting",
      tx: claims.find((c) => c.status === "Settled")?.txHash,
    },
    {
      title: errand.closed ? "Closed, unspent money returned" : "Unspent money returns",
      detail: errand.closed
        ? errand.sealSpent
          ? "You took the money back early with your post-quantum recovery key."
          : "The leftover balance went back to the sender."
        : `On ${expiryLabel}, anything unspent goes back to the sender.`,
      state: errand.closed ? "done" : "waiting",
    },
  ];

  const statusPill = errand.closed
    ? { cls: "pill-neutral", text: "Closed" }
    : pendingClaims.length > 0
      ? { cls: "pill-amber", text: "Needs guardian" }
      : settledTotal > 0n
        ? { cls: "pill-moss", text: "Delivering" }
        : { cls: "pill-moss", text: "Active" };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <Link href="/errands" className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--muted)] hover:text-[var(--ink)]">
        <ArrowLeft className="h-4 w-4" />
        My Errands
      </Link>

      {/* Header card */}
      <section className="card-forest mt-4 overflow-hidden p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="pill" style={{ backgroundColor: "rgba(255,255,255,0.12)", color: "#fff" }}>
                Errand #{errand.id} · {CATEGORY_LABELS[errand.payeeCategory] ?? "Payee"}
              </span>
              <span className={`pill ${statusPill.cls}`}>{statusPill.text}</span>
            </div>
            <h1 className="font-serif-display mt-4 text-4xl text-white sm:text-5xl">{errand.purposeLabel}</h1>
            <p className="mt-2 flex items-center gap-1.5" style={{ color: "rgba(233,243,236,0.8)" }}>
              <BadgeCheck className="h-4 w-4" style={{ color: "var(--lime)" }} />
              Only payable to {errand.payees.map(payeeLabel).join(", ")}
            </p>
          </div>
          <QuantumSeal sealCommit={errand.sealCommit} spent={errand.sealSpent} size={84} />
        </div>

        <div className="mt-8 grid grid-cols-2 gap-5 sm:grid-cols-4">
          {[
            ["Sealed", formatTusd8(errand.initialAmount)],
            ["Delivered", formatTusd8(settledTotal)],
            ["Awaiting guardian", formatTusd8(errand.pendingAmount)],
            ["Still available", formatTusd8(errand.balance)],
          ].map(([label, value]) => (
            <div key={label}>
              <p className="text-xs font-semibold" style={{ color: "rgba(233,243,236,0.65)" }}>{label}</p>
              <p className="tabular-nums-hero mt-1 text-xl font-semibold text-white sm:text-2xl">{value}</p>
            </div>
          ))}
        </div>
        <div className="mt-6 h-2 overflow-hidden rounded-full" style={{ backgroundColor: "rgba(255,255,255,0.12)" }}>
          <div className="h-full rounded-full" style={{ width: `${Math.min(100, deliveredPct)}%`, backgroundColor: "var(--lime)" }} />
        </div>
        <p className="mt-2 text-xs" style={{ color: "rgba(233,243,236,0.65)" }}>
          {deliveredPct}% delivered to purpose
        </p>
      </section>

      {feedback && (
        <div role="status" className="font-mono-hash mt-5 break-all rounded-2xl border p-4 text-xs" style={{ backgroundColor: "var(--paper-elevated)" }}>
          {feedback}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Tracker */}
        <section className="card p-6 sm:p-7 lg:col-span-7">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">Where the money is</h2>
            <button type="button" onClick={() => void loadErrand()} className="btn btn-ghost btn-sm">
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </button>
          </div>
          <ol className="mt-6">
            {steps.map((s, i) => {
              const color =
                s.state === "done" ? "var(--moss)" : s.state === "current" ? "var(--amber)" : s.state === "failed" ? "var(--clay)" : "var(--rule)";
              return (
                <li key={s.title} className="relative flex gap-4 pb-7 last:pb-0">
                  {i < steps.length - 1 && (
                    <span aria-hidden="true" className="absolute left-[15px] top-9 h-[calc(100%-28px)] w-0.5" style={{ backgroundColor: s.state === "done" ? "var(--moss)" : "var(--rule)" }} />
                  )}
                  <span
                    className="relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold"
                    style={{
                      backgroundColor: s.state === "done" ? "var(--moss)" : s.state === "current" ? "var(--amber-soft)" : "var(--paper-sunk)",
                      color: s.state === "done" ? "#fff" : s.state === "current" ? "var(--amber)" : "var(--muted)",
                      boxShadow: s.state === "current" ? `0 0 0 4px var(--amber-soft)` : undefined,
                    }}
                  >
                    {s.state === "done" ? <Check className="h-4 w-4" /> : s.state === "current" ? <Clock3 className="h-4 w-4" /> : s.state === "skipped" ? "–" : i + 1}
                  </span>
                  <div className="min-w-0 pt-0.5">
                    <p className="font-semibold" style={{ color: s.state === "waiting" || s.state === "skipped" ? "var(--muted)" : "var(--ink)" }}>
                      {s.title}
                      {s.state === "skipped" && <span className="ml-2 text-xs font-medium text-[var(--muted)]">Not needed</span>}
                    </p>
                    <p className="mt-0.5 text-sm text-[var(--muted)]">{s.detail}</p>
                    {s.tx && (
                      <a href={explorerTxUrl(s.tx)} target="_blank" rel="noreferrer" className="font-mono-hash mt-1.5 inline-flex items-center gap-1 text-xs font-medium hover:underline" style={{ color }}>
                        {shortenHash(s.tx, 8, 6)}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>

          {claims.length > 0 && (
            <div className="mt-8 border-t pt-6">
              <h3 className="text-sm font-semibold">Claims</h3>
              <ul className="mt-3 space-y-2">
                {claims.map((c) => {
                  const pill =
                    c.status === "Settled"
                      ? { cls: "pill-moss", text: "Paid", icon: <Check className="h-3 w-3" /> }
                      : c.status === "Pending"
                        ? { cls: "pill-amber", text: "Needs guardian", icon: <Fingerprint className="h-3 w-3" /> }
                        : { cls: "pill-clay", text: "Refused", icon: <X className="h-3 w-3" /> };
                  return (
                    <li key={c.claimId} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3" style={{ backgroundColor: "var(--paper)" }}>
                      <div className="min-w-0">
                        <p className="tabular-nums-hero text-lg font-semibold">{formatTusd8(c.amount)}</p>
                        <p className="text-xs text-[var(--muted)]">
                          Claim #{c.claimId} by {payeeLabel(c.payee)}
                          {c.invoiceRefPlain ? ` · ${c.invoiceRefPlain}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className={`pill ${pill.cls}`}>
                          {pill.icon}
                          {pill.text}
                        </span>
                        <a href={explorerTxUrl(c.txHash)} target="_blank" rel="noreferrer" className="text-[var(--muted)] hover:text-[var(--ink)]" aria-label={`Claim ${c.claimId} on explorer`}>
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </section>

        {/* Side panel */}
        <aside className="space-y-4 lg:col-span-5">
          <div className="card p-6">
            <h2 className="text-sm font-semibold">Rules locked in the contract</h2>
            <dl className="mt-4 space-y-3 text-sm">
              {[
                ["Most per claim", formatTusd8(errand.perClaimCap)],
                ["Guardian approves above", formatTusd8(errand.guardianThreshold)],
                ["Guardian", shortenHash(errand.guardian, 6, 4)],
                ["Unspent returns on", expiryLabel],
                ["Sender", shortenHash(errand.sender, 6, 4)],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3">
                  <dt className="text-[var(--muted)]">{k}</dt>
                  <dd className="font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-5 grid grid-cols-2 gap-2 border-t pt-5">
              <Link href={`/r/${errand.id}`} className="btn btn-ghost btn-sm">
                <ReceiptText className="h-3.5 w-3.5" />
                Receipt
              </Link>
              <a
                href={buildWhatsAppShareUrl(`Proof of Errand #${errand.id}: ${window.location.origin}/r/${errand.id}`)}
                target="_blank"
                rel="noreferrer"
                className="btn btn-lime btn-sm"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                Share
              </a>
            </div>
          </div>

          {!errand.closed && (
            <div className="card p-6">
              <h2 className="flex items-center gap-2 text-sm font-semibold">
                <Undo2 className="h-4 w-4" />
                Take the money back
              </h2>
              <div className="mt-4 rounded-xl p-4" style={{ backgroundColor: "var(--paper)" }}>
                <p className="text-sm font-semibold">After it expires</p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  From {expiryLabel}, anyone can return the unspent balance to the sender.
                </p>
                <button type="button" disabled={!isExpired || busy} onClick={() => void handleSweep()} className="btn btn-primary btn-sm mt-3">
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {isExpired ? "Return unspent money" : "Not expired yet"}
                </button>
              </div>

              <div className="mt-3 rounded-xl p-4" style={{ backgroundColor: "var(--paper)" }}>
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <Lock className="h-3.5 w-3.5" style={{ color: "var(--moss)" }} />
                  Early, with your recovery key
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  Needs the sender&apos;s wallet ({shortenHash(errand.sender, 4, 4)}) and your post-quantum recovery key.
                </p>
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder="Recovery passphrase"
                  className="input text-sm"
                  aria-label="Recovery passphrase"
                />
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <label className="btn btn-ghost btn-sm">
                    {uploadedRecovery ? "Recovery file loaded" : "Load recovery file"}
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
                  <button type="button" disabled={busy || !address || !passphrase} onClick={() => void handleReclaimSealed()} className="btn btn-sm" style={{ backgroundColor: "var(--clay)", color: "#fff" }}>
                    <ShieldAlert className="h-3.5 w-3.5" />
                    Reclaim now
                  </button>
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
