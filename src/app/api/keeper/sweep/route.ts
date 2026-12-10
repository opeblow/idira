import { NextResponse } from "next/server";
import { ERRAND_VAULT_ABI } from "@/lib/abis";
import {
  areContractsDeployed,
  getContractAddresses,
  getPublicClient,
  getRelayerWalletClient,
} from "@/lib/chain";
import { explorerTxUrl } from "@/lib/format";
import { listErrands, syncEventsOnDemand } from "@/lib/indexer";
import { cleanupAuthStorage } from "@/lib/auth";

export const dynamic = "force-dynamic";

async function runKeeperSweep(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "CRON_SECRET must be configured before the keeper endpoint can run." },
      { status: 503 }
    );
  }
  const auth = req.headers.get("authorization");
  if (auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await cleanupAuthStorage().catch(() => null);

  if (!areContractsDeployed()) {
    return NextResponse.json({
      ok: true,
      deployed: false,
      swept: [],
      message: "Contracts not deployed yet.",
    });
  }

  await syncEventsOnDemand();
  const all = await listErrands();
  const nowSec = Math.floor(Date.now() / 1000);
  const expiredOpen = all.filter((e) => !e.closed && e.expiry <= nowSec);

  if (expiredOpen.length === 0) {
    return NextResponse.json({
      ok: true,
      deployed: true,
      checked: all.length,
      swept: [],
    });
  }

  const relayer = getRelayerWalletClient();
  if (!relayer) {
    return NextResponse.json(
      {
        ok: false,
        expiredIds: expiredOpen.map((e) => e.id),
        error: "RELAYER_PRIVATE_KEY not configured; call ErrandVault.sweep(id) directly from any wallet.",
      },
      { status: 503 }
    );
  }

  const addrs = getContractAddresses();
  const publicClient = getPublicClient();
  const gasPrice = await publicClient.getGasPrice();
  const swept: Array<{ id: number; txHash: string; explorerUrl: string }> = [];

  for (const errand of expiredOpen) {
    try {
      const txHash = await relayer.client.writeContract({
        address: addrs.errandVault,
        abi: ERRAND_VAULT_ABI,
        functionName: "sweep",
        type: "legacy",
        gasPrice,
        args: [BigInt(errand.id)],
      });
      await publicClient.waitForTransactionReceipt({ hash: txHash });
      swept.push({ id: errand.id, txHash, explorerUrl: explorerTxUrl(txHash) });
    } catch {
      // Skip if another permissionless caller swept it concurrently
    }
  }

  await syncEventsOnDemand();
  return NextResponse.json({
    ok: true,
    deployed: true,
    checked: all.length,
    swept,
  });
}

export async function GET(req: Request) {
  return runKeeperSweep(req);
}

export async function POST(req: Request) {
  return runKeeperSweep(req);
}
