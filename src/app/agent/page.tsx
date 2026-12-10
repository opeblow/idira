"use client";

import Link from "next/link";
import { useState } from "react";
import { useAccount } from "wagmi";
import { Bot, Loader2, Lock } from "lucide-react";

interface AgentDraftItem {
  purposeKey: string;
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

export default function AgentPage() {
  const { address } = useAccount();
  const [prompt, setPrompt] = useState(
    "Pay Tunde's fees every term at Greenfield, and up to $1.50 a month for his inhaler at any registered pharmacy in Ikorodu."
  );
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    draftId: string;
    draftHash: string;
    modelUsed: string;
    onChainDraftTx: string | null;
    drafts: AgentDraftItem[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleGenerateDraft() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/agent/draft", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt, sender: address }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Agent failed");
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Agent request failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="border-b pb-6">
        <p className="font-mono-hash text-xs uppercase tracking-[0.16em] text-[var(--clay)]">
          NATIVE AI TRACK · AGT-1
        </p>
        <h1 className="font-display mt-2 text-3xl font-semibold">The Errand Agent</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Proposes structured Errand drafts with citations and a plain-English diff. Holds a
          draft-only <span className="font-mono-hash">AgentPolicy</span> key—it can never fund,
          release, or reclaim money.
        </p>
      </div>

      <section className="mt-6 rounded-2xl border p-6" style={{ backgroundColor: "var(--paper-elevated)" }}>
        <div className="flex items-center gap-2 text-xs font-mono-hash uppercase tracking-wider text-[var(--moss)]">
          <Lock className="h-3.5 w-3.5" />
          Scoped capability: draftErrand() only · fund/claim/approve/reclaim revert on-chain
        </div>
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={3}
          className="mt-4 w-full rounded-lg border p-3 text-sm"
          style={{ backgroundColor: "var(--paper)" }}
        />
        <button
          type="button"
          disabled={loading}
          onClick={() => void handleGenerateDraft()}
          className="cursor-pointer mt-3 inline-flex items-center gap-2 rounded-md px-4 py-2 text-xs font-medium"
          style={{ backgroundColor: "var(--ink)", color: "var(--paper)" }}
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Bot className="h-3.5 w-3.5" />}
          Propose Errand drafts
        </button>

        {error && <p className="mt-3 text-xs text-[var(--clay)]">{error}</p>}
      </section>

      {result && (
        <section className="mt-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
            <span className="font-mono-hash">
              Draft {result.draftId} · Planner: {result.modelUsed}
            </span>
            {result.onChainDraftTx && (
              <span className="font-mono-hash text-[var(--moss)]">
                On-chain draft tx: {result.onChainDraftTx}
              </span>
            )}
          </div>

          {result.drafts.map((d, idx) => (
            <div
              key={idx}
              className="rounded-2xl border p-6"
              style={{ backgroundColor: "var(--paper-elevated)" }}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono-hash text-xs uppercase text-[var(--clay)]">
                    DRAFT #{idx + 1} · {d.purposeKey}
                  </p>
                  <h2 className="font-voice mt-1 text-2xl">{d.payeeName}</h2>
                </div>
                <span
                  className="rounded-full px-3 py-1 font-mono-hash text-xs"
                  style={{
                    backgroundColor:
                      d.copVerdict === "Match" ? "var(--moss-soft)" : "var(--clay-soft)",
                    color: d.copVerdict === "Match" ? "var(--moss)" : "var(--clay)",
                  }}
                >
                  CoP: {d.copVerdict} ({Math.round(d.copScore * 100)}%)
                </span>
              </div>

              <pre
                className="mt-4 whitespace-pre-wrap rounded-lg border p-3 font-mono-hash text-xs"
                style={{ backgroundColor: "var(--paper)" }}
              >
                {d.plainEnglishDiff}
              </pre>
              <p className="mt-2 text-xs text-[var(--muted)]">Citation: {d.citation}</p>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs">
                <span className="font-mono-hash">
                  Amount: {d.amountTusd8} tUSD8 · Cap: {d.perClaimCapTusd8} tUSD8 · Guardian &gt;{" "}
                  {d.guardianThresholdTusd8} tUSD8
                </span>
                <Link
                  href="/errands/new"
                  className="rounded-md px-3.5 py-1.5 font-medium"
                  style={{ backgroundColor: "var(--ink)", color: "var(--paper)" }}
                >
                  Review &amp; sign in New Errand
                </Link>
              </div>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
