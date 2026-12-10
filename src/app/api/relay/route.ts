import { NextResponse } from "next/server";
import { keccak256, stringToBytes, type Address, type Hex } from "viem";
import { ERRAND_VAULT_ABI, PASSKEY_ACCOUNT_ABI } from "@/lib/abis";
import {
  areContractsDeployed,
  getContractAddresses,
  getPublicClient,
  getRelayerWalletClient,
} from "@/lib/chain";
import { explorerTxUrl, purposeHashFromKey } from "@/lib/format";
import {
  getRelayerNonceRecord,
  recordAudit,
  saveRelayerNonceRecord,
  syncEventsOnDemand,
} from "@/lib/indexer";
import { relayPayloadSchema } from "@/lib/schemas";
import { getAppOrigin, getWalletSession, isSameOriginRequest } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = relayPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid relay payload", issues: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const payload = parsed.data;

    if (payload.action === "createWithAuthorization" || payload.action === "logRefusedAttempt") {
      const origin = getAppOrigin();
      if (!origin || !isSameOriginRequest(req, origin)) {
        return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
      }
      const session = await getWalletSession(req);
      if (!session) {
        return NextResponse.json({ error: "Sign in with your wallet to continue." }, { status: 401 });
      }
      if (
        payload.action === "createWithAuthorization" &&
        session.address !== payload.params.sender.toLowerCase()
      ) {
        return NextResponse.json({ error: "Signed-in wallet must match the Errand sender." }, { status: 403 });
      }
      if (payload.action === "logRefusedAttempt") {
        await recordAudit({
          id: `refusal-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
          actor: session.address,
          action: "CLAIM_ATTEMPT_REFUSED",
          subject: payload.subject,
          payloadHash: keccak256(stringToBytes(payload.reason)),
          metadata: { reason: payload.reason },
        });
        return NextResponse.json({ ok: true, logged: true });
      }
    }

    if (!areContractsDeployed()) {
      return NextResponse.json(
        {
          error:
            "Idira is not fully configured. Deploy all five contracts via contracts/script/Deploy.s.sol and set their NEXT_PUBLIC_*_ADDRESS values.",
        },
        { status: 503 }
      );
    }

    const relayer = getRelayerWalletClient();
    if (!relayer) {
      return NextResponse.json(
        {
          error:
            "RELAYER_PRIVATE_KEY is not configured on the server. Configure a testnet relayer key with tQDAY or submit directly from your connected wallet.",
        },
        { status: 503 }
      );
    }

    const addrs = getContractAddresses();
    const publicClient = getPublicClient();

    if (payload.action === "createWithAuthorization") {
      const nonceKey = `${payload.auth.from.toLowerCase()}:${payload.auth.nonce.toLowerCase()}`;
      const existing = await getRelayerNonceRecord(nonceKey);
      if (existing) {
        return NextResponse.json({
          ok: true,
          idempotent: true,
          txHash: existing.txHash,
          explorerUrl: explorerTxUrl(existing.txHash),
        });
      }

      const copOverride: Hex =
        (payload.params.copOverrideHash as Hex | undefined) ??
        (payload.params.copOverrideReason?.trim()
          ? keccak256(stringToBytes(payload.params.copOverrideReason.trim()))
          : "0x0000000000000000000000000000000000000000000000000000000000000000");

      // Send legacy (type-0) transaction as required on Aevum Testnet
      const gasPrice = await publicClient.getGasPrice();
      const txHash = await relayer.client.writeContract({
        address: addrs.errandVault,
        abi: ERRAND_VAULT_ABI,
        functionName: "createWithAuthorization",
        type: "legacy",
        gasPrice,
        args: [
          {
            sender: payload.params.sender as Address,
            guardian: payload.params.guardian as Address,
            purpose: purposeHashFromKey(payload.params.purposeKey),
            payeeCategory: payload.params.payeeCategory,
            payees: payload.params.payees as Address[],
            amount: BigInt(payload.params.amount),
            perClaimCap: BigInt(payload.params.perClaimCap),
            guardianThreshold: BigInt(payload.params.guardianThreshold),
            expiry: BigInt(payload.params.expiry),
            sealCommit: payload.params.sealCommit as Hex,
            copOverride,
          },
          {
            from: payload.auth.from as Address,
            to: payload.auth.to as Address,
            value: BigInt(payload.auth.value),
            validAfter: BigInt(payload.auth.validAfter),
            validBefore: BigInt(payload.auth.validBefore),
            nonce: payload.auth.nonce as Hex,
            v: payload.auth.v,
            r: payload.auth.r as Hex,
            s: payload.auth.s as Hex,
          },
        ],
      });

      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
      await saveRelayerNonceRecord(nonceKey, txHash, receipt.status);

      if (payload.params.copOverrideReason?.trim()) {
        await recordAudit({
          id: `cop-override-${txHash}`,
          actor: payload.params.sender.toLowerCase(),
          action: "COP_OVERRIDE_LOGGED",
          subject: txHash,
          payloadHash: copOverride,
          metadata: { reason: payload.params.copOverrideReason.trim() },
        });
      }

      await syncEventsOnDemand();
      return NextResponse.json({
        ok: true,
        txHash,
        explorerUrl: explorerTxUrl(txHash),
        status: receipt.status,
      });
    }

    if (payload.action === "sweep") {
      const gasPrice = await publicClient.getGasPrice();
      const txHash = await relayer.client.writeContract({
        address: addrs.errandVault,
        abi: ERRAND_VAULT_ABI,
        functionName: "sweep",
        type: "legacy",
        gasPrice,
        args: [BigInt(payload.errandId)],
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
      await syncEventsOnDemand();
      return NextResponse.json({
        ok: true,
        txHash,
        explorerUrl: explorerTxUrl(txHash),
        status: receipt.status,
      });
    }

    if (payload.action === "executeWithPasskey") {
      const gasPrice = await publicClient.getGasPrice();
      const txHash = await relayer.client.writeContract({
        address: payload.accountAddress as Address,
        abi: PASSKEY_ACCOUNT_ABI,
        functionName: "executeWithPasskey",
        type: "legacy",
        gasPrice,
        args: [
          payload.dest as Address,
          BigInt(payload.value),
          payload.data as Hex,
          payload.signature as Hex,
        ],
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
      await syncEventsOnDemand();
      return NextResponse.json({
        ok: true,
        txHash,
        explorerUrl: explorerTxUrl(txHash),
        status: receipt.status,
      });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Relay execution failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
