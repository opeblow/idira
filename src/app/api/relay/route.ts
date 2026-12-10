import { NextResponse } from "next/server";
import {
  BaseError,
  ContractFunctionRevertedError,
  decodeFunctionData,
  keccak256,
  stringToBytes,
  type Address,
  type Hex,
} from "viem";
import { ERRAND_VAULT_ABI, PASSKEY_ACCOUNT_ABI, PASSKEY_FACTORY_ABI } from "@/lib/abis";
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
import { clientKey, rateLimit } from "@/lib/rateLimit";
import { relayPayloadSchema } from "@/lib/schemas";
import { getAppOrigin, getWalletSession, isSameOriginRequest, isWalletAuthEnabled } from "@/lib/auth";

export const dynamic = "force-dynamic";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const CLAIM_STATUS_PENDING = 1;

// Per client IP: transactions the relayer pays gas for, and audit-log writes.
const TX_LIMIT = { limit: 10, windowMs: 10 * 60_000 };
const LOG_LIMIT = { limit: 20, windowMs: 10 * 60_000 };

class RelayRefused extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}

function errorMessage(err: unknown): string {
  if (err instanceof BaseError) {
    const reverted = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (reverted instanceof ContractFunctionRevertedError && reverted.data?.errorName) {
      const args = reverted.data.args?.length ? `(${reverted.data.args.join(", ")})` : "";
      return `${reverted.data.errorName}${args}`;
    }
    return err.shortMessage;
  }
  return err instanceof Error ? err.message : "Relay execution failed";
}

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
    const ip = clientKey(req);

    // With a database configured, these routes require a signed-in wallet (SIWE session).
    // Without one, they fall back to per-IP limits so local demos keep working.
    let sessionAddress: string | null = null;
    if (payload.action === "createWithAuthorization" || payload.action === "logRefusedAttempt") {
      if (isWalletAuthEnabled()) {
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
        sessionAddress = session.address;
      }
    }

    if (payload.action === "logRefusedAttempt") {
      const wait = rateLimit(`log:${ip}`, LOG_LIMIT.limit, LOG_LIMIT.windowMs);
      if (wait) return tooMany(wait);
      // Client-reported demo event: stored as such, never treated as on-chain evidence.
      await recordAudit({
        id: `refusal-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        actor: sessionAddress ?? payload.actor,
        action: "CLAIM_ATTEMPT_REFUSED",
        subject: payload.subject,
        payloadHash: keccak256(stringToBytes(payload.reason)),
        metadata: { reason: payload.reason, source: sessionAddress ? "signed-in-wallet" : "client-reported" },
      });
      return NextResponse.json({ ok: true, logged: true });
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

    const wait = rateLimit(`tx:${ip}`, TX_LIMIT.limit, TX_LIMIT.windowMs);
    if (wait) return tooMany(wait);

    const addrs = getContractAddresses();
    const publicClient = getPublicClient();

    /**
     * Every relayed call is simulated from the relayer first, so a request that
     * would revert (bad signature, wrong params, not expired, not the guardian...)
     * is refused without the relayer paying gas for it.
     */
    async function simulateAndSend(call: {
      address: Address;
      abi: typeof ERRAND_VAULT_ABI | typeof PASSKEY_ACCOUNT_ABI | typeof PASSKEY_FACTORY_ABI;
      functionName: string;
      args: readonly unknown[];
    }) {
      try {
        await publicClient.simulateContract({ ...call, account: relayer!.account } as never);
      } catch (err) {
        throw new RelayRefused(`Simulation failed, not sent: ${errorMessage(err)}`);
      }
      const gasPrice = await publicClient.getGasPrice();
      const txHash = await relayer!.client.writeContract({
        ...call,
        type: "legacy",
        gasPrice,
      } as never);
      const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
      return { txHash, receipt };
    }

    if (payload.action === "createWithAuthorization") {
      if (payload.auth.to.toLowerCase() !== addrs.errandVault.toLowerCase()) {
        throw new RelayRefused("Authorization must pay the ErrandVault.");
      }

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

      const { txHash, receipt } = await simulateAndSend({
        address: addrs.errandVault,
        abi: ERRAND_VAULT_ABI,
        functionName: "createWithAuthorization",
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
      return sent(txHash, receipt.status);
    }

    if (payload.action === "sweep") {
      const { txHash, receipt } = await simulateAndSend({
        address: addrs.errandVault,
        abi: ERRAND_VAULT_ABI,
        functionName: "sweep",
        args: [BigInt(payload.errandId)],
      });
      await syncEventsOnDemand();
      return sent(txHash, receipt.status);
    }

    if (payload.action === "executeWithPasskey") {
      const account = payload.accountAddress as Address;

      // 1. Only guardian decisions on our own vault are relayed.
      if (payload.dest.toLowerCase() !== addrs.errandVault.toLowerCase()) {
        throw new RelayRefused("Passkey calls may only target the ErrandVault.");
      }
      let claimId: bigint;
      try {
        const decoded = decodeFunctionData({ abi: ERRAND_VAULT_ABI, data: payload.data as Hex });
        if (decoded.functionName !== "approve" && decoded.functionName !== "reject") {
          throw new Error();
        }
        claimId = decoded.args[0] as bigint;
      } catch {
        throw new RelayRefused("Passkey calls may only be ErrandVault.approve or reject.");
      }

      // 2. The account must be the PasskeyGuardianFactory address for this passkey.
      if (addrs.passkeyFactory.toLowerCase() === ZERO_ADDRESS) {
        throw new RelayRefused("PasskeyGuardianFactory is not configured.", 503);
      }
      const { qx, qy, salt } = payload.passkey;
      const expected = await publicClient.readContract({
        address: addrs.passkeyFactory,
        abi: PASSKEY_FACTORY_ABI,
        functionName: "getAddress",
        args: [qx as Hex, qy as Hex, salt as Hex],
      });
      if ((expected as string).toLowerCase() !== account.toLowerCase()) {
        throw new RelayRefused("Account is not the PasskeyGuardianFactory account for this passkey.");
      }

      // 3. The account must be the guardian of a claim that is still pending, so
      //    nobody can make the relayer deploy accounts or send calls for nothing.
      const claim = (await publicClient.readContract({
        address: addrs.errandVault,
        abi: ERRAND_VAULT_ABI,
        functionName: "getClaim",
        args: [claimId],
      })) as { errandId: bigint; status: number };
      if (Number(claim.status) !== CLAIM_STATUS_PENDING) {
        throw new RelayRefused(`Claim #${claimId} is not pending.`);
      }
      const errand = (await publicClient.readContract({
        address: addrs.errandVault,
        abi: ERRAND_VAULT_ABI,
        functionName: "getErrand",
        args: [claim.errandId],
      })) as { guardian: string };
      if (errand.guardian.toLowerCase() !== account.toLowerCase()) {
        throw new RelayRefused("This passkey account is not the guardian of that Errand.");
      }

      // 4. Deploy the counterfactual account on first use. Without this the call
      //    below would hit an empty address, "succeed", and change nothing.
      let deployTxHash: Hex | null = null;
      const code = await publicClient.getCode({ address: account });
      if (!code || code === "0x") {
        const deployed = await simulateAndSend({
          address: addrs.passkeyFactory,
          abi: PASSKEY_FACTORY_ABI,
          functionName: "createAccount",
          args: [qx, qy, salt],
        });
        deployTxHash = deployed.txHash;
      }

      const { txHash, receipt } = await simulateAndSend({
        address: account,
        abi: PASSKEY_ACCOUNT_ABI,
        functionName: "executeWithPasskey",
        args: [payload.dest as Address, 0n, payload.data as Hex, payload.signature as Hex],
      });
      await syncEventsOnDemand();
      return NextResponse.json({
        ok: true,
        txHash,
        explorerUrl: explorerTxUrl(txHash),
        status: receipt.status,
        deployTxHash,
      });
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (err) {
    if (err instanceof RelayRefused) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: errorMessage(err) }, { status: 500 });
  }
}

function sent(txHash: Hex, status: string) {
  return NextResponse.json({ ok: true, txHash, explorerUrl: explorerTxUrl(txHash), status });
}

function tooMany(retryAfter: number) {
  return NextResponse.json(
    { error: `Too many relay requests. Try again in ${retryAfter}s.` },
    { status: 429, headers: { "retry-after": String(retryAfter) } }
  );
}
