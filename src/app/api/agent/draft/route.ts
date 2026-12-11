import { NextResponse } from "next/server";
import { clientKey, rateLimit } from "@/lib/rateLimit";
import { createPublicClient, createWalletClient, http, keccak256, stringToBytes, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { AGENT_POLICY_ABI } from "@/lib/abis";
import { z } from "zod";
import {
  AEVUM_RPC_URL,
  aevumTestnet,
  areContractsDeployed,
  getContractAddresses,
} from "@/lib/chain";
import { runConfirmationOfPayee } from "@/lib/cop";
import { listPayees, saveAgentDraft } from "@/lib/indexer";
import { agentDraftRequestSchema } from "@/lib/schemas";
import { getAppOrigin, getWalletSession, isSameOriginRequest, isWalletAuthEnabled } from "@/lib/auth";
import { checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

interface ProposedDraft {
  purposeKey: "SCHOOL_FEES" | "MEDICATION" | "CLINIC_CARE" | "RENT";
  payeeName: string;
  payeeAddress: string | null;
  copVerdict: string;
  copScore: number;
  amountTusd8: string;
  perClaimCapTusd8: string;
  guardianThresholdTusd8: string;
  expiryDays: number;
  citation: string;
  plainEnglishDiff: string;
}

const modelDraftSchema = z.object({
  purposeKey: z.enum(["SCHOOL_FEES", "MEDICATION", "CLINIC_CARE", "RENT"]),
  payeeName: z.string().trim().min(1).max(160),
  amountTusd8: z.string().regex(/^\d+(?:\.\d{1,2})?$/),
  perClaimCapTusd8: z.string().regex(/^\d+(?:\.\d{1,2})?$/),
  guardianThresholdTusd8: z.string().regex(/^\d+(?:\.\d{1,2})?$/),
  expiryDays: z.number().int().min(1).max(365),
  citation: z.string().trim().min(1).max(500),
  plainEnglishDiff: z.string().trim().min(1).max(1200),
});

const PURPOSE_CATEGORY = {
  SCHOOL_FEES: 1,
  CLINIC_CARE: 2,
  MEDICATION: 3,
  RENT: 4,
} as const;

function validateModelDrafts(
  value: unknown,
  candidates: Awaited<ReturnType<typeof listPayees>>
): ProposedDraft[] | null {
  const parsed = z.array(modelDraftSchema).min(1).max(4).safeParse(value);
  if (!parsed.success) return null;

  const normalized = parsed.data.map((draft): ProposedDraft | null => {
    const amount = Number(draft.amountTusd8);
    const cap = Number(draft.perClaimCapTusd8);
    const threshold = Number(draft.guardianThresholdTusd8);
    const payee = candidates.find(
      (candidate) =>
        candidate.onChain &&
        candidate.status === "Active" &&
        candidate.category === PURPOSE_CATEGORY[draft.purposeKey] &&
        candidate.legalName.trim().toLowerCase() === draft.payeeName.toLowerCase()
    );

    // Model output is a proposal only. Keep it within the testnet demo policy and
    // bind its recipient to an active payee from the registry supplied to the model.
    if (
      !payee ||
      !Number.isFinite(amount) ||
      !Number.isFinite(cap) ||
      !Number.isFinite(threshold) ||
      amount <= 0 ||
      amount > 5 ||
      cap <= 0 ||
      cap > amount ||
      threshold < 0 ||
      threshold > amount
    ) {
      return null;
    }

    return {
      ...draft,
      payeeName: payee.legalName,
      payeeAddress: payee.address,
      copVerdict: "Match",
      copScore: 1,
    };
  });

  return normalized.every((draft): draft is ProposedDraft => draft !== null)
    ? normalized
    : null;
}

function buildHeuristicDrafts(
  prompt: string,
  candidates: Awaited<ReturnType<typeof listPayees>>
): ProposedDraft[] {
  const drafts: ProposedDraft[] = [];
  const lower = prompt.toLowerCase();

  if (lower.includes("fee") || lower.includes("school") || lower.includes("greenfield")) {
    const cop = runConfirmationOfPayee("Greenfield College Ltd", candidates, 1);
    drafts.push({
      purposeKey: "SCHOOL_FEES",
      payeeName: cop.matchedPayee?.legalName ?? "Greenfield College Ltd",
      payeeAddress: cop.matchedPayee?.address ?? null,
      copVerdict: cop.verdict,
      copScore: cop.score,
      amountTusd8: "4.20",
      perClaimCapTusd8: "4.00",
      guardianThresholdTusd8: "2.00",
      expiryDays: 90,
      citation: `Matched instruction "${prompt.slice(0, 72)}" -> School fees (category 1)`,
      plainEnglishDiff:
        "+ Create Errand (SCHOOL_FEES): 4.20 tUSD8 locked for Greenfield College Ltd; claims > 2.00 tUSD8 require Mama Tunde passkey approval; unspent funds auto-return in 90 days.",
    });
  }

  if (
    lower.includes("inhaler") ||
    lower.includes("pharm") ||
    lower.includes("med") ||
    lower.includes("drug")
  ) {
    const cop = runConfirmationOfPayee("Ikorodu Community Pharmacy Ltd", candidates, 3);
    const amtMatch = prompt.match(/\$?\s*(\d+(?:\.\d{1,2})?)/);
    const amt = amtMatch ? amtMatch[1] : "1.50";
    drafts.push({
      purposeKey: "MEDICATION",
      payeeName: cop.matchedPayee?.legalName ?? "Ikorodu Community Pharmacy Ltd",
      payeeAddress: cop.matchedPayee?.address ?? null,
      copVerdict: cop.verdict,
      copScore: cop.score,
      amountTusd8: amt,
      perClaimCapTusd8: amt,
      guardianThresholdTusd8: "1.00",
      expiryDays: 30,
      citation: `Matched instruction "${prompt.slice(0, 72)}" -> Medication cap (category 3)`,
      plainEnglishDiff: `+ Create Errand (MEDICATION): ${amt} tUSD8 locked for verified pharmacies in Ikorodu; claims > 1.00 tUSD8 require guardian approval; expires in 30 days.`,
    });
  }

  if (drafts.length === 0) {
    const cop = runConfirmationOfPayee("St. Nicholas Clinic Lagos", candidates, 2);
    drafts.push({
      purposeKey: "CLINIC_CARE",
      payeeName: cop.matchedPayee?.legalName ?? "St. Nicholas Clinic Lagos",
      payeeAddress: cop.matchedPayee?.address ?? null,
      copVerdict: cop.verdict,
      copScore: cop.score,
      amountTusd8: "3.00",
      perClaimCapTusd8: "3.00",
      guardianThresholdTusd8: "1.50",
      expiryDays: 45,
      citation: `Default clinic draft from prompt "${prompt.slice(0, 64)}"`,
      plainEnglishDiff:
        "+ Create Errand (CLINIC_CARE): 3.00 tUSD8 locked for St. Nicholas Clinic Lagos; claims > 1.50 tUSD8 require guardian approval; expires in 45 days.",
    });
  }

  return drafts;
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = agentDraftRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid agent request", issues: parsed.error.flatten() },
        { status: 400 }
      );
    }

    // With a database configured, drafting requires a signed-in wallet and a shared
    // Postgres limit. Without one, the in-memory per-IP limits below still apply.
    let sessionAddress: string | null = null;
    if (isWalletAuthEnabled()) {
      const origin = getAppOrigin();
      if (!origin || !isSameOriginRequest(req, origin)) {
        return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
      }
      const session = await getWalletSession(req);
      if (!session) {
        return NextResponse.json({ error: "Sign in with your wallet to create and save Errand drafts." }, { status: 401 });
      }
      if (parsed.data.sender && parsed.data.sender.toLowerCase() !== session.address) {
        return NextResponse.json({ error: "Draft sender must match the signed-in wallet." }, { status: 403 });
      }
      const rate = await checkRateLimit(`agent:${session.address}`, 20, 60 * 60);
      if (!rate.allowed) {
        return NextResponse.json(
          { error: "Draft limit reached. Try again later." },
          { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } }
        );
      }
      sessionAddress = session.address;
    }

    const candidates = await listPayees();
    let proposed = buildHeuristicDrafts(parsed.data.prompt, candidates);
    let modelUsed = "deterministic-policy-planner";

    const ip = clientKey(req);
    // Over the limit, fall back to the deterministic planner instead of spending Gemini quota.
    const apiKey =
      rateLimit(`agent-llm:${ip}`, 20, 10 * 60_000) === 0 ? process.env.GEMINI_API_KEY : undefined;
    if (apiKey) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
            apiKey
          )}`,
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  role: "user",
                  parts: [
                    {
                      text:
                        "You are Idira's Errand Agent. You can ONLY propose Errand drafts; you CANNOT fund, release, or reclaim money. " +
                        "Given the user's request and the verified payee registry list, return JSON array `drafts` with objects containing: " +
                        "purposeKey (SCHOOL_FEES | MEDICATION | CLINIC_CARE | RENT), payeeName, amountTusd8 (string, scaled for testnet <= 5.00), perClaimCapTusd8, guardianThresholdTusd8, expiryDays (int), citation, plainEnglishDiff.\n\n" +
                        `Verified payees:\n${candidates
                          .map((c) => `- ${c.legalName} (category ${c.category}, ${c.address})`)
                          .join("\n")}\n\nUser instruction: ${parsed.data.prompt}`,
                    },
                  ],
                },
              ],
              generationConfig: {
                responseMimeType: "application/json",
                temperature: 0.2,
              },
            }),
          }
        );

        if (resp.ok) {
          const data = (await resp.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (raw) {
            const parsedJson = JSON.parse(raw) as { drafts?: unknown };
            const safeDrafts = validateModelDrafts(parsedJson.drafts, candidates);
            if (safeDrafts) {
              proposed = safeDrafts;
              modelUsed = "gemini-2.5-flash";
            }
          }
        }
      } catch {
        // Use heuristic planner seamlessly
      }
    }

    const draftId = `draft-${Date.now()}`;
    const draftHash = keccak256(stringToBytes(JSON.stringify(proposed)));
    const diffText = proposed.map((d) => d.plainEnglishDiff).join("\n");

    await saveAgentDraft({
      draftId,
      author: sessionAddress ? `agent:${sessionAddress}` : "agent",
      paramsJson: proposed,
      citations: proposed.map((d) => d.citation),
      diffText,
    });

    // Optionally record draft on-chain via scoped AGENT_SESSION_PRIVATE_KEY (draftErrand only!)
    let onChainDraftTx: string | null = null;
    const agentPk = process.env.AGENT_SESSION_PRIVATE_KEY as Hex | undefined;
    const addrs = getContractAddresses();
    if (
      agentPk &&
      agentPk.startsWith("0x") &&
      // Each on-chain draft costs the agent key gas, so cap it per client.
      rateLimit(`agent-tx:${ip}`, 5, 10 * 60_000) === 0 &&
      areContractsDeployed() &&
      addrs.agentPolicy !== "0x0000000000000000000000000000000000000000"
    ) {
      try {
        const account = privateKeyToAccount(agentPk);
        const pub = createPublicClient({
          chain: aevumTestnet,
          transport: http(AEVUM_RPC_URL),
        });
        const wallet = createWalletClient({
          account,
          chain: aevumTestnet,
          transport: http(AEVUM_RPC_URL),
        });
        const gasPrice = await pub.getGasPrice();
        onChainDraftTx = await wallet.writeContract({
          address: addrs.agentPolicy,
          abi: AGENT_POLICY_ABI,
          functionName: "draftErrand",
          type: "legacy",
          gasPrice,
          args: [draftHash, proposed[0]?.purposeKey ?? "SCHOOL_FEES"],
        });
      } catch {
        // Session may not be registered for current user; off-chain draft still returned cleanly
      }
    }

    return NextResponse.json({
      ok: true,
      draftId,
      draftHash,
      modelUsed,
      onChainDraftTx,
      canExecuteMoneyMovement: false,
      drafts: proposed,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Agent draft failed" },
      { status: 500 }
    );
  }
}
