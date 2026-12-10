import { NextResponse } from "next/server";
import {
  getAppOrigin,
  isSameOriginRequest,
  revokeWalletSession,
  sessionCookieName,
} from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const origin = getAppOrigin();
  if (!origin || !isSameOriginRequest(req, origin)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  await revokeWalletSession(req);
  const response = NextResponse.json({ authenticated: false }, { headers: { "Cache-Control": "no-store" } });
  response.cookies.set(sessionCookieName(), "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  });
  return response;
}
