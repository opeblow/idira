"use client";

import { useCallback, useEffect, useState } from "react";
import { useAccount, usePublicClient, useWriteContract } from "wagmi";
import { encodeFunctionData, encodePacked, keccak256, stringToBytes, type Address, type Hex } from "viem";
import { CheckCircle2, Fingerprint, Loader2, ShieldAlert, XCircle } from "lucide-react";
import {
  ERRAND_VAULT_ABI,
  PASSKEY_ACCOUNT_ABI,
  PASSKEY_FACTORY_ABI,
} from "@/lib/abis";
import { AEVUM_CHAIN_ID, areContractsDeployed, getContractAddresses } from "@/lib/chain";
import { formatTusd8, shortenHash } from "@/lib/format";
import type { IndexedClaim, IndexedErrand } from "@/lib/indexer";
import {
  createGuardianPasskey,
  signChallengeWithPasskey,
  type PasskeyCredentialRecord,
} from "@/lib/webauthn";

export default function BeneficiaryPage() {
  const { address } = useAccount();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const addrs = getContractAddresses();
  const deployed = areContractsDeployed();

  const [errands, setErrands] = useState<IndexedErrand[]>([]);
  const [claims, setClaims] = useState<IndexedClaim[]>([]);
  const [passkey, setPasskey] = useState<PasskeyCredentialRecord | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const res = await fetch("/api/errands");
    const data = await res.json();
    if (res.ok) {
      setErrands(data.errands ?? []);
      setClaims(data.claims ?? []);
    }
  }, []);

  useEffect(() => {
    void loadData();
    try {
      const saved = localStorage.getItem("idira-guardian-passkey");
      if (saved) setPasskey(JSON.parse(saved));
    } catch {
      // ignore
    }
  }, [loadData]);

  async function handleCreatePasskey() {
    setBusy(true);
    setStatusMsg(null);
    try {
      const rec = await createGuardianPasskey("Mama Tunde (Guardian)");
      let guardianAddress: string | undefined;
      if (
        deployed &&
        publicClient &&
        addrs.passkeyFactory !== "0x0000000000000000000000000000000000000000"
      ) {
        guardianAddress = (await publicClient.readContract({
          address: addrs.passkeyFactory,
          abi: PASSKEY_FACTORY_ABI,
          functionName: "getAddress",
          args: [rec.qx, rec.qy, rec.salt],
        })) as Address;
      }
      const next = { ...rec, guardianAddress };
      localStorage.setItem("idira-guardian-passkey", JSON.stringify(next));
      setPasskey(next);
      setStatusMsg(
        guardianAddress
          ? `Passkey Guardian ready at ${guardianAddress} (no seed phrase, no extension).`
          : "Passkey created on this device. Deploy PasskeyGuardianFactory to compute its counterfactual address."
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not create passkey");
    } finally {
      setBusy(false);
    }
  }

  async function handlePasskeyDecision(claim: IndexedClaim, approve: boolean) {
    setBusy(true);
    setStatusMsg(null);
    try {
      const errand = errands.find((e) => e.id === claim.errandId);
      if (!errand) throw new Error("Errand not found");

      const callData = approve
        ? encodeFunctionData({
            abi: ERRAND_VAULT_ABI,
            functionName: "approve",
            args: [BigInt(claim.claimId)],
          })
        : encodeFunctionData({
            abi: ERRAND_VAULT_ABI,
            functionName: "reject",
            args: [BigInt(claim.claimId), keccak256(stringToBytes("GUARDIAN_REJECTED"))],
          });

      // If guardian is the counterfactual passkey account, sign with WebAuthn & relay gaslessly
      if (
        passkey?.guardianAddress &&
        passkey.guardianAddress.toLowerCase() === errand.guardian.toLowerCase() &&
        publicClient
      ) {
        // Before its first approval the account is only a counterfactual address with
        // no code (the relayer deploys it), so compute the challenge locally at nonce 0,
        // exactly as PasskeyGuardianAccount.computePasskeyChallenge would.
        const accountCode = await publicClient.getCode({ address: errand.guardian as Address });
        const challenge =
          accountCode && accountCode !== "0x"
            ? ((await publicClient.readContract({
                address: errand.guardian as Address,
                abi: PASSKEY_ACCOUNT_ABI,
                functionName: "computePasskeyChallenge",
                args: [addrs.errandVault, 0n, callData],
              })) as Hex)
            : keccak256(
                encodePacked(
                  ["address", "uint256", "uint256", "address", "uint256", "bytes32"],
                  [
                    errand.guardian as Address,
                    BigInt(AEVUM_CHAIN_ID),
                    0n,
                    addrs.errandVault,
                    0n,
                    keccak256(callData),
                  ]
                )
              );

        const webauthnSig = await signChallengeWithPasskey(
          passkey.credentialIdB64,
          challenge
        );

        const res = await fetch("/api/relay", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action: "executeWithPasskey",
            accountAddress: errand.guardian,
            dest: addrs.errandVault,
            value: "0",
            data: callData,
            signature: webauthnSig,
            // Lets the relayer verify this is a factory account and deploy it on first use.
            passkey: { qx: passkey.qx, qy: passkey.qy, salt: passkey.salt },
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Passkey relay failed");
        setStatusMsg(
          `Claim #${claim.claimId} ${approve ? "approved" : "rejected"} with passkey! Tx: ${data.txHash}`
        );
      } else if (address) {
        // Fallback: EOA guardian wallet
        const txHash = approve
          ? await writeContractAsync({
              address: addrs.errandVault,
              abi: ERRAND_VAULT_ABI,
              functionName: "approve",
              type: "legacy",
              args: [BigInt(claim.claimId)],
            })
          : await writeContractAsync({
              address: addrs.errandVault,
              abi: ERRAND_VAULT_ABI,
              functionName: "reject",
              type: "legacy",
              args: [BigInt(claim.claimId), keccak256(stringToBytes("GUARDIAN_REJECTED"))],
            });
        setStatusMsg(`Guardian decision submitted: ${txHash}`);
      } else {
        throw new Error("Create your Guardian Passkey above or connect the guardian wallet.");
      }

      await fetch("/api/indexer", { method: "POST" });
      await loadData();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Approval failed");
    } finally {
      setBusy(false);
    }
  }

  const pendingClaims = claims.filter((c) => c.status === "Pending");

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6 lg:py-10">
      <p className="eyebrow">Approvals · no wallet or app needed</p>
      <h1 className="font-serif-display mt-1 text-4xl sm:text-5xl">
        Money set aside <span className="font-voice">for your family</span>
      </h1>
      <p className="mt-3 text-[var(--muted)]">
        See what has been reserved, and approve larger payments with Face ID or your fingerprint.
      </p>

      {/* Passkey */}
      <section className="card-forest mt-7 p-6">
        <div className="flex items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl" style={{ backgroundColor: "var(--lime)", color: "var(--lime-ink)" }}>
            <Fingerprint className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-white">
              {passkey ? "Your Face ID guardian is ready" : "Set up Face ID approvals"}
            </h2>
            <p className="mt-1 text-sm" style={{ color: "rgba(233,243,236,0.8)" }}>
              {passkey
                ? "Approvals are signed by this device's passkey. Nothing to remember."
                : "One tap creates a passkey on this phone. No seed phrase, no extension."}
            </p>
            {passkey?.guardianAddress && (
              <p className="font-mono-hash mt-3 break-all text-[11px]" style={{ color: "rgba(233,243,236,0.7)" }}>
                Guardian account {passkey.guardianAddress}
              </p>
            )}
          </div>
        </div>
        <button type="button" disabled={busy} onClick={() => void handleCreatePasskey()} className={`btn mt-5 w-full ${passkey ? "btn-ghost" : "btn-lime"}`}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {passkey ? "Replace passkey" : "Create my passkey"}
        </button>
        {passkey?.guardianAddress && (
          <p className="mt-3 text-center text-xs" style={{ color: "rgba(233,243,236,0.7)" }}>
            Share this guardian address with the sender so they can name you on an Errand.
          </p>
        )}
      </section>

      {statusMsg && (
        <div role="status" className="font-mono-hash mt-4 break-all rounded-2xl border p-4 text-xs" style={{ backgroundColor: "var(--paper-elevated)" }}>
          {statusMsg}
        </div>
      )}

      {/* Pending approvals */}
      <section className="mt-9">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-semibold">Waiting for you</h2>
          <span className={`pill ${pendingClaims.length ? "pill-amber" : "pill-neutral"}`}>{pendingClaims.length}</span>
        </div>
        {pendingClaims.length === 0 ? (
          <div className="card mt-3 flex items-center gap-3 p-5 text-sm text-[var(--muted)]">
            <CheckCircle2 className="h-5 w-5 shrink-0" style={{ color: "var(--moss)" }} />
            Nothing to approve. Large claims show up here for a one-tap decision.
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {pendingClaims.map((c) => (
              <div key={c.claimId} className="card animate-rise p-5">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="pill pill-amber">
                      <ShieldAlert className="h-3 w-3" />
                      Needs your approval
                    </span>
                    <p className="tabular-nums-hero mt-3 text-4xl font-semibold">{formatTusd8(c.amount)}</p>
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      Requested by {shortenHash(c.payee, 6, 4)} · Errand #{c.errandId}
                    </p>
                  </div>
                </div>
                <div className="mt-5 grid grid-cols-[1fr_auto] gap-2.5">
                  <button type="button" disabled={busy} onClick={() => void handlePasskeyDecision(c, true)} className="btn btn-primary" style={{ padding: "1rem" }}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Fingerprint className="h-4 w-4" />}
                    Approve with Face ID
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePasskeyDecision(c, false)}
                    className="btn"
                    style={{ backgroundColor: "var(--clay-soft)", color: "var(--clay)", padding: "1rem 1.25rem" }}
                  >
                    <XCircle className="h-4 w-4" />
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Reserved Errands */}
      <section className="mt-9">
        <h2 className="text-xl font-semibold">Reserved</h2>
        <div className="mt-3 space-y-3">
          {errands.length === 0 ? (
            <div className="card p-5 text-sm text-[var(--muted)]">Nothing has been set aside yet.</div>
          ) : (
            errands.map((e) => {
              const init = BigInt(e.initialAmount);
              const bal = BigInt(e.balance);
              const spentPct = init > 0n ? Number(((init - bal) * 100n) / init) : 0;
              return (
                <div key={e.id} className="card p-5">
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-serif-display text-2xl">{e.purposeLabel}</p>
                    <span className="text-xs text-[var(--muted)]">
                      until {new Date(e.expiry * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                    </span>
                  </div>
                  <p className="tabular-nums-hero mt-2 text-2xl font-semibold">
                    {formatTusd8(e.balance)}{" "}
                    <span className="text-sm font-normal text-[var(--muted)]">left of {formatTusd8(e.initialAmount)}</span>
                  </p>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: "var(--paper-sunk)" }}>
                    <div className="h-full rounded-full" style={{ width: `${spentPct}%`, backgroundColor: "var(--moss)" }} />
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
