import { NextResponse } from "next/server";
import { getWalletSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getWalletSession(req);
  return NextResponse.json(
    session
      ? { authenticated: true, address: session.address, chainId: session.chainId, expiresAt: session.expiresAt.toISOString() }
      : { authenticated: false },
    { headers: { "Cache-Control": "no-store" } }
  );
}
