"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAccount } from "wagmi";
import { ArrowRight, BadgeCheck, Bot, Loader2, Lock, Quote, ShieldX, Sparkles } from "lucide-react";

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

  async function handleGenerateDraft(text = prompt) {
    if (text.trim().length < 4) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/agent/draft", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt: text, sender: address }),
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

  // A prompt typed on the landing page arrives as ?prompt= and runs once.
  const ranFromQuery = useRef(false);
  useEffect(() => {
    if (ranFromQuery.current) return;
    ranFromQuery.current = true;
    const q = new URLSearchParams(window.location.search).get("prompt");
    if (q && q.trim().length >= 4) {
      const text = q.slice(0, 1000);
      setPrompt(text);
      void handleGenerateDraft(text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const EXAMPLES = [
    "Pay Tunde's school fees at Greenfield this term",
    "Cover Mum's medicine at Ikorodu Community Pharmacy",
    "Rent for the flat, paid to Adetola Properties",
  ];

  function draftHref(d: AgentDraftItem) {
    const qs = new URLSearchParams({ amount: d.amountTusd8, purpose: d.purposeKey, payee: d.payeeName });
    return `/errands/new?${qs.toString()}`;
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 lg:px-10 lg:py-10">
      <p className="eyebrow">Errand Agent</p>
      <h1 className="font-serif-display mt-1 text-4xl sm:text-5xl">
        Say what it&apos;s for. <span className="font-voice">We&apos;ll draft the rules.</span>
      </h1>
      <p className="mt-3 max-w-2xl text-[var(--muted)]">
        The agent turns plain words into an Errand draft with a verified payee and sensible limits.
        It can only draft: its key is barred on-chain from moving any money, so you always review
        and sign.
      </p>

      <section className="card mt-7 p-5 sm:p-6">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleGenerateDraft();
          }}
        >
          <label htmlFor="agent-prompt" className="sr-only">
            Describe the Errand
          </label>
          <textarea
            id="agent-prompt"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={3}
            maxLength={1000}
            className="input resize-none text-base"
            style={{ marginTop: 0 }}
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setPrompt(ex)}
                  className="rounded-full px-3 py-1.5 text-xs font-medium transition-editorial hover:bg-[var(--rule)]"
                  style={{ backgroundColor: "var(--paper-sunk)" }}
                >
                  {ex}
                </button>
              ))}
            </div>
            <button type="submit" disabled={loading} className="btn btn-primary">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Draft Errand
            </button>
          </div>
        </form>
        {error && (
          <p role="alert" className="mt-3 text-sm" style={{ color: "var(--clay)" }}>
            {error}
          </p>
        )}
      </section>

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex items-start gap-3 rounded-2xl border p-4" style={{ backgroundColor: "var(--moss-soft)", borderColor: "transparent" }}>
          <Bot className="mt-0.5 h-5 w-5 shrink-0" style={{ color: "var(--moss)" }} />
          <p className="text-sm">
            <strong>Can:</strong> read your request, match a verified payee, propose amounts and limits, and record the draft on-chain.
          </p>
        </div>
        <div className="flex items-start gap-3 rounded-2xl border p-4" style={{ backgroundColor: "var(--clay-soft)", borderColor: "transparent" }}>
          <ShieldX className="mt-0.5 h-5 w-5 shrink-0" style={{ color: "var(--clay)" }} />
          <p className="text-sm">
            <strong>Can&apos;t:</strong> fund, release, approve or reclaim. The <span className="font-mono-hash text-xs">AgentPolicy</span> contract reverts those calls.
          </p>
        </div>
      </div>

      {loading && !result && (
        <div className="card mt-6 flex items-center gap-3 p-6 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Matching payees and drafting rules…
        </div>
      )}

      {result && (
        <section className="mt-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
            <span>
              {result.drafts.length} draft{result.drafts.length === 1 ? "" : "s"} · planner:{" "}
              <span className="font-mono-hash">{result.modelUsed}</span>
            </span>
            {result.onChainDraftTx ? (
              <span className="pill pill-moss">
                <Lock className="h-3 w-3" />
                Draft recorded on-chain
              </span>
            ) : (
              <span className="font-mono-hash">draft {result.draftHash ? result.draftHash.slice(0, 12) : result.draftId}</span>
            )}
          </div>

          {result.drafts.map((d, idx) => {
            const matched = d.copVerdict === "Match";
            return (
              <article key={idx} className="card animate-rise overflow-hidden" style={{ animationDelay: `${idx * 80}ms` }}>
                <div className="flex flex-wrap items-start justify-between gap-4 p-6">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--muted)]">
                      Draft {idx + 1} · {d.purposeKey.replace("_", " ").toLowerCase()}
                    </p>
                    <h2 className="font-serif-display mt-1 text-3xl">{d.payeeName}</h2>
                  </div>
                  <span className={`pill ${matched ? "pill-moss" : "pill-clay"}`}>
                    <BadgeCheck className="h-3.5 w-3.5" />
                    {matched ? "Verified payee" : `Payee check: ${d.copVerdict}`}
                  </span>
                </div>
                <div className="grid grid-cols-3 border-y text-center" style={{ backgroundColor: "var(--paper)" }}>
                  {[
                    ["Amount", d.amountTusd8],
                    ["Per claim", d.perClaimCapTusd8],
                    ["Guardian above", d.guardianThresholdTusd8],
                  ].map(([k, v]) => (
                    <div key={k} className="border-r px-3 py-4 last:border-r-0">
                      <p className="text-[11px] font-semibold text-[var(--muted)]">{k}</p>
                      <p className="tabular-nums-hero mt-0.5 text-lg font-semibold">
                        {v} <span className="text-xs text-[var(--muted)]">tUSD8</span>
                      </p>
                    </div>
                  ))}
                </div>
                <div className="p-6">
                  <p className="whitespace-pre-wrap text-sm leading-relaxed">{d.plainEnglishDiff}</p>
                  <p className="mt-3 flex items-start gap-1.5 text-xs text-[var(--muted)]">
                    <Quote className="mt-0.5 h-3 w-3 shrink-0" />
                    {d.citation}
                  </p>
                  <div className="mt-5 flex justify-end">
                    {matched ? (
                      <Link href={draftHref(d)} className="btn btn-lime">
                        Review &amp; sign
                        <ArrowRight className="h-4 w-4" />
                      </Link>
                    ) : (
                      <span className="text-xs font-semibold" style={{ color: "var(--clay)" }}>
                        Payee not verified, so this draft can&apos;t be signed.
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
