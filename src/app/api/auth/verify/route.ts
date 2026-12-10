import { NextResponse } from "next/server";
import { parseSiweMessage } from "viem/siwe";
import { z } from "zod";
import { hasDatabase } from "@/db";
import {
  AUTH_CHAIN_ID,
  SESSION_MAX_AGE_SECONDS,
  consumeSiweChallenge,
  createWalletSession,
  getAppOrigin,
  getSiweChallenge,
  isSameOriginRequest,
  sessionCookieName,
} from "@/lib/auth";
import { addressSchema, hexSchema } from "@/lib/schemas";
import { getPublicClient } from "@/lib/chain";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const requestSchema = z.object({
  message: z.string().min(1).max(2048),
  signature: hexSchema,
  address: addressSchema,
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

  const parsedRequest = requestSchema.safeParse(await req.json().catch(() => null));
  if (!parsedRequest.success) {
    return NextResponse.json({ error: "Invalid wallet signature request." }, { status: 400 });
  }

  try {
    const rate = await checkRateLimit(`siwe-verify:${parsedRequest.data.address.toLowerCase()}`, 12, 15 * 60);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Too many signature attempts. Wait a few minutes and try again." },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
      );
    }
  } catch {
    return NextResponse.json({ error: "Wallet sign-in storage is unavailable." }, { status: 503 });
  }

  try {
    let parsedMessage: ReturnType<typeof parseSiweMessage>;
    try {
      parsedMessage = parseSiweMessage(parsedRequest.data.message);
    } catch {
      return NextResponse.json({ error: "Sign-in message is not valid SIWE." }, { status: 400 });
    }
    const address = parsedRequest.data.address.toLowerCase();
    if (
      !parsedMessage.address ||
      parsedMessage.address.toLowerCase() !== address ||
      parsedMessage.chainId !== AUTH_CHAIN_ID ||
      !parsedMessage.nonce
    ) {
      return NextResponse.json({ error: "Sign-in message does not match this wallet or chain." }, { status: 400 });
    }

    const challenge = await getSiweChallenge(parsedMessage.nonce);
    if (!challenge || challenge.address !== address || challenge.message !== parsedRequest.data.message) {
      return NextResponse.json({ error: "Sign-in challenge is invalid, expired, or already used." }, { status: 401 });
    }

    const appUrl = new URL(origin);
    const valid = await getPublicClient().verifySiweMessage({
      address: parsedRequest.data.address as `0x${string}`,
      domain: appUrl.host,
      message: parsedRequest.data.message,
      nonce: challenge.nonce,
      scheme: appUrl.protocol.slice(0, -1),
      signature: parsedRequest.data.signature as `0x${string}`,
    });
    if (!valid) {
      return NextResponse.json({ error: "Wallet signature could not be verified." }, { status: 401 });
    }

    // Consume atomically after verification so a challenge can establish only one session.
    if (!(await consumeSiweChallenge(challenge.nonce))) {
      return NextResponse.json({ error: "Sign-in challenge has already been used." }, { status: 401 });
    }

    const session = await createWalletSession(parsedRequest.data.address, AUTH_CHAIN_ID);
    const response = NextResponse.json(
      {
        authenticated: true,
        address: parsedRequest.data.address,
        expiresAt: session.expiresAt.toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
    response.cookies.set(sessionCookieName(), session.token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: SESSION_MAX_AGE_SECONDS,
      expires: session.expiresAt,
    });
    return response;
  } catch {
    return NextResponse.json({ error: "Could not verify wallet sign-in." }, { status: 503 });
  }
}
