export const PAYEE_REGISTRY_ABI = [
  {
    type: "function",
    name: "registerPayee",
    stateMutability: "nonpayable",
    inputs: [
      { name: "payoutAddress", type: "address" },
      { name: "category", type: "uint16" },
      { name: "attestationHash", type: "bytes32" },
      { name: "legalName", type: "string" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "suspendPayee",
    stateMutability: "nonpayable",
    inputs: [
      { name: "payoutAddress", type: "address" },
      { name: "reason", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "reactivatePayee",
    stateMutability: "nonpayable",
    inputs: [{ name: "payoutAddress", type: "address" }],
    outputs: [],
  },
  {
    type: "function",
    name: "isActivePayee",
    stateMutability: "view",
    inputs: [
      { name: "payoutAddress", type: "address" },
      { name: "requiredCategory", type: "uint16" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "getPayee",
    stateMutability: "view",
    inputs: [{ name: "payoutAddress", type: "address" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "legalName", type: "string" },
          { name: "category", type: "uint16" },
          { name: "attestationHash", type: "bytes32" },
          { name: "status", type: "uint8" },
          { name: "registeredAt", type: "uint64" },
          { name: "updatedAt", type: "uint64" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "payeeCount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "payeeAt",
    stateMutability: "view",
    inputs: [{ name: "index", type: "uint256" }],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "event",
    name: "PayeeRegistered",
    inputs: [
      { name: "payoutAddress", type: "address", indexed: true },
      { name: "category", type: "uint16", indexed: true },
      { name: "attestationHash", type: "bytes32", indexed: false },
      { name: "legalName", type: "string", indexed: false },
    ],
  },
  {
    type: "event",
    name: "PayeeSuspended",
    inputs: [
      { name: "payoutAddress", type: "address", indexed: true },
      { name: "reason", type: "bytes32", indexed: false },
    ],
  },
  {
    type: "event",
    name: "PayeeReactivated",
    inputs: [{ name: "payoutAddress", type: "address", indexed: true }],
  },
] as const;

export const ERRAND_VAULT_ABI = [
  {
    type: "function",
    name: "errandAuthNonce",
    stateMutability: "view",
    inputs: [
      {
        name: "p",
        type: "tuple",
        components: [
          { name: "sender", type: "address" },
          { name: "guardian", type: "address" },
          { name: "purpose", type: "bytes32" },
          { name: "payeeCategory", type: "uint16" },
          { name: "payees", type: "address[]" },
          { name: "amount", type: "uint128" },
          { name: "perClaimCap", type: "uint128" },
          { name: "guardianThreshold", type: "uint128" },
          { name: "expiry", type: "uint64" },
          { name: "sealCommit", type: "bytes32" },
          { name: "copOverride", type: "bytes32" },
        ],
      },
    ],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    type: "function",
    name: "createWithAuthorization",
    stateMutability: "nonpayable",
    inputs: [
      {
        name: "p",
        type: "tuple",
        components: [
          { name: "sender", type: "address" },
          { name: "guardian", type: "address" },
          { name: "purpose", type: "bytes32" },
          { name: "payeeCategory", type: "uint16" },
          { name: "payees", type: "address[]" },
          { name: "amount", type: "uint128" },
          { name: "perClaimCap", type: "uint128" },
          { name: "guardianThreshold", type: "uint128" },
          { name: "expiry", type: "uint64" },
          { name: "sealCommit", type: "bytes32" },
          { name: "copOverride", type: "bytes32" },
        ],
      },
      {
        name: "a",
        type: "tuple",
        components: [
          { name: "from", type: "address" },
          { name: "to", type: "address" },
          { name: "value", type: "uint256" },
          { name: "validAfter", type: "uint256" },
          { name: "validBefore", type: "uint256" },
          { name: "nonce", type: "bytes32" },
          { name: "v", type: "uint8" },
          { name: "r", type: "bytes32" },
          { name: "s", type: "bytes32" },
        ],
      },
    ],
    outputs: [{ name: "id", type: "uint256" }],
  },
  {
    type: "function",
    name: "claim",
    stateMutability: "nonpayable",
    inputs: [
      { name: "id", type: "uint256" },
      { name: "amount", type: "uint128" },
      { name: "invoiceRefHash", type: "bytes32" },
    ],
    outputs: [{ name: "claimId", type: "uint256" }],
  },
  {
    type: "function",
    name: "approve",
    stateMutability: "nonpayable",
    inputs: [{ name: "claimId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "reject",
    stateMutability: "nonpayable",
    inputs: [
      { name: "claimId", type: "uint256" },
      { name: "reasonCode", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "sweep",
    stateMutability: "nonpayable",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "reclaimSealed",
    stateMutability: "nonpayable",
    inputs: [
      { name: "id", type: "uint256" },
      { name: "wotsProof", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "reclaimDigest",
    stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    type: "function",
    name: "nextErrandId",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "nextClaimId",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "totalOpenBalances",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "totalPendingClaims",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "getErrand",
    stateMutability: "view",
    inputs: [{ name: "id", type: "uint256" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "sender", type: "address" },
          { name: "guardian", type: "address" },
          { name: "purpose", type: "bytes32" },
          { name: "payeeCategory", type: "uint16" },
          { name: "balance", type: "uint128" },
          { name: "pendingAmount", type: "uint128" },
          { name: "perClaimCap", type: "uint128" },
          { name: "guardianThreshold", type: "uint128" },
          { name: "expiry", type: "uint64" },
          { name: "sealCommit", type: "bytes32" },
          { name: "sealSpent", type: "bool" },
          { name: "closed", type: "bool" },
          { name: "copOverride", type: "bytes32" },
          { name: "payees", type: "address[]" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "getClaim",
    stateMutability: "view",
    inputs: [{ name: "claimId", type: "uint256" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "errandId", type: "uint256" },
          { name: "payee", type: "address" },
          { name: "amount", type: "uint128" },
          { name: "invoiceRefHash", type: "bytes32" },
          { name: "status", type: "uint8" },
        ],
      },
    ],
  },
  {
    type: "event",
    name: "ErrandCreated",
    inputs: [
      { name: "id", type: "uint256", indexed: true },
      { name: "sender", type: "address", indexed: true },
      { name: "purpose", type: "bytes32", indexed: true },
      { name: "amount", type: "uint128", indexed: false },
      { name: "expiry", type: "uint64", indexed: false },
      { name: "sealCommit", type: "bytes32", indexed: false },
      { name: "guardian", type: "address", indexed: false },
      { name: "payeeCategory", type: "uint16", indexed: false },
      { name: "perClaimCap", type: "uint128", indexed: false },
      { name: "guardianThreshold", type: "uint128", indexed: false },
      { name: "copOverride", type: "bytes32", indexed: false },
      { name: "payees", type: "address[]", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ClaimSubmitted",
    inputs: [
      { name: "claimId", type: "uint256", indexed: true },
      { name: "id", type: "uint256", indexed: true },
      { name: "payee", type: "address", indexed: true },
      { name: "amount", type: "uint128", indexed: false },
      { name: "invoiceRefHash", type: "bytes32", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ClaimSettled",
    inputs: [
      { name: "claimId", type: "uint256", indexed: true },
      { name: "payee", type: "address", indexed: true },
      { name: "amount", type: "uint128", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ClaimRefused",
    inputs: [
      { name: "claimId", type: "uint256", indexed: true },
      { name: "reasonCode", type: "bytes32", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ErrandSwept",
    inputs: [
      { name: "id", type: "uint256", indexed: true },
      { name: "amount", type: "uint128", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ErrandReclaimed",
    inputs: [
      { name: "id", type: "uint256", indexed: true },
      { name: "amount", type: "uint128", indexed: false },
      { name: "pqSealed", type: "bool", indexed: false },
    ],
  },
] as const;

export const TUSD8_ABI = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "allowance",
    stateMutability: "view",
    inputs: [
      { name: "owner", type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    type: "function",
    name: "authorizationState",
    stateMutability: "view",
    inputs: [
      { name: "authorizer", type: "address" },
      { name: "nonce", type: "bytes32" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "DOMAIN_SEPARATOR",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "bytes32" }],
  },
] as const;

export const AGENT_POLICY_ABI = [
  {
    type: "function",
    name: "registerSession",
    stateMutability: "nonpayable",
    inputs: [
      { name: "agentKey", type: "address" },
      { name: "x402BudgetCap", type: "uint128" },
      { name: "expiry", type: "uint64" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "acceptSession",
    stateMutability: "nonpayable",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [],
  },
  {
    type: "function",
    name: "pendingSessions",
    stateMutability: "view",
    inputs: [{ name: "agentKey", type: "address" }],
    outputs: [
      { name: "owner", type: "address" },
      { name: "x402BudgetCap", type: "uint128" },
      { name: "expiry", type: "uint64" },
    ],
  },
  {
    type: "function",
    name: "revokeSession",
    stateMutability: "nonpayable",
    inputs: [{ name: "agentKey", type: "address" }],
    outputs: [],
  },
  {
    type: "function",
    name: "draftErrand",
    stateMutability: "nonpayable",
    inputs: [
      { name: "draftHash", type: "bytes32" },
      { name: "purposeLabel", type: "string" },
    ],
    outputs: [{ name: "", type: "uint32" }],
  },
  {
    type: "function",
    name: "sessions",
    stateMutability: "view",
    inputs: [{ name: "agentKey", type: "address" }],
    outputs: [
      { name: "owner", type: "address" },
      { name: "x402BudgetCap", type: "uint128" },
      { name: "x402Spent", type: "uint128" },
      { name: "expiry", type: "uint64" },
      { name: "revoked", type: "bool" },
      { name: "draftCount", type: "uint32" },
    ],
  },
] as const;

export const PASSKEY_FACTORY_ABI = [
  {
    type: "function",
    name: "createAccount",
    stateMutability: "nonpayable",
    inputs: [
      { name: "qx", type: "bytes32" },
      { name: "qy", type: "bytes32" },
      { name: "salt", type: "bytes32" },
    ],
    outputs: [{ name: "account", type: "address" }],
  },
  {
    type: "function",
    name: "getAddress",
    stateMutability: "view",
    inputs: [
      { name: "qx", type: "bytes32" },
      { name: "qy", type: "bytes32" },
      { name: "salt", type: "bytes32" },
    ],
    outputs: [{ name: "", type: "address" }],
  },
] as const;

export const PASSKEY_ACCOUNT_ABI = [
  {
    type: "function",
    name: "computePasskeyChallenge",
    stateMutability: "view",
    inputs: [
      { name: "dest", type: "address" },
      { name: "value", type: "uint256" },
      { name: "data", type: "bytes" },
    ],
    outputs: [{ name: "", type: "bytes32" }],
  },
  {
    type: "function",
    name: "executeWithPasskey",
    stateMutability: "nonpayable",
    inputs: [
      { name: "dest", type: "address" },
      { name: "value", type: "uint256" },
      { name: "data", type: "bytes" },
      { name: "signature", type: "bytes" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "replayNonce",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;
