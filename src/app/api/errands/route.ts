import { NextResponse } from "next/server";
import { listClaimsForErrand, listErrands, listPayees, syncEventsOnDemand } from "@/lib/indexer";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const sync = await syncEventsOnDemand().catch(() => ({
      synced: false,
      deployed: false,
      lastBlock: 0,
      latestBlock: 0,
      eventsProcessed: 0,
    }));
    const [errands, claims, payees] = await Promise.all([
      listErrands(),
      listClaimsForErrand(),
      listPayees(),
    ]);
    return NextResponse.json({ sync, errands, claims, payees });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load errands" },
      { status: 500 }
    );
  }
}
