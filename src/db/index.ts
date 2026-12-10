import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

let cachedDb: ReturnType<typeof drizzle<typeof schema>> | null = null;
let schemaInitialized = false;

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function getDb() {
  if (!hasDatabase()) return null;
  if (!cachedDb) {
    const sql = neon(process.env.DATABASE_URL!);
    cachedDb = drizzle(sql, { schema });
  }
  return cachedDb;
}

/**
 * Ensures PostgreSQL tables exist when running against a fresh Neon DB
 * without requiring a separate migration step on first serverless cold start.
 */
export async function ensureDbSchema(): Promise<void> {
  if (!hasDatabase() || schemaInitialized) return;
  const sql = neon(process.env.DATABASE_URL!);
  await sql`
    CREATE TABLE IF NOT EXISTS errands (
      id BIGINT PRIMARY KEY,
      chain_id INTEGER NOT NULL,
      sender TEXT NOT NULL,
      guardian TEXT NOT NULL,
      purpose_hash TEXT NOT NULL,
      purpose_label TEXT NOT NULL,
      payee_category INTEGER NOT NULL,
      payees JSONB NOT NULL,
      initial_amount TEXT NOT NULL,
      balance TEXT NOT NULL,
      pending_amount TEXT NOT NULL,
      per_claim_cap TEXT NOT NULL,
      guardian_threshold TEXT NOT NULL,
      expiry BIGINT NOT NULL,
      seal_commit TEXT NOT NULL,
      seal_spent BOOLEAN NOT NULL DEFAULT FALSE,
      closed BOOLEAN NOT NULL DEFAULT FALSE,
      cop_override_hash TEXT NOT NULL,
      status TEXT NOT NULL,
      tx_hash TEXT NOT NULL,
      block_number BIGINT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS claims (
      claim_id BIGINT PRIMARY KEY,
      errand_id BIGINT NOT NULL,
      payee TEXT NOT NULL,
      amount TEXT NOT NULL,
      invoice_ref_hash TEXT NOT NULL,
      invoice_ref_plain TEXT,
      status TEXT NOT NULL,
      reason_code TEXT,
      tx_hash TEXT NOT NULL,
      block_number BIGINT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS payees (
      address TEXT PRIMARY KEY,
      legal_name TEXT NOT NULL,
      category INTEGER NOT NULL,
      attestation_hash TEXT NOT NULL,
      status TEXT NOT NULL,
      cop_aliases JSONB NOT NULL DEFAULT '[]'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS drafts (
      draft_id TEXT PRIMARY KEY,
      author TEXT NOT NULL,
      params_json JSONB NOT NULL,
      citations JSONB NOT NULL DEFAULT '[]'::jsonb,
      diff_text TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      subject TEXT NOT NULL,
      payload_hash TEXT NOT NULL,
      metadata JSONB,
      ts TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS indexer_state (
      key TEXT PRIMARY KEY,
      last_block BIGINT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS relayer_nonces (
      nonce_key TEXT PRIMARY KEY,
      tx_hash TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS siwe_challenges (
      nonce TEXT PRIMARY KEY,
      address TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      consumed_at TIMESTAMPTZ
    );
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS siwe_challenges_address_created_idx
    ON siwe_challenges (address, created_at DESC);
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS user_sessions (
      token_hash TEXT PRIMARY KEY,
      address TEXT NOT NULL,
      chain_id INTEGER NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ
    );
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS user_sessions_address_idx
    ON user_sessions (address);
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS api_rate_limits (
      key TEXT PRIMARY KEY,
      window_started_at TIMESTAMPTZ NOT NULL,
      request_count INTEGER NOT NULL
    );
  `;
  schemaInitialized = true;
}
