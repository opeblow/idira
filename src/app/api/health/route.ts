import { NextResponse } from "next/server";
import { hasDatabase } from "@/db";
import {
  AEVUM_CHAIN_ID,
  AEVUM_EXPLORER_URL,
  AEVUM_RPC_URL,
  TUSD8_ADDRESS,
  areContractsDeployed,
  getContractAddresses,
  getMissingContractAddresses,
  getRelayerWalletClient,
} from "@/lib/chain";
import { getAppOrigin } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const addrs = getContractAddresses();
  const relayer = getRelayerWalletClient();

  return NextResponse.json({
    ok: true,
    chainId: AEVUM_CHAIN_ID,
    rpcUrl: AEVUM_RPC_URL,
    explorerUrl: AEVUM_EXPLORER_URL,
    tusd8: TUSD8_ADDRESS,
    deployed: areContractsDeployed(),
    missingContractAddresses: getMissingContractAddresses(),
    contracts: { ...addrs, deploymentBlock: addrs.deploymentBlock.toString() },
    databaseConfigured: hasDatabase(),
    authenticationConfigured: hasDatabase() && Boolean(getAppOrigin()),
    relayerConfigured: Boolean(relayer),
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    x402FacilitatorUrl: process.env.X402_FACILITATOR_URL ?? "https://x402.qday.info",
  });
}
