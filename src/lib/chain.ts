import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";

export const AEVUM_CHAIN_ID = Number(
  process.env.NEXT_PUBLIC_AEVUM_CHAIN_ID ?? "44005"
);
export const AEVUM_RPC_URL =
  process.env.NEXT_PUBLIC_AEVUM_RPC_URL ?? "https://rpc-test.qday.info";
export const AEVUM_EXPLORER_URL =
  process.env.NEXT_PUBLIC_AEVUM_EXPLORER_URL ?? "https://explorer-test.qday.info";

export const TUSD8_ADDRESS = (
  process.env.NEXT_PUBLIC_TUSD8_ADDRESS ??
  "0x456569838f1d43009A91ebA4263147Afd7233483"
) as Address;

export const ENTRYPOINT_V07_ADDRESS = (
  process.env.NEXT_PUBLIC_ENTRYPOINT_V07_ADDRESS ??
  "0x0000000071727De22E5E9d8BAf0edAc6f37da032"
) as Address;

export const aevumTestnet = defineChain({
  id: AEVUM_CHAIN_ID,
  name: "Aevum Testnet",
  nativeCurrency: {
    name: "tQDAY",
    symbol: "tQDAY",
    decimals: 18,
  },
  rpcUrls: {
    default: { http: [AEVUM_RPC_URL] },
  },
  blockExplorers: {
    default: { name: "Aevum Explorer", url: AEVUM_EXPLORER_URL },
  },
  testnet: true,
});

export function getContractAddresses() {
  const zero = "0x0000000000000000000000000000000000000000" as Address;
  return {
    tusd8: TUSD8_ADDRESS,
    entryPoint: ENTRYPOINT_V07_ADDRESS,
    payeeRegistry: (process.env.NEXT_PUBLIC_PAYEE_REGISTRY_ADDRESS || zero) as Address,
    wotsVerifier: (process.env.NEXT_PUBLIC_WOTS_VERIFIER_ADDRESS || zero) as Address,
    errandVault: (process.env.NEXT_PUBLIC_ERRAND_VAULT_ADDRESS || zero) as Address,
    agentPolicy: (process.env.NEXT_PUBLIC_AGENT_POLICY_ADDRESS || zero) as Address,
    passkeyFactory: (process.env.NEXT_PUBLIC_PASSKEY_FACTORY_ADDRESS || zero) as Address,
    deploymentBlock: BigInt(process.env.NEXT_PUBLIC_DEPLOYMENT_BLOCK || "0"),
  };
}

export function getMissingContractAddresses(): string[] {
  const addrs = getContractAddresses();
  const zero = "0x0000000000000000000000000000000000000000";
  const required = {
    NEXT_PUBLIC_PAYEE_REGISTRY_ADDRESS: addrs.payeeRegistry,
    NEXT_PUBLIC_WOTS_VERIFIER_ADDRESS: addrs.wotsVerifier,
    NEXT_PUBLIC_ERRAND_VAULT_ADDRESS: addrs.errandVault,
    NEXT_PUBLIC_AGENT_POLICY_ADDRESS: addrs.agentPolicy,
    NEXT_PUBLIC_PASSKEY_FACTORY_ADDRESS: addrs.passkeyFactory,
  };
  return Object.entries(required)
    .filter(([, address]) => address.toLowerCase() === zero)
    .map(([name]) => name);
}

export function areContractsDeployed(): boolean {
  return getMissingContractAddresses().length === 0;
}

export function getPublicClient() {
  return createPublicClient({
    chain: aevumTestnet,
    transport: http(AEVUM_RPC_URL),
  });
}

export function getRelayerWalletClient() {
  const pk = process.env.RELAYER_PRIVATE_KEY as Hex | undefined;
  if (!pk || !pk.startsWith("0x")) {
    return null;
  }
  const account = privateKeyToAccount(pk);
  return {
    account,
    client: createWalletClient({
      account,
      chain: aevumTestnet,
      transport: http(AEVUM_RPC_URL),
    }),
  };
}

export function getAttestorWalletClient() {
  const pk = (process.env.ATTESTOR_PRIVATE_KEY || process.env.RELAYER_PRIVATE_KEY) as
    | Hex
    | undefined;
  if (!pk || !pk.startsWith("0x")) {
    return null;
  }
  const account = privateKeyToAccount(pk);
  return {
    account,
    client: createWalletClient({
      account,
      chain: aevumTestnet,
      transport: http(AEVUM_RPC_URL),
    }),
  };
}

export const TUSD8_EIP712_DOMAIN = {
  name: "tUSD8",
  version: "2",
  chainId: AEVUM_CHAIN_ID,
  verifyingContract: TUSD8_ADDRESS,
} as const;

/**
 * ErrandVault funds Errands with receiveWithAuthorization, which the token only
 * accepts from the vault itself, so senders sign this type rather than
 * TransferWithAuthorization.
 */
export const RECEIVE_WITH_AUTHORIZATION_TYPES = {
  ReceiveWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

export const TRANSFER_WITH_AUTHORIZATION_TYPES = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;
