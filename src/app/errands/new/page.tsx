"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useAccount, useSignTypedData } from "wagmi";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileUp,
  Loader2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { QuantumSeal, SealStatusPill } from "@/components/QuantumSeal";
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

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="border-b pb-6">
        <p className="font-mono-hash text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
          NEW ERRAND · 5 STEPS
        </p>
        <h1 className="font-display mt-2 text-3xl font-semibold">Seal an Errand</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Start from the bill, verify the recipient, set release rules, and seal with EIP-3009 +
          WOTS+.
        </p>
      </div>

      {errorMsg && (
        <div
          className="mt-6 flex items-start gap-2.5 rounded-xl border p-4 text-sm"
          style={{ borderColor: "var(--clay)", backgroundColor: "var(--clay-soft)" }}
        >
          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clay)]" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Step 1 & 2: Bill & Invoice Intelligence */}
      <section className="mt-8 rounded-2xl border p-6" style={{ backgroundColor: "var(--paper-elevated)" }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono-hash text-xs uppercase tracking-wider text-[var(--clay)]">
              STEP 1–2 · BILL &amp; INVOICE INTELLIGENCE
            </p>
            <h2 className="mt-1 text-lg font-semibold">Start from the bill (nothing auto-funds)</h2>
          </div>
          <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium hover:opacity-80" style={{ backgroundColor: "var(--paper)" }}>
            <FileUp className="h-3.5 w-3.5" />
            Upload bill photo / PDF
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
        </div>

        <textarea
          value={billText}
          onChange={(e) => setBillText(e.target.value)}
          rows={4}
          className="mt-4 w-full rounded-lg border p-3 font-mono-hash text-xs"
          style={{ backgroundColor: "var(--paper)" }}
          placeholder="Paste invoice text or fee schedule..."
        />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            disabled={extracting}
            onClick={() => void handleExtractBill()}
            className="cursor-pointer inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-medium"
            style={{ backgroundColor: "var(--ink)", color: "var(--paper)" }}
          >
            {extracting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Extract structured fields
          </button>
          {extractionMethod && (
            <span className="font-mono-hash text-xs text-[var(--muted)]">
              Extracted via {extractionMethod} · every field editable
            </span>
          )}
        </div>

        {injectionWarning && (
          <div
            className="mt-4 flex items-start gap-2 rounded-lg border p-3 text-xs"
            style={{ borderColor: "var(--clay)", backgroundColor: "var(--clay-soft)" }}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--clay)]" />
            <span>{injectionWarning}</span>
          </div>
        )}

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="flex justify-between text-xs font-medium">
              <span>Purpose</span>
              <span className="font-mono-hash text-[var(--muted)]">category {selectedPurpose.category}</span>
            </label>
            <select
              value={purposeKey}
              onChange={(e) => {
                invalidatePayeeVerification();
                setPurposeKey(e.target.value as PurposeKey);
              }}
              className="mt-1.5 w-full rounded-md border px-3 py-2 text-sm"
              style={{ backgroundColor: "var(--paper)" }}
            >
              {PURPOSE_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label} ({CATEGORY_LABELS[opt.category]})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="flex justify-between text-xs font-medium">
              <span>Payee name on bill</span>
              {confidences && (
                <span className="font-mono-hash text-[var(--muted)]">
                  conf {Math.round(confidences.payee * 100)}%
                </span>
              )}
            </label>
            <input
              type="text"
              value={payeeNameInput}
              onChange={(e) => {
                invalidatePayeeVerification();
                setPayeeNameInput(e.target.value);
              }}
              className="mt-1.5 w-full rounded-md border px-3 py-2 text-sm"
              style={{ backgroundColor: "var(--paper)" }}
            />
          </div>
          <div>
            <label className="flex justify-between text-xs font-medium">
              <span>Invoice reference</span>
              {confidences && (
                <span className="font-mono-hash text-[var(--muted)]">
                  conf {Math.round(confidences.ref * 100)}%
                </span>
              )}
            </label>
            <input
              type="text"
              value={invoiceRef}
              onChange={(e) => setInvoiceRef(e.target.value)}
              className="mt-1.5 w-full rounded-md border px-3 py-2 font-mono-hash text-sm"
              style={{ backgroundColor: "var(--paper)" }}
            />
          </div>
          <div>
            <label className="flex justify-between text-xs font-medium">
              <span>Total Errand amount (tUSD8)</span>
              {confidences && (
                <span className="font-mono-hash text-[var(--muted)]">
                  conf {Math.round(confidences.amount * 100)}%
                </span>
              )}
            </label>
            <input
              type="text"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              className="mt-1.5 w-full rounded-md border px-3 py-2 font-mono-hash text-sm"
              style={{ backgroundColor: "var(--paper)" }}
            />
          </div>
        </div>
      </section>

      {/* Step 3: Confirmation of Payee */}
      <section className="mt-6 rounded-2xl border p-6" style={{ backgroundColor: "var(--paper-elevated)" }}>
        <p className="font-mono-hash text-xs uppercase tracking-wider text-[var(--clay)]">
          STEP 3 · CONFIRMATION OF PAYEE (COP-1 / X402-1)
        </p>
        <h2 className="mt-1 text-lg font-semibold">Verify the real institutional payee</h2>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Try <span className="font-mono-hash">&quot;Greenfeild College Ltd&quot;</span> to see a
          Close match, or <span className="font-mono-hash">&quot;Fake Bursar Account&quot;</span>{" "}
          for a refusal.
        </p>

        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={copLoading}
            onClick={() => void handleRunCop(false)}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-medium"
            style={{ backgroundColor: "var(--ink)", color: "var(--paper)" }}
          >
            {copLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Run Confirmation of Payee
          </button>
          <button
            type="button"
            disabled={copLoading}
            onClick={() => void handleRunCop(true)}
            className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border px-4 py-2 text-xs font-medium"
            style={{ backgroundColor: "var(--paper)" }}
          >
            Test x402 402 Challenge
          </button>
        </div>

        {x402ChallengeInfo && (
          <div className="mt-4 rounded-lg border p-3 font-mono-hash text-xs" style={{ backgroundColor: "var(--paper)" }}>
            {x402ChallengeInfo}
          </div>
        )}

        {copResult && (
          <div
            className="mt-4 rounded-xl border p-4"
            style={{
              borderColor:
                copResult.verdict === "Match" ? "var(--moss)" : "var(--clay)",
              backgroundColor:
                copResult.verdict === "Match" ? "var(--moss-soft)" : "var(--clay-soft)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold text-sm">
                {copResult.verdict === "Match" ? (
                  <CheckCircle2 className="h-4 w-4 text-[var(--moss)]" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-[var(--clay)]" />
                )}
                <span>
                  {copResult.verdict === "Match"
                    ? "Exact Match — verified payee"
                    : copResult.verdict === "Close"
                      ? "Close match — check before you send"
                      : "No match — unrecognized payee"}
                </span>
              </div>
              <span className="font-mono-hash text-xs">
                Similarity: {Math.round(copResult.score * 100)}%
                {copPaidViaX402 ? " · x402 settled" : ""}
              </span>
            </div>
            <p className="mt-1.5 text-sm">{copResult.reason}</p>

            {copResult.matchedPayee && (
              <div className="mt-3 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPayeeAddress(copResult.matchedPayee!.address);
                    setPayeeNameInput(copResult.matchedPayee!.legalName);
                    if (copResult.verdict === "Close" && !overrideReason) {
                      setOverrideReason(
                        `Confirmed typo on bill: ${copResult.inputName} -> ${copResult.matchedPayee!.legalName}`
                      );
                    }
                  }}
                  className="cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium"
                  style={{ backgroundColor: "var(--moss)", color: "#F7F5EF" }}
                >
                  Use verified payee ({copResult.matchedPayee.legalName})
                </button>
                <span className="font-mono-hash text-xs text-[var(--muted)]">
                  {copResult.matchedPayee.address}
                </span>
              </div>
            )}

            {copResult.verdict !== "Match" && (
              <div className="mt-4">
                <label className="block text-xs font-medium">
                  Mandatory override reason (hashed on-chain as <span className="font-mono-hash">copOverride</span>)
                </label>
                <input
                  type="text"
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Why are you overriding this CoP warning?"
                  className="mt-1.5 w-full rounded-md border px-3 py-2 text-sm"
                  style={{ backgroundColor: "var(--paper)" }}
                />
              </div>
            )}
          </div>
        )}
      </section>

      {/* Step 4: Rules & Guardian */}
      <section className="mt-6 rounded-2xl border p-6" style={{ backgroundColor: "var(--paper-elevated)" }}>
        <p className="font-mono-hash text-xs uppercase tracking-wider text-[var(--clay)]">
          STEP 4 · RELEASE RULES &amp; GUARDIAN
        </p>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium">Per-claim cap (tUSD8)</label>
            <input
              type="text"
              value={perClaimCapInput}
              onChange={(e) => setPerClaimCapInput(e.target.value)}
              className="mt-1.5 w-full rounded-md border px-3 py-2 font-mono-hash text-sm"
              style={{ backgroundColor: "var(--paper)" }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium">
              Guardian approval threshold (tUSD8)
            </label>
            <input
              type="text"
              value={guardianThresholdInput}
              onChange={(e) => setGuardianThresholdInput(e.target.value)}
              className="mt-1.5 w-full rounded-md border px-3 py-2 font-mono-hash text-sm"
              style={{ backgroundColor: "var(--paper)" }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium">
              Guardian address (EOA or ERC-4337 passkey account)
            </label>
            <input
              type="text"
              value={guardianAddress}
              onChange={(e) => setGuardianAddress(e.target.value)}
              className="mt-1.5 w-full rounded-md border px-3 py-2 font-mono-hash text-xs"
              style={{ backgroundColor: "var(--paper)" }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium">Expiry (days until auto-sweep)</label>
            <input
              type="number"
              min={1}
              max={365}
              value={expiryDays}
              onChange={(e) => setExpiryDays(Number(e.target.value || 30))}
              className="mt-1.5 w-full rounded-md border px-3 py-2 font-mono-hash text-sm"
              style={{ backgroundColor: "var(--paper)" }}
            />
          </div>
        </div>

        {/* Trust UX 3 questions */}
        <div className="mt-5 grid grid-cols-1 gap-3 border-t pt-4 text-xs sm:grid-cols-3">
          <div>
            <p className="uppercase tracking-wider text-[var(--muted)]">Where is it going?</p>
            <p className="mt-0.5 font-medium" style={{ color: "var(--moss)" }}>
              {selectedPayeeAddress ? shortenHash(selectedPayeeAddress, 6, 4) : "Select verified payee above"}
            </p>
          </div>
          <div>
            <p className="uppercase tracking-wider text-[var(--muted)]">Who decides?</p>
            <p className="mt-0.5 font-medium">
              Auto &le; {formatTusd8(parseTusd8(guardianThresholdInput))} · Guardian above
            </p>
          </div>
          <div>
            <p className="uppercase tracking-wider text-[var(--muted)]">How do I undo it?</p>
            <p className="mt-0.5 font-medium">
              Sweep after {expiryDays}d or WOTS+ early reclaim
            </p>
          </div>
        </div>
      </section>

      {/* Step 5: Sign & Seal */}
      <section className="mt-6 rounded-2xl border p-6" style={{ backgroundColor: "var(--paper-elevated)" }}>
        <p className="font-mono-hash text-xs uppercase tracking-wider text-[var(--clay)]">
          STEP 5 · GASLESS EIP-3009 + ONE-TIME WOTS+ SEAL
        </p>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium">
              Recovery passphrase (encrypts WOTS+ seed in browser)
            </label>
            <input
              type="password"
              value={wotsPassphrase}
              onChange={(e) => setWotsPassphrase(e.target.value)}
              minLength={12}
              autoComplete="new-password"
              placeholder="At least 12 characters; keep it private"
              className="mt-1.5 w-full rounded-md border px-3 py-2 text-sm"
              style={{ backgroundColor: "var(--paper)" }}
            />
            <p className="mt-1 text-xs text-[var(--muted)]">
              You will need this phrase to unlock the recovery file. Idira cannot recover it for you.
            </p>
          </div>
          <div className="flex items-end">
            <button
              type="button"
              disabled={sealing}
              onClick={() => void handleSignAndSeal()}
              className="cursor-pointer w-full inline-flex items-center justify-center gap-2 rounded-md px-5 py-2.5 text-sm font-medium transition-editorial hover:opacity-90 disabled:opacity-50"
              style={{ backgroundColor: "var(--clay)", color: "#F7F5EF" }}
            >
              {sealing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ShieldCheck className="h-4 w-4" />
              )}
              Sign &amp; seal {formatTusd8(parseTusd8(amountInput))}
            </button>
          </div>
        </div>

        {sealResult && (
          <div className="mt-6 rounded-xl border p-5" style={{ backgroundColor: "var(--paper)" }}>
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="font-mono-hash text-xs uppercase tracking-wider text-[var(--moss)]">
                  ERRAND SEALED ON AEVUM TESTNET
                </p>
                <p className="font-voice mt-1 text-xl">{selectedPurpose.label} sealed</p>
                <div className="mt-2">
                  <SealStatusPill spent={false} />
                </div>
              </div>
              <QuantumSeal sealCommit={sealResult.sealCommit} spent={false} size={74} animate />
            </div>

            <div className="mt-4 flex flex-wrap gap-3 text-xs">
              <a
                href={sealResult.explorerUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-md border px-3 py-1.5 font-mono-hash hover:underline"
              >
                Tx: {shortenHash(sealResult.txHash, 8, 6)} ↗
              </a>
              <button
                type="button"
                onClick={() =>
                  downloadRecovery(sealResult.recoveryJson, sealResult.sealCommit)
                }
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-medium"
              >
                <Download className="h-3.5 w-3.5" />
                Download WOTS+ recovery file
              </button>
              <a
                href={buildWhatsAppShareUrl(
                  `I sealed ${formatTusd8(parseTusd8(amountInput))} for ${selectedPurpose.label} on Idira. Track or approve here: ${window.location.origin}/beneficiary`
                )}
                target="_blank"
                rel="noreferrer"
                className="rounded-md px-3 py-1.5 font-medium"
                style={{ backgroundColor: "var(--moss)", color: "#F7F5EF" }}
              >
                Share via WhatsApp (wa.me)
              </a>
              <Link href="/errands" className="rounded-md border px-3 py-1.5 font-medium">
                View all Errands
              </Link>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
