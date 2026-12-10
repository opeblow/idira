import { NextResponse } from "next/server";
import { createSiweMessage, generateSiweNonce } from "viem/siwe";
import { z } from "zod";
import { hasDatabase } from "@/db";
import {
  AUTH_CHAIN_ID,
  SIWE_CHALLENGE_MAX_AGE_MS,
  getAppOrigin,
  isSameOriginRequest,
  saveSiweChallenge,
} from "@/lib/auth";
import { addressSchema } from "@/lib/schemas";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const requestSchema = z.object({
  address: addressSchema,
  chainId: z.number().int().positive(),
});

export async function POST(req: Request) {
  const origin = getAppOrigin();
  if (!origin) {
    return NextResponse.json({ error: "APP_ORIGIN must be configured." }, { status: 503 });
  }
  if (!isSameOriginRequest(req, origin)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }
  if (!hasDatabase()) {
    return NextResponse.json({ error: "Wallet sign-in is unavailable until DATABASE_URL is configured." }, { status: 503 });
  }

  const parsed = requestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid wallet sign-in request." }, { status: 400 });
  }
  if (parsed.data.chainId !== AUTH_CHAIN_ID) {
    return NextResponse.json({ error: `Switch your wallet to chain ${AUTH_CHAIN_ID} to sign in.` }, { status: 400 });
  }

  try {
    const rate = await checkRateLimit(`siwe-nonce:${parsed.data.address.toLowerCase()}`, 12, 15 * 60);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many sign-in attempts. Wait a few minutes and try again." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }
  } catch {
    return NextResponse.json({ error: "Wallet sign-in storage is unavailable." }, { status: 503 });
  }

  try {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SIWE_CHALLENGE_MAX_AGE_MS);
    const nonce = generateSiweNonce();
    const appUrl = new URL(origin);
    const message = createSiweMessage({
      domain: appUrl.host,
      address: parsed.data.address as `0x${string}`,
      statement: "Sign in to Idira. This request will not move funds.",
      uri: origin,
      version: "1",
      chainId: AUTH_CHAIN_ID,
      nonce,
      issuedAt: now,
      expirationTime: expiresAt,
      scheme: appUrl.protocol.slice(0, -1),
    });

    await saveSiweChallenge({
      nonce,
      address: parsed.data.address,
      message,
      expiresAt,
    });

    return NextResponse.json(
      { message, expiresAt: expiresAt.toISOString() },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json({ error: "Could not create a sign-in challenge." }, { status: 503 });
  }
}
