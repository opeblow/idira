import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import { ensureDbSchema, getDb, hasDatabase } from "@/db";
import { apiRateLimits, siweChallenges, userSessions } from "@/db/schema";

export const AUTH_CHAIN_ID = Number(process.env.NEXT_PUBLIC_AEVUM_CHAIN_ID ?? "44005");
export const SESSION_MAX_AGE_SECONDS = 12 * 60 * 60;
export const SIWE_CHALLENGE_MAX_AGE_MS = 5 * 60 * 1000;

export interface WalletSession {
  address: string;
  chainId: number;
  expiresAt: Date;
}

export function getAppOrigin(): string | null {
  const configured = process.env.APP_ORIGIN;
  if (!configured && process.env.NODE_ENV === "production") return null;
  const value = configured ?? "http://localhost:3000";
  try {
    const url = new URL(value);
    if (url.pathname !== "/" || url.search || url.hash) return null;
    if (process.env.NODE_ENV === "production" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

/**
 * Wallet sign-in is enforced whenever its storage (DATABASE_URL) and origin are configured.
 * Without a database, routes fall back to per-IP in-memory limits so local demos keep working.
 */
export function isWalletAuthEnabled(): boolean {
  return hasDatabase() && Boolean(getAppOrigin());
}

export function isSameOriginRequest(req: Request, expectedOrigin: string): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).origin === expectedOrigin;
  } catch {
    return false;
  }
}

export function sessionCookieName(): string {
  return process.env.NODE_ENV === "production"
    ? "__Host-idira_session"
    : "idira_session";
}

function getSessionToken(req: Request): string | null {
  const cookieHeader = req.headers.get("cookie");
  if (!cookieHeader) return null;
  const prefix = `${sessionCookieName()}=`;
  const cookie = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix));
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie.slice(prefix.length)) || null;
  } catch {
    return null;
  }
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function getWalletSession(req: Request): Promise<WalletSession | null> {
  const token = getSessionToken(req);
  if (!token || !hasDatabase()) return null;
  await ensureDbSchema();
  const db = getDb();
  if (!db) return null;
  const now = new Date();
  const rows = await db
    .select({ address: userSessions.address, chainId: userSessions.chainId, expiresAt: userSessions.expiresAt })
    .from(userSessions)
    .where(
      and(
        eq(userSessions.tokenHash, hashToken(token)),
        isNull(userSessions.revokedAt),
        gt(userSessions.expiresAt, now)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function saveSiweChallenge(input: {
  nonce: string;
  address: string;
  message: string;
  expiresAt: Date;
}): Promise<void> {
  await ensureDbSchema();
  const db = getDb();
  if (!db) throw new Error("Database is not configured.");
  const now = new Date();
  await db.delete(siweChallenges).where(lt(siweChallenges.expiresAt, now));
  await db.insert(siweChallenges).values({
    ...input,
    address: input.address.toLowerCase(),
  });
}

export async function getSiweChallenge(nonce: string) {
  await ensureDbSchema();
  const db = getDb();
  if (!db) return null;
  const rows = await db
    .select()
    .from(siweChallenges)
    .where(
      and(
        eq(siweChallenges.nonce, nonce),
        isNull(siweChallenges.consumedAt),
        gt(siweChallenges.expiresAt, new Date())
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function consumeSiweChallenge(nonce: string): Promise<boolean> {
  await ensureDbSchema();
  const db = getDb();
  if (!db) return false;
  const rows = await db
    .update(siweChallenges)
    .set({ consumedAt: new Date() })
    .where(
      and(
        eq(siweChallenges.nonce, nonce),
        isNull(siweChallenges.consumedAt),
        gt(siweChallenges.expiresAt, new Date())
      )
    )
    .returning({ nonce: siweChallenges.nonce });
  return rows.length === 1;
}

export async function createWalletSession(address: string, chainId: number) {
  await ensureDbSchema();
  const db = getDb();
  if (!db) throw new Error("Database is not configured.");

  const token = randomBytes(32).toString("base64url");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000);
  await db.delete(userSessions).where(lt(userSessions.expiresAt, now));
  await db.insert(userSessions).values({
    tokenHash: hashToken(token),
    address: address.toLowerCase(),
    chainId,
    expiresAt,
  });
  return { token, expiresAt };
}

export async function revokeWalletSession(req: Request): Promise<void> {
  const token = getSessionToken(req);
  if (!token || !hasDatabase()) return;
  await ensureDbSchema();
  const db = getDb();
  if (!db) return;
  await db
    .update(userSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(userSessions.tokenHash, hashToken(token)), isNull(userSessions.revokedAt)));
}

export async function cleanupAuthStorage(): Promise<void> {
  if (!hasDatabase()) return;
  await ensureDbSchema();
  const db = getDb();
  if (!db) return;
  const now = new Date();
  const rateLimitCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
  await db.delete(siweChallenges).where(lt(siweChallenges.expiresAt, now));
  await db.delete(userSessions).where(lt(userSessions.expiresAt, now));
  await db.delete(apiRateLimits).where(lt(apiRateLimits.windowStartedAt, rateLimitCutoff));
}
