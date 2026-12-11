import { NextResponse } from "next/server";
import { getWalletSession, isWalletAuthEnabled } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const authEnabled = isWalletAuthEnabled();
  const session = authEnabled ? await getWalletSession(req) : null;
  return NextResponse.json(
    session
      ? {
          authEnabled,
          authenticated: true,
          address: session.address,
          chainId: session.chainId,
          expiresAt: session.expiresAt.toISOString(),
        }
      : { authEnabled, authenticated: false },
    { headers: { "Cache-Control": "no-store" } }
  );
}
