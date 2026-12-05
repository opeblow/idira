import { NextResponse } from "next/server";
import { keccak256, stringToBytes } from "viem";
import {
  AEVUM_CHAIN_ID,
  TUSD8_ADDRESS,
  getRelayerWalletClient,
} from "@/lib/chain";
import { runConfirmationOfPayee } from "@/lib/cop";
import { listPayees, recordAudit, syncEventsOnDemand } from "@/lib/indexer";
import { copVerifyRequestSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

const COP_PRICE_ATOMIC = "10000"; // 0.01 tUSD8 per lookup

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = copVerifyRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid CoP request", issues: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const url = new URL(req.url);
    const enforceX402 =
      url.searchParams.get("x402") === "1" ||
      req.headers.get("x-require-x402") === "true";

    const paymentHeader =
      req.headers.get("x-payment") || req.headers.get("payment-signature");

    let x402Settlement: {
      paid: boolean;
      txHash?: string;
      facilitator?: string;
      scheme?: string;
    } = { paid: false };

    if (enforceX402 && !paymentHeader) {
      const payTo =
        process.env.X402_PAY_TO_ADDRESS ||
        getRelayerWalletClient()?.account.address ||
        "0x000000000000000000000000000000000000dEaD";

      const challenge = {
        x402Version: 1,
        accepts: [
          {
            scheme: "exact",
            network: `eip155:${AEVUM_CHAIN_ID}`,
            maxAmountRequired: COP_PRICE_ATOMIC,
            resource: `${url.origin}/api/cop/verify`,
            description: "Idira Confirmation of Payee (CoP) verification lookup",
            mimeType: "application/json",
            payTo,
            maxTimeoutSeconds: 300,
            asset: TUSD8_ADDRESS,
            extra: {
              name: "tUSD8",
              version: "2",
            },
          },
        ],
      };

      const encoded = Buffer.from(JSON.stringify(challenge)).toString("base64");
      return NextResponse.json(
        {
          error: "Payment Required",
          x402: challenge,
        },
        {
          status: 402,
          headers: {
            "PAYMENT-REQUIRED": encoded,
            "X-Payment-Required": encoded,
          },
        }
      );
    }

    if (paymentHeader) {
      const facilitatorUrl =
        process.env.X402_FACILITATOR_URL ?? "https://x402.qday.info";
      try {
        const res = await fetch(`${facilitatorUrl}/settle`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            paymentPayload: paymentHeader,
            network: `eip155:${AEVUM_CHAIN_ID}`,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { txHash?: string; transaction?: string };
          x402Settlement = {
            paid: true,
            txHash: data.txHash ?? data.transaction,
            facilitator: facilitatorUrl,
            scheme: "exact",
          };
        } else {
          return NextResponse.json(
            {
              error: `x402 facilitator rejected payment (${res.status})`,
              facilitator: facilitatorUrl,
            },
            { status: 402 }
          );
        }
      } catch (err) {
        return NextResponse.json(
          {
            error:
              err instanceof Error
                ? `x402 facilitator unreachable: ${err.message}`
                : "x402 facilitator unreachable",
          },
          { status: 502 }
        );
      }
    }

    await syncEventsOnDemand().catch(() => null);
    const candidates = await listPayees();
    const result = runConfirmationOfPayee(
      parsed.data.payeeName,
      candidates,
      parsed.data.category
    );

    if (result.verdict === "None") {
      await recordAudit({
        id: `cop-none-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
        actor: "CoP-API",
        action: "COP_REFUSED",
        subject: parsed.data.payeeName,
        payloadHash: keccak256(stringToBytes(parsed.data.payeeName)),
        metadata: { score: result.score, category: parsed.data.category },
      });
    }

    return NextResponse.json({
      ok: true,
      result,
      x402: x402Settlement,
      registryAnchored: candidates.some((c) => c.onChain),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "CoP check failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
