"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAccount, useSignTypedData } from "wagmi";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  FileUp,
  Loader2,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { QuantumSeal } from "@/components/QuantumSeal";
import {
  AEVUM_CHAIN_ID,
  RECEIVE_WITH_AUTHORIZATION_TYPES,
  TUSD8_EIP712_DOMAIN,
  areContractsDeployed,
  getContractAddresses,
  getPublicClient,
} from "@/lib/chain";
import { ERRAND_VAULT_ABI } from "@/lib/abis";
import type { CopResult } from "@/lib/cop";
import {
  CATEGORY_LABELS,
  PURPOSE_OPTIONS,
  buildWhatsAppShareUrl,
  explorerAddressUrl,
  formatTusd8,
  parseTusd8,
  purposeHashFromKey,
  shortenHash,
} from "@/lib/format";
import {
  computePubSeed,
  deriveWotsKeypair,
  encryptWotsRecovery,
} from "@/lib/wots";
import { bytesToHex, isAddress, keccak256, stringToBytes, type Address, type Hex } from "viem";

type PurposeKey = (typeof PURPOSE_OPTIONS)[number]["key"];

const PURPOSE_EMOJI: Record<PurposeKey, string> = {
  SCHOOL_FEES: "🎓",
  MEDICATION: "💊",
  CLINIC_CARE: "🩺",
  RENT: "🏠",
};

