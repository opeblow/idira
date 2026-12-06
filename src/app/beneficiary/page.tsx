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
    <div className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <p className="font-mono-hash text-xs uppercase tracking-[0.16em] text-[var(--muted)]">
        BENEFICIARY VIEW · NO WALLET REQUIRED
      </p>
      <h1 className="font-display mt-2 text-3xl font-semibold">Reserved for you</h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        See what money is set aside and approve releases above the threshold with Face ID or
        fingerprint.
      </p>

      {/* Passkey setup card (BEN-1) */}
      <section className="mt-6 rounded-2xl border p-5" style={{ backgroundColor: "var(--paper-elevated)" }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-semibold">
              <Fingerprint className="h-4 w-4 text-[var(--moss)]" />
              ERC-4337 Passkey Guardian
            </h2>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {passkey
                ? `Active passkey bound (${passkey.guardianAddress ? shortenHash(passkey.guardianAddress, 6, 4) : "local device key"})`
                : "No seed phrase and no extension. Create a device passkey in one tap."}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCreatePasskey()}
            className="cursor-pointer rounded-md px-4 py-2 text-xs font-medium"
            style={{ backgroundColor: "var(--ink)", color: "var(--paper)" }}
          >
            {passkey ? "Rotate passkey" : "Create passkey"}
          </button>
        </div>
        {passkey?.guardianAddress && (
          <p className="mt-3 font-mono-hash text-[11px] text-[var(--muted)]">
            Guardian Smart Account: {passkey.guardianAddress}
          </p>
        )}
      </section>

      {statusMsg && (
        <div className="mt-4 rounded-xl border p-4 font-mono-hash text-xs" style={{ backgroundColor: "var(--paper-elevated)" }}>
          {statusMsg}
        </div>
      )}

      {/* Pending approvals */}
      <section className="mt-8">
        <h2 className="font-display text-xl font-semibold">
          Claims waiting for your approval ({pendingClaims.length})
        </h2>
        {pendingClaims.length === 0 ? (
          <p className="mt-3 rounded-xl border p-5 text-sm text-[var(--muted)]">
            No pending claims right now. Claims above an Errand&apos;s guardian threshold appear
            here for one-tap approval.
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {pendingClaims.map((c) => (
              <div
                key={c.claimId}
                className="rounded-xl border p-5"
                style={{ backgroundColor: "var(--paper-elevated)" }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-mono-hash text-xs text-[var(--muted)]">
                      CLAIM #{c.claimId} · ERRAND #{c.errandId}
                    </p>
                    <p className="tabular-nums-hero mt-1 text-2xl font-semibold">
                      {formatTusd8(c.amount)}
                    </p>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      Requested by {shortenHash(c.payee, 6, 4)}
                    </p>
                  </div>
                  <ShieldAlert className="h-5 w-5 text-[var(--clay)]" />
                </div>

                <div className="mt-4 flex gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePasskeyDecision(c, true)}
                    className="cursor-pointer inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-4 py-2.5 text-xs font-medium"
                    style={{ backgroundColor: "var(--moss)", color: "#F7F5EF" }}
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    Approve with passkey
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handlePasskeyDecision(c, false)}
                    className="cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-md border px-4 py-2.5 text-xs font-medium"
                    style={{ borderColor: "var(--clay)", color: "var(--clay)" }}
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Reserved Errands */}
      <section className="mt-8">
        <h2 className="font-display text-xl font-semibold">Reserved envelopes</h2>
        <div className="mt-3 space-y-3">
          {errands.length === 0 ? (
            <p className="rounded-xl border p-5 text-sm text-[var(--muted)]">
              No envelopes indexed yet.
            </p>
          ) : (
            errands.map((e) => {
              const init = BigInt(e.initialAmount);
              const bal = BigInt(e.balance);
              const spentPct = init > 0n ? Number(((init - bal) * 100n) / init) : 0;
              return (
                <div
                  key={e.id}
                  className="rounded-xl border p-5"
                  style={{ backgroundColor: "var(--paper-elevated)" }}
                >
                  <div className="flex items-center justify-between">
                    <p className="font-voice text-xl">{e.purposeLabel}</p>
                    <span className="font-mono-hash text-xs text-[var(--muted)]">
                      Expires {new Date(e.expiry * 1000).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="tabular-nums-hero mt-2 text-2xl font-semibold">
                    {formatTusd8(e.balance)}{" "}
                    <span className="text-sm font-normal text-[var(--muted)]">
                      remaining of {formatTusd8(e.initialAmount)}
                    </span>
                  </p>
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full" style={{ backgroundColor: "var(--paper)" }}>
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${spentPct}%`, backgroundColor: "var(--moss)" }}
                    />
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
