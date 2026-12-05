import { NextResponse } from "next/server";
import { formatTusd8, shortenHash } from "@/lib/format";
import { getErrandById, listClaimsForErrand } from "@/lib/indexer";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const numericId = Number(id);
  const errand = Number.isInteger(numericId) ? await getErrandById(numericId) : null;
  const claims = errand ? await listClaimsForErrand(numericId) : [];
  const settled = claims
    .filter((c) => c.status === "Settled")
    .reduce((acc, c) => acc + BigInt(c.amount), 0n);

  const title = errand
    ? `Errand #${String(errand.id).padStart(4, "0")} · ${errand.purposeLabel}`
    : `Idira Proof of Errand #${id}`;
  const headline = errand
    ? `${formatTusd8(settled)} delivered`
    : "Purpose-bound remittance receipt";
  const sub = errand
    ? `${formatTusd8(errand.balance)} remaining · Seal ${
        errand.sealSpent ? "USED · RECLAIMED" : "QUANTUM-SEALED"
      }`
    : `Aevum Testnet (Chain 44005) · ${shortenHash("0x456569838f1d43009A91ebA4263147Afd7233483")}`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#F7F5EF" />
  <rect x="48" y="48" width="1104" height="534" rx="16" fill="#0F100D" stroke="#2A2C27" stroke-width="2" />
  <circle cx="1020" cy="175" r="78" fill="#B9482A" />
  <circle cx="1020" cy="175" r="64" fill="none" stroke="#F7F5EF" stroke-width="2" stroke-dasharray="6 6" />
  <text x="1020" y="182" text-anchor="middle" fill="#F7F5EF" font-family="monospace" font-size="18" font-weight="700">WOTS+</text>
  <text x="96" y="130" fill="#D9D5C9" font-family="monospace" font-size="18" letter-spacing="3">${title.toUpperCase()}</text>
  <text x="96" y="255" fill="#F3F0E7" font-family="Georgia, serif" font-style="italic" font-size="56">${headline}</text>
  <text x="96" y="330" fill="#7DB89C" font-family="sans-serif" font-size="26">${sub}</text>
  <line x1="96" y1="430" x2="1104" y2="430" stroke="#2A2C27" stroke-width="2" />
  <text x="96" y="495" fill="#F3F0E7" font-family="sans-serif" font-size="28" font-weight="600">Idira · Money that knows why.</text>
  <text x="96" y="535" fill="#D9D5C9" font-family="monospace" font-size="18">Proof of Errand · Aevum Testnet (44005) · tUSD8</text>
</svg>`;

  return new NextResponse(svg, {
    headers: {
      "content-type": "image/svg+xml; charset=utf-8",
      "cache-control": "public, max-age=60",
    },
  });
}