export default function NewErrandPage() {
  const { address, isConnected } = useAccount();
  const { signTypedDataAsync } = useSignTypedData();
  const addrs = getContractAddresses();
  const deployed = areContractsDeployed();

  // Step 1-2: Bill & extracted fields
  const [billText, setBillText] = useState(
    "Greenfeild College Ltd\nTerm 2 School Fees - Student: Tunde A.\nInvoice: INV-0419\nTotal Due: 4.20 tUSD8\nDue: 2026-12-30"
  );
  const [extracting, setExtracting] = useState(false);
  const [extractionMethod, setExtractionMethod] = useState<string | null>(null);
  const [injectionWarning, setInjectionWarning] = useState<string | null>(null);
  const [confidences, setConfidences] = useState<{
    payee: number;
    amount: number;
    ref: number;
  } | null>(null);

  const [purposeKey, setPurposeKey] = useState<PurposeKey>("SCHOOL_FEES");
  const [payeeNameInput, setPayeeNameInput] = useState("Greenfeild College Ltd");
  const [amountInput, setAmountInput] = useState("4.20");
  const [perClaimCapInput, setPerClaimCapInput] = useState("4.00");
  const [guardianThresholdInput, setGuardianThresholdInput] = useState("2.00");
  const [guardianAddress, setGuardianAddress] = useState("");
  const [expiryDays, setExpiryDays] = useState(30);
  const [invoiceRef, setInvoiceRef] = useState("INV-0419");

  // Step 3: Confirmation of Payee
  const [copLoading, setCopLoading] = useState(false);
  const [copResult, setCopResult] = useState<CopResult | null>(null);
  const [copPaidViaX402, setCopPaidViaX402] = useState(false);
  const [x402ChallengeInfo, setX402ChallengeInfo] = useState<string | null>(null);
  const [selectedPayeeAddress, setSelectedPayeeAddress] = useState<string>("");
  const [overrideReason, setOverrideReason] = useState("");

  // Step 5: WOTS+ & Sealing
  const [wotsPassphrase, setWotsPassphrase] = useState("");
  const [sealing, setSealing] = useState(false);
  const [sealResult, setSealResult] = useState<{
    txHash: string;
    explorerUrl: string;
    sealCommit: Hex;
    recoveryJson: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Prefill from the landing-page send card (?amount=&purpose=&payee=).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const a = q.get("amount");
    const p = q.get("purpose");
    const n = q.get("payee");
    if (a && /^\d+(\.\d{1,6})?$/.test(a) && Number(a) > 0) {
      setAmountInput(a);
      setPerClaimCapInput(a);
      setGuardianThresholdInput((Math.round(Number(a) * 50) / 100).toFixed(2));
    }
    if (p && PURPOSE_OPTIONS.some((o) => o.key === p)) setPurposeKey(p as PurposeKey);
    if (n) setPayeeNameInput(n.slice(0, 160));
  }, []);

  const selectedPurpose = useMemo(
    () => PURPOSE_OPTIONS.find((p) => p.key === purposeKey) ?? PURPOSE_OPTIONS[0],
    [purposeKey]
  );

  function invalidatePayeeVerification() {
    setCopResult(null);
    setSelectedPayeeAddress("");
    setOverrideReason("");
    setCopPaidViaX402(false);
  }

  // Sync guardian from locally created passkey account if present
  useEffect(() => {
    try {
      const saved = localStorage.getItem("idira-guardian-passkey");
      if (saved) {
        const parsed = JSON.parse(saved) as { guardianAddress?: string };
        if (parsed.guardianAddress) {
          setGuardianAddress(parsed.guardianAddress);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (address) setGuardianAddress((current) => current || address);
  }, [address, guardianAddress]);

  async function handleExtractBill(file?: File) {
    const supportedMimeTypes = new Set([
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/heic",
      "image/heif",
      "application/pdf",
    ]);
    if (file && file.size > 3 * 1024 * 1024) {
      setErrorMsg("Keep invoice uploads under 3 MB, or paste the invoice text instead.");
      return;
    }
    if (file && !supportedMimeTypes.has(file.type)) {
      setErrorMsg("Upload a JPEG, PNG, WebP, HEIC, HEIF, or PDF invoice.");
      return;
    }
    setExtracting(true);
    setErrorMsg(null);
    setInjectionWarning(null);
    try {
      let fileBase64: string | undefined;
      let mimeType: string | undefined;
      if (file) {
        mimeType = file.type || "image/png";
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let bin = "";
        for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        fileBase64 = btoa(bin);
      }

      const res = await fetch("/api/invoice/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: file ? "" : billText, fileBase64, mimeType }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Extraction failed");
      const ex = data.extracted;
      setPayeeNameInput(ex.payeeName);
      setAmountInput(ex.amountTusd8);
      setPerClaimCapInput(ex.amountTusd8);
      setInvoiceRef(ex.invoiceRef);
      setPurposeKey(ex.category);
      invalidatePayeeVerification();
      setExtractionMethod(ex.sourceMethod);
      setInjectionWarning(ex.injectionWarning ?? null);
      setConfidences({
        payee: ex.payeeConfidence,
        amount: ex.amountConfidence,
        ref: ex.refConfidence,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not extract invoice");
    } finally {
      setExtracting(false);
    }
  }

  async function handleRunCop(requireX402 = false) {
    invalidatePayeeVerification();
    setCopLoading(true);
    setErrorMsg(null);
    setX402ChallengeInfo(null);
    try {
      const endpoint = requireX402 ? "/api/cop/verify?x402=1" : "/api/cop/verify";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          payeeName: payeeNameInput,
          category: selectedPurpose.category,
        }),
      });
      const data = await res.json();
      if (res.status === 402) {
        setX402ChallengeInfo(
          `HTTP 402 Payment Required received from QDay x402 challenge: ${data.x402?.accepts?.[0]?.maxAmountRequired} atomic tUSD8 (0.01 tUSD8) to ${shortenHash(
            data.x402?.accepts?.[0]?.payTo ?? "",
            6,
            4
          )}. Use Free P0 Check or attach a signed X-PAYMENT header.`
        );
        return;
      }
      if (!res.ok) throw new Error(data.error || "CoP check failed");
      setCopResult(data.result);
      setCopPaidViaX402(Boolean(data.x402?.paid));
      if (data.result.matchedPayee) {
        setSelectedPayeeAddress(data.result.matchedPayee.address);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "CoP failed");
    } finally {
      setCopLoading(false);
    }
  }

  function downloadRecovery(jsonText: string, sealCommit: string) {
    const blob = new Blob([jsonText], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `idira-seal-${sealCommit.slice(2, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleSignAndSeal() {
    setErrorMsg(null);
    if (!isConnected || !address) {
      setErrorMsg("Connect your sender wallet first to sign the gasless EIP-3009 authorization.");
      return;
    }
    if (!isAddress(guardianAddress) || /^0x0{40}$/i.test(guardianAddress)) {
      setErrorMsg("Enter a valid guardian wallet address that can approve high-value claims.");
      return;
    }
    if (wotsPassphrase.trim().length < 12) {
      setErrorMsg("Choose a private recovery passphrase with at least 12 characters.");
      return;
    }
    if (!selectedPayeeAddress) {
      setErrorMsg("Run Confirmation of Payee and choose a verified payee address first.");
      return;
    }
    if (copResult && copResult.verdict !== "Match" && !overrideReason.trim()) {
      setErrorMsg("Anything other than an exact Match requires a typed override reason.");
      return;
    }
    if (!deployed) {
      setErrorMsg(
        "Contracts are not deployed in .env.local yet. Deploy via contracts/script/Deploy.s.sol first."
      );
      return;
    }

    setSealing(true);
    try {
      const amount = parseTusd8(amountInput);
      const perClaimCap = parseTusd8(perClaimCapInput);
      const guardianThreshold = parseTusd8(guardianThresholdInput);
      if (amount <= 0n || perClaimCap <= 0n || perClaimCap > amount) {
        throw new Error("Check amount and per-claim cap (cap must be > 0 and <= total).");
      }

      const now = Math.floor(Date.now() / 1000);
      const expiry = now + expiryDays * 86400;
      const validBefore = BigInt(now + 3600);
      const sealSalt = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
      const masterSeed = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
      const pubSeed = computePubSeed(address, sealSalt, AEVUM_CHAIN_ID, addrs.errandVault);
      const kp = deriveWotsKeypair(masterSeed, pubSeed);

      const copOverrideHash = overrideReason.trim()
        ? keccak256(stringToBytes(overrideReason.trim()))
        : ("0x0000000000000000000000000000000000000000000000000000000000000000" as Hex);

      // These must match exactly what /api/relay submits, because the EIP-3009 nonce
      // commits to every field: if anything differs the vault rejects the authorization.
      const errandParams = {
        sender: address,
        guardian: guardianAddress as Address,
        purpose: purposeHashFromKey(purposeKey),
        payeeCategory: selectedPurpose.category,
        payees: [selectedPayeeAddress as Address],
        amount,
        perClaimCap,
        guardianThreshold,
        expiry: BigInt(expiry),
        sealCommit: kp.sealCommit,
        copOverride: copOverrideHash,
      };
      const authNonce = await getPublicClient().readContract({
        address: addrs.errandVault,
        abi: ERRAND_VAULT_ABI,
        functionName: "errandAuthNonce",
        args: [errandParams],
      });

      const recoveryJson = await encryptWotsRecovery(
        {
          masterSeed,
          pubSeed,
          sealCommit: kp.sealCommit,
          errandNonce: authNonce,
        },
        wotsPassphrase
      );

      // Persist encrypted seal locally so sender can reclaim later
      const storeKey = `idira-seal-${kp.sealCommit.toLowerCase()}`;
      localStorage.setItem(storeKey, recoveryJson);

      // Sign EIP-3009 ReceiveWithAuthorization (gasless for sender!). Only the vault
      // can redeem it, and only together with the exact params above.
      const sig = await signTypedDataAsync({
        domain: TUSD8_EIP712_DOMAIN,
        types: RECEIVE_WITH_AUTHORIZATION_TYPES,
        primaryType: "ReceiveWithAuthorization",
        message: {
          from: address,
          to: addrs.errandVault,
          value: amount,
          validAfter: 0n,
          validBefore,
          nonce: authNonce,
        },
      });

      const r = `0x${sig.slice(2, 66)}` as Hex;
      const s = `0x${sig.slice(66, 130)}` as Hex;
      const vRaw = parseInt(sig.slice(130, 132), 16);
      const v = vRaw < 27 ? vRaw + 27 : vRaw;

      const res = await fetch("/api/relay", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          action: "createWithAuthorization",
          params: {
            sender: address,
            guardian: guardianAddress as Address,
            purposeKey,
            payeeCategory: selectedPurpose.category,
            payees: [selectedPayeeAddress],
            amount: amount.toString(),
            perClaimCap: perClaimCap.toString(),
            guardianThreshold: guardianThreshold.toString(),
            expiry,
            sealCommit: kp.sealCommit,
            copOverrideReason: overrideReason.trim() || undefined,
            copOverrideHash,
          },
          auth: {
            from: address,
            to: addrs.errandVault,
            value: amount.toString(),
            validAfter: 0,
            validBefore: Number(validBefore),
            nonce: authNonce,
            v,
            r,
            s,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Relayer rejected transaction");

      setSealResult({
        txHash: data.txHash,
        explorerUrl: data.explorerUrl,
        sealCommit: kp.sealCommit,
        recoveryJson,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to sign & seal Errand");
    } finally {
      setSealing(false);
    }
  }

  const amountValue = parseTusd8(amountInput || "0");
  const capValue = parseTusd8(perClaimCapInput || "0");
  const thresholdValue = parseTusd8(guardianThresholdInput || "0");
  const copNeedsReason = Boolean(copResult && copResult.verdict !== "Match");
  const step1Ready = Boolean(selectedPayeeAddress) && (!copNeedsReason || overrideReason.trim().length > 0);
  const guardianValid = isAddress(guardianAddress) && !/^0x0{40}$/i.test(guardianAddress);
  const step2Ready =
    amountValue > 0n && capValue > 0n && capValue <= amountValue && thresholdValue <= amountValue && guardianValid;
  const expiryDate = new Date(Date.now() + expiryDays * 86400_000).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const verifiedName = copResult?.matchedPayee?.legalName ?? payeeNameInput;

  function goTo(next: 1 | 2 | 3) {
    setErrorMsg(null);
    setStep(next);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const STEP_LABELS = ["Who it's for", "Amount & rules", "Review & seal"] as const;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">New Errand</p>
          <h1 className="font-serif-display mt-1 text-4xl sm:text-5xl">
            Send money <span className="font-voice">with a purpose</span>
          </h1>
        </div>
        {!deployed && <span className="pill pill-amber">Contracts not configured</span>}
      </div>

      {/* Stepper */}
      <ol className="mt-7 grid grid-cols-3 gap-2" aria-label="Progress">
        {STEP_LABELS.map((label, i) => {
          const n = (i + 1) as 1 | 2 | 3;
          const done = sealResult ? true : step > n;
          const current = !sealResult && step === n;
          const reachable = !sealResult && (n < step || (n === 2 && step1Ready) || (n === 3 && step1Ready && step2Ready));
          return (
            <li key={label}>
              <button
                type="button"
                disabled={!reachable && !current}
                onClick={() => goTo(n)}
                aria-current={current ? "step" : undefined}
                className="w-full text-left disabled:cursor-default"
              >
                <span
                  className="block h-1.5 rounded-full"
                  style={{ backgroundColor: done || current ? "var(--forest-2)" : "var(--rule)" }}
                />
                <span className="mt-2 flex items-center gap-2 text-xs font-semibold sm:text-sm" style={{ color: current || done ? "var(--ink)" : "var(--muted)" }}>
                  <span
                    className="grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px]"
                    style={{
                      backgroundColor: done ? "var(--moss)" : current ? "var(--forest)" : "var(--paper-sunk)",
                      color: done || current ? "#fff" : "var(--muted)",
                    }}
                  >
                    {done ? <Check className="h-3 w-3" /> : n}
                  </span>
                  <span className="truncate">{label}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {errorMsg && (
        <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-2xl border p-4 text-sm" style={{ borderColor: "var(--clay)", backgroundColor: "var(--clay-soft)" }}>
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clay)]" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {sealResult ? (
            <section className="card animate-rise overflow-hidden">
              <div className="card-forest rounded-none p-7 sm:p-8" style={{ borderRadius: 0 }}>
                <div className="flex flex-wrap items-center justify-between gap-5">
                  <div>
                    <span className="pill" style={{ backgroundColor: "var(--lime)", color: "var(--lime-ink)" }}>
                      <Check className="h-3.5 w-3.5" /> Sealed on Aevum
                    </span>
                    <p className="font-serif-display mt-4 text-4xl text-white">
                      {formatTusd8(amountValue)}
                    </p>
                    <p className="mt-1" style={{ color: "rgba(233,243,236,0.8)" }}>
                      {selectedPurpose.label} · only {verifiedName} can claim it
                    </p>
                  </div>
                  <QuantumSeal sealCommit={sealResult.sealCommit} spent={false} size={84} animate />
                </div>
              </div>
              <div className="p-6 sm:p-7">
                <ol className="space-y-3 text-sm">
                  <li className="flex items-center gap-3">
                    <span className="grid h-6 w-6 place-items-center rounded-full" style={{ backgroundColor: "var(--moss)", color: "#fff" }}>
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    Errand sealed and funded with one gasless signature
                  </li>
                  <li className="flex items-center gap-3 text-[var(--muted)]">
                    <span className="grid h-6 w-6 place-items-center rounded-full text-xs font-bold" style={{ backgroundColor: "var(--paper-sunk)" }}>2</span>
                    Waiting for {verifiedName} to claim against the invoice
                  </li>
                  <li className="flex items-center gap-3 text-[var(--muted)]">
                    <span className="grid h-6 w-6 place-items-center rounded-full text-xs font-bold" style={{ backgroundColor: "var(--paper-sunk)" }}>3</span>
                    Your guardian approves anything above {formatTusd8(thresholdValue)}
                  </li>
                </ol>
                <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <a href={sealResult.explorerUrl} target="_blank" rel="noreferrer" className="btn btn-ghost">
                    <ExternalLink className="h-4 w-4" />
                    View transaction
                  </a>
                  <button type="button" onClick={() => downloadRecovery(sealResult.recoveryJson, sealResult.sealCommit)} className="btn btn-ghost">
                    <Download className="h-4 w-4" />
                    Save recovery file
                  </button>
                  <a
                    href={buildWhatsAppShareUrl(
                      `I've set aside ${formatTusd8(amountValue)} for ${selectedPurpose.label.toLowerCase()} on Idira. Approve or track it here: ${window.location.origin}/beneficiary`
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-lime"
                  >
                    <MessageCircle className="h-4 w-4" />
                    Tell the family on WhatsApp
                  </a>
                  <Link href="/errands" className="btn btn-primary">
                    Track my Errands
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </div>
                <p className="font-mono-hash mt-5 break-all text-[11px] text-[var(--muted)]">
                  tx {sealResult.txHash}
                </p>
              </div>
            </section>
          ) : step === 1 ? (
            <section className="card animate-rise p-6 sm:p-7">
              <h2 className="text-xl font-semibold">What is the money for?</h2>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Purpose">
                {PURPOSE_OPTIONS.map((opt) => {
                  const active = opt.key === purposeKey;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        invalidatePayeeVerification();
                        setPurposeKey(opt.key);
                      }}
                      className="rounded-2xl border px-3 py-3 text-left transition-editorial"
                      style={{
                        backgroundColor: active ? "var(--forest)" : "var(--paper-elevated)",
                        color: active ? "#fff" : "var(--ink)",
                        borderColor: active ? "var(--forest)" : "var(--rule)",
                      }}
                    >
                      <span className="block text-xl" aria-hidden="true">{PURPOSE_EMOJI[opt.key]}</span>
                      <span className="mt-1 block text-sm font-semibold">{opt.label}</span>
                      <span className="block text-xs" style={{ color: active ? "rgba(255,255,255,0.7)" : "var(--muted)" }}>
                        Paid to a {CATEGORY_LABELS[opt.category].toLowerCase()}
                      </span>
                    </button>
                  );
                })}
              </div>

              <details className="group mt-6 rounded-2xl border" style={{ backgroundColor: "var(--paper)" }}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3.5">
                  <span className="flex items-center gap-2.5 text-sm font-semibold">
                    <Sparkles className="h-4 w-4" style={{ color: "var(--moss)" }} />
                    Have the bill? Let AI fill this in
                  </span>
                  <ChevronDown className="h-4 w-4 text-[var(--muted)] transition-editorial group-open:rotate-180" />
                </summary>
                <div className="border-t px-4 pb-4 pt-3">
                  <textarea
                    value={billText}
                    onChange={(e) => setBillText(e.target.value)}
                    rows={4}
                    className="input font-mono-hash text-xs"
                    placeholder="Paste the invoice or fee schedule…"
                    aria-label="Invoice text"
                  />
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button type="button" disabled={extracting} onClick={() => void handleExtractBill()} className="btn btn-primary btn-sm">
                      {extracting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                      Read the bill
                    </button>
                    <label className="btn btn-ghost btn-sm">
                      <FileUp className="h-3.5 w-3.5" />
                      Upload photo or PDF
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleExtractBill(file);
                        }}
                      />
                    </label>
                    {extractionMethod && (
                      <span className="text-xs text-[var(--muted)]">Read with {extractionMethod}. Check every field.</span>
                    )}
                  </div>
                  {injectionWarning && (
                    <div className="mt-3 flex items-start gap-2 rounded-xl border p-3 text-xs" style={{ borderColor: "var(--clay)", backgroundColor: "var(--clay-soft)" }}>
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clay)]" />
                      <span>
                        <strong>Suspicious instruction found in this document.</strong> {injectionWarning}
                      </span>
                    </div>
                  )}
                </div>
              </details>

              <div className="mt-6">
                <label className="field-label" htmlFor="payee-name">
                  Who should receive it?
                </label>
                <div className="mt-0 flex flex-col gap-2 sm:flex-row">
                  <input
                    id="payee-name"
                    type="text"
                    value={payeeNameInput}
                    onChange={(e) => {
                      invalidatePayeeVerification();
                      setPayeeNameInput(e.target.value);
                    }}
                    className="input"
                    placeholder="Name exactly as it appears on the bill"
                  />
                  <button type="button" disabled={copLoading || !payeeNameInput.trim()} onClick={() => void handleRunCop(false)} className="btn btn-primary sm:mt-[0.4rem]">
                    {copLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <BadgeCheck className="h-4 w-4" />}
                    Verify payee
                  </button>
                </div>
                <p className="field-hint">
                  We check the name against Idira&apos;s on-chain registry of verified{" "}
                  {CATEGORY_LABELS[selectedPurpose.category].toLowerCase()}s. Try a typo like
                  &ldquo;Greenfeild&rdquo; or a fake like &ldquo;Fake Bursar Account&rdquo;.
                  {confidences && ` AI confidence: ${Math.round(confidences.payee * 100)}%.`}
                </p>
              </div>

              {copResult && (
                <div
                  className="animate-rise mt-4 rounded-2xl border p-4"
                  style={{
                    borderColor: copResult.verdict === "Match" ? "var(--moss)" : copResult.verdict === "Close" ? "var(--amber)" : "var(--clay)",
                    backgroundColor: copResult.verdict === "Match" ? "var(--moss-soft)" : copResult.verdict === "Close" ? "var(--amber-soft)" : "var(--clay-soft)",
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="flex items-center gap-2 text-sm font-semibold">
                      {copResult.verdict === "Match" ? (
                        <CheckCircle2 className="h-4 w-4 text-[var(--moss)]" />
                      ) : (
                        <AlertTriangle className="h-4 w-4" style={{ color: copResult.verdict === "Close" ? "var(--amber)" : "var(--clay)" }} />
                      )}
                      {copResult.verdict === "Match"
                        ? "Verified payee"
                        : copResult.verdict === "Close"
                          ? "Did you mean this payee?"
                          : "We couldn't find this payee"}
                    </p>
                    <span className="text-xs font-semibold text-[var(--muted)]">
                      {Math.round(copResult.score * 100)}% name match{copPaidViaX402 ? " · paid check (x402)" : ""}
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm">{copResult.reason}</p>

                  {copResult.matchedPayee && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl p-3" style={{ backgroundColor: "rgba(255,255,255,0.7)" }}>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold">{copResult.matchedPayee.legalName}</p>
                        <p className="font-mono-hash truncate text-[11px] text-[var(--muted)]">{copResult.matchedPayee.address}</p>
                      </div>
                      {selectedPayeeAddress.toLowerCase() === copResult.matchedPayee.address.toLowerCase() && payeeNameInput === copResult.matchedPayee.legalName ? (
                        <span className="pill pill-moss">
                          <Check className="h-3.5 w-3.5" /> Selected
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedPayeeAddress(copResult.matchedPayee!.address);
                            setPayeeNameInput(copResult.matchedPayee!.legalName);
                            if (copResult.verdict === "Close" && !overrideReason) {
                              setOverrideReason(`Confirmed typo on bill: ${copResult.inputName} -> ${copResult.matchedPayee!.legalName}`);
                            }
                          }}
                          className="btn btn-primary btn-sm"
                        >
                          Use this payee
                        </button>
                      )}
                    </div>
                  )}

                  {copNeedsReason && copResult.matchedPayee && (
                    <div className="mt-3">
                      <label className="field-label" htmlFor="override-reason">
                        Why is this the right payee?
                      </label>
                      <input
                        id="override-reason"
                        type="text"
                        value={overrideReason}
                        onChange={(e) => setOverrideReason(e.target.value)}
                        placeholder="e.g. The bill has a typo in the school's name"
                        className="input"
                      />
                      <p className="field-hint">Your reason is fingerprinted into the Errand on-chain as an audit trail.</p>
                    </div>
                  )}
                </div>
              )}

              {x402ChallengeInfo && (
                <div className="font-mono-hash mt-4 rounded-xl border p-3 text-[11px]" style={{ backgroundColor: "var(--paper)" }}>
                  {x402ChallengeInfo}
                </div>
              )}

              <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t pt-5">
                <button type="button" disabled={copLoading} onClick={() => void handleRunCop(true)} className="text-xs font-semibold text-[var(--muted)] underline-offset-2 hover:underline">
                  Developers: test the paid x402 check
                </button>
                <button type="button" disabled={!step1Ready} onClick={() => goTo(2)} className="btn btn-primary">
                  Continue
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </section>
          ) : step === 2 ? (
            <section className="card animate-rise p-6 sm:p-7">
              <h2 className="text-xl font-semibold">How much, and what are the rules?</h2>

              <label className="mt-5 block rounded-2xl border px-4 py-3" htmlFor="amount">
                <span className="text-xs font-semibold text-[var(--muted)]">Amount to set aside</span>
                <span className="mt-1 flex items-center justify-between gap-3">
                  <input
                    id="amount"
                    inputMode="decimal"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value.replace(/[^0-9.]/g, ""))}
                    className="tabular-nums-hero w-full min-w-0 bg-transparent text-4xl font-semibold outline-none"
                  />
                  <span className="pill pill-neutral text-sm">tUSD8</span>
                </span>
              </label>

              <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label className="field-label" htmlFor="cap">Most the payee can claim at once</label>
                  <input id="cap" inputMode="decimal" value={perClaimCapInput} onChange={(e) => setPerClaimCapInput(e.target.value.replace(/[^0-9.]/g, ""))} className="input tabular-nums-hero" />
                  <p className="field-hint">Stops one claim from emptying the Errand.</p>
                </div>
                <div>
                  <label className="field-label" htmlFor="threshold">Guardian must approve claims above</label>
                  <input id="threshold" inputMode="decimal" value={guardianThresholdInput} onChange={(e) => setGuardianThresholdInput(e.target.value.replace(/[^0-9.]/g, ""))} className="input tabular-nums-hero" />
                  <p className="field-hint">Smaller claims are paid straight away.</p>
                </div>
                <div className="sm:col-span-2">
                  <label className="field-label" htmlFor="guardian">Guardian</label>
                  <input
                    id="guardian"
                    type="text"
                    value={guardianAddress}
                    onChange={(e) => setGuardianAddress(e.target.value.trim())}
                    placeholder="0x… wallet or passkey account"
                    className="input font-mono-hash text-sm"
                    aria-invalid={guardianAddress ? !guardianValid : undefined}
                  />
                  <p className="field-hint">
                    The trusted person who approves big claims. Create a Face ID guardian on the{" "}
                    <Link href="/beneficiary" className="font-semibold underline">Approvals page</Link>, or use your own wallet for a demo.
                    {address && guardianAddress.toLowerCase() !== address.toLowerCase() && (
                      <>
                        {" "}
                        <button type="button" onClick={() => setGuardianAddress(address)} className="font-semibold underline">
                          Use my wallet
                        </button>
                      </>
                    )}
                  </p>
                </div>
                <div>
                  <label className="field-label" htmlFor="invoice-ref">Invoice reference</label>
                  <input id="invoice-ref" type="text" value={invoiceRef} onChange={(e) => setInvoiceRef(e.target.value)} className="input font-mono-hash text-sm" />
                </div>
                <div>
                  <span className="field-label">Unspent money returns after</span>
                  <div className="mt-[0.4rem] flex gap-2">
                    {[7, 30, 90].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setExpiryDays(d)}
                        className="flex-1 rounded-xl border py-2.5 text-sm font-semibold transition-editorial"
                        style={{
                          backgroundColor: expiryDays === d ? "var(--forest)" : "var(--paper-elevated)",
                          color: expiryDays === d ? "#fff" : "var(--ink)",
                        }}
                        aria-pressed={expiryDays === d}
                      >
                        {d} days
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {!step2Ready && (
                <p className="mt-5 text-xs" style={{ color: "var(--clay)" }}>
                  {amountValue <= 0n
                    ? "Enter an amount above zero."
                    : capValue <= 0n || capValue > amountValue
                      ? "The per-claim limit must be above zero and no more than the amount."
                      : thresholdValue > amountValue
                        ? "The approval threshold can't be more than the amount."
                        : "Add a valid guardian address."}
                </p>
              )}

              <div className="mt-7 flex items-center justify-between gap-3 border-t pt-5">
                <button type="button" onClick={() => goTo(1)} className="btn btn-ghost">
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                <button type="button" disabled={!step2Ready} onClick={() => goTo(3)} className="btn btn-primary">
                  Review
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </section>
          ) : (
            <section className="card animate-rise p-6 sm:p-7">
              <h2 className="text-xl font-semibold">Review and seal</h2>
              <p className="mt-1 text-sm text-[var(--muted)]">
                You sign once. Idira&apos;s relayer pays the gas and the contract locks in these rules.
              </p>

              <dl className="mt-5 divide-y rounded-2xl border">
                {[
                  ["Purpose", `${PURPOSE_EMOJI[purposeKey]} ${selectedPurpose.label}`],
                  ["Only payable to", verifiedName],
                  ["Amount", formatTusd8(amountValue)],
                  ["Most per claim", formatTusd8(capValue)],
                  ["Guardian approves above", formatTusd8(thresholdValue)],
                  ["Guardian", shortenHash(guardianAddress, 6, 4)],
                  ["Unspent returns on", expiryDate],
                  ["Invoice", invoiceRef || "—"],
                ].map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
                    <dt className="text-[var(--muted)]">{k}</dt>
                    <dd className="text-right font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>

              <div className="mt-6">
                <label className="field-label" htmlFor="passphrase">
                  Recovery passphrase
                </label>
                <input
                  id="passphrase"
                  type="password"
                  value={wotsPassphrase}
                  onChange={(e) => setWotsPassphrase(e.target.value)}
                  minLength={12}
                  autoComplete="new-password"
                  placeholder="At least 12 characters"
                  className="input"
                />
                <p className="field-hint">
                  Locks your one-time post-quantum recovery key, which lets you take the money back early.
                  Idira never sees it and can&apos;t reset it.
                </p>
              </div>

              <div className="mt-7 flex flex-col-reverse items-stretch justify-between gap-3 border-t pt-5 sm:flex-row sm:items-center">
                <button type="button" onClick={() => goTo(2)} className="btn btn-ghost">
                  <ArrowLeft className="h-4 w-4" />
                  Back
                </button>
                {isConnected ? (
                  <button type="button" disabled={sealing} onClick={() => void handleSignAndSeal()} className="btn btn-lime" style={{ padding: "0.95rem 1.5rem" }}>
                    {sealing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                    {sealing ? "Sealing on Aevum…" : `Sign & seal ${formatTusd8(amountValue)}`}
                  </button>
                ) : (
                  <span className="text-sm font-semibold text-[var(--muted)]">Connect your wallet (top right) to sign.</span>
                )}
              </div>
            </section>
          )}
        </div>

        {/* Live summary */}
        <aside className="lg:col-span-5">
          <div className="space-y-4 lg:sticky lg:top-24">
            <div className="card p-6">
              <p className="eyebrow">Your Errand</p>
              <p className="tabular-nums-hero mt-2 text-[40px] font-semibold leading-none">
                {amountInput || "0"} <span className="text-lg text-[var(--muted)]">tUSD8</span>
              </p>
              <p className="mt-2 text-sm text-[var(--muted)]">
                {PURPOSE_EMOJI[purposeKey]} {selectedPurpose.label}
              </p>

              <div className="mt-5 space-y-3 border-t pt-5 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <span className="text-[var(--muted)]">Where it goes</span>
                  <span className="text-right font-semibold">
                    {selectedPayeeAddress ? (
                      <span className="inline-flex items-center gap-1.5">
                        <BadgeCheck className="h-4 w-4" style={{ color: "var(--moss)" }} />
                        {verifiedName}
                      </span>
                    ) : (
                      <span className="text-[var(--muted)]">Not verified yet</span>
                    )}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="text-[var(--muted)]">Who decides</span>
                  <span className="text-right font-semibold">Guardian above {formatTusd8(thresholdValue)}</span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="text-[var(--muted)]">How to undo</span>
                  <span className="text-right font-semibold">Returns {expiryDate}</span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="text-[var(--muted)]">Gas you pay</span>
                  <span className="text-right font-semibold" style={{ color: "var(--moss)" }}>None</span>
                </div>
              </div>
            </div>

            <details className="card group p-5">
              <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold">
                Under the hood
                <ChevronDown className="h-4 w-4 text-[var(--muted)] transition-editorial group-open:rotate-180" />
              </summary>
              <ul className="mt-4 space-y-2.5 text-xs leading-relaxed text-[var(--muted)]">
                <li><strong className="text-[var(--ink)]">Funding:</strong> one EIP-3009 <span className="font-mono-hash">receiveWithAuthorization</span> signature, bound to these exact settings, so a relayer can&apos;t change them.</li>
                <li><strong className="text-[var(--ink)]">Payee check:</strong> Confirmation of Payee against the on-chain <span className="font-mono-hash">PayeeRegistry</span>.</li>
                <li><strong className="text-[var(--ink)]">Guardian:</strong> any wallet, or an ERC-4337 passkey account (WebAuthn P-256).</li>
                <li><strong className="text-[var(--ink)]">Early reclaim:</strong> a one-time WOTS+ post-quantum key, encrypted in your browser.</li>
                <li>
                  <strong className="text-[var(--ink)]">Vault:</strong>{" "}
                  <a href={explorerAddressUrl(addrs.errandVault)} target="_blank" rel="noreferrer" className="font-mono-hash underline">
                    {shortenHash(addrs.errandVault, 6, 4)}
                  </a>
                </li>
              </ul>
            </details>
          </div>
        </aside>
      </div>
    </div>
  );
}
