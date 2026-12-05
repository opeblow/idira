import { NextResponse } from "next/server";
import {
  getErrandById,
  listAuditLogs,
  listClaimsForErrand,
  listPayees,
  syncEventsOnDemand,
} from "@/lib/indexer";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const numericId = Number(id);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return NextResponse.json({ error: "Invalid errand id" }, { status: 400 });
    }

    await syncEventsOnDemand().catch(() => null);
    const [errand, claims, payees, audit] = await Promise.all([
      getErrandById(numericId),
      listClaimsForErrand(numericId),
      listPayees(),
      listAuditLogs(60),
    ]);

    if (!errand) {
      return NextResponse.json({ error: "Errand not found" }, { status: 404 });
    }

    const relatedAudit = audit.filter(
      (a) =>
        a.subject === `errand:${numericId}` ||
        a.subject === errand.txHash ||
        claims.some((c) => a.subject === `claim:${c.claimId}`)
    );

    return NextResponse.json({
      errand,
      claims,
      payees,
      audit: relatedAudit,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load errand" },
      { status: 500 }
    );
  }
}
