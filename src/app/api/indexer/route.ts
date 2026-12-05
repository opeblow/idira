import { NextResponse } from "next/server";
import {
  getLedgerStats,
  listAuditLogs,
  listClaimsForErrand,
  listErrands,
  listPayees,
  syncEventsOnDemand,
} from "@/lib/indexer";

export const dynamic = "force-dynamic";

async function handleSync() {
  try {
    const sync = await syncEventsOnDemand();
    const [errands, claims, payees, audit, stats] = await Promise.all([
      listErrands(),
      listClaimsForErrand(),
      listPayees(),
      listAuditLogs(40),
      getLedgerStats(),
    ]);
    return NextResponse.json({
      sync,
      stats,
      errands,
      claims,
      payees,
      audit,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Indexer sync failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET() {
  return handleSync();
}

export async function POST() {
  return handleSync();
}
