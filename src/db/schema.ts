import {
  bigint,
  boolean,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const errands = pgTable("errands", {
  id: bigint("id", { mode: "number" }).primaryKey(),
  chainId: integer("chain_id").notNull(),
  sender: text("sender").notNull(),
  guardian: text("guardian").notNull(),
  purposeHash: text("purpose_hash").notNull(),
  purposeLabel: text("purpose_label").notNull(),
  payeeCategory: integer("payee_category").notNull(),
  payees: jsonb("payees").$type<string[]>().notNull(),
  initialAmount: text("initial_amount").notNull(),
  balance: text("balance").notNull(),
  pendingAmount: text("pending_amount").notNull(),
  perClaimCap: text("per_claim_cap").notNull(),
  guardianThreshold: text("guardian_threshold").notNull(),
  expiry: bigint("expiry", { mode: "number" }).notNull(),
  sealCommit: text("seal_commit").notNull(),
  sealSpent: boolean("seal_spent").notNull().default(false),
  closed: boolean("closed").notNull().default(false),
  copOverrideHash: text("cop_override_hash").notNull(),
  status: text("status").notNull(), // open | pending | exhausted | swept | reclaimed
  txHash: text("tx_hash").notNull(),
  blockNumber: bigint("block_number", { mode: "number" }).notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const claims = pgTable("claims", {
  claimId: bigint("claim_id", { mode: "number" }).primaryKey(),
  errandId: bigint("errand_id", { mode: "number" }).notNull(),
  payee: text("payee").notNull(),
  amount: text("amount").notNull(),
  invoiceRefHash: text("invoice_ref_hash").notNull(),
  invoiceRefPlain: text("invoice_ref_plain"),
  status: text("status").notNull(), // Pending | Settled | Rejected
  reasonCode: text("reason_code"),
  txHash: text("tx_hash").notNull(),
  blockNumber: bigint("block_number", { mode: "number" }).notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const payees = pgTable("payees", {
  address: text("address").primaryKey(),
  legalName: text("legal_name").notNull(),
  category: integer("category").notNull(),
  attestationHash: text("attestation_hash").notNull(),
  status: text("status").notNull(), // Active | Suspended
  copAliases: jsonb("cop_aliases").$type<string[]>().notNull().default([]),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const drafts = pgTable("drafts", {
  draftId: text("draft_id").primaryKey(),
  author: text("author").notNull(), // user | agent
  paramsJson: jsonb("params_json").notNull(),
  citations: jsonb("citations").$type<string[]>().notNull().default([]),
  diffText: text("diff_text").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const auditLog = pgTable("audit_log", {
  id: text("id").primaryKey(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  subject: text("subject").notNull(),
  payloadHash: text("payload_hash").notNull(),
  metadata: jsonb("metadata"),
  ts: timestamp("ts").defaultNow().notNull(),
});

export const indexerState = pgTable("indexer_state", {
  key: text("key").primaryKey(),
  lastBlock: bigint("last_block", { mode: "number" }).notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const relayerNonces = pgTable("relayer_nonces", {
  nonceKey: text("nonce_key").primaryKey(),
  txHash: text("tx_hash").notNull(),
  status: text("status").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const siweChallenges = pgTable("siwe_challenges", {
  nonce: text("nonce").primaryKey(),
  address: text("address").notNull(),
  message: text("message").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  consumedAt: timestamp("consumed_at"),
});

export const userSessions = pgTable("user_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  address: text("address").notNull(),
  chainId: integer("chain_id").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  revokedAt: timestamp("revoked_at"),
});

export const apiRateLimits = pgTable("api_rate_limits", {
  key: text("key").primaryKey(),
  windowStartedAt: timestamp("window_started_at").notNull(),
  requestCount: integer("request_count").notNull(),
});
