import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Bot,
  Check,
  CircleDollarSign,
  Clock3,
  Fingerprint,
  KeyRound,
  ShieldCheck,
  Undo2,
} from "lucide-react";
import { SendCard } from "@/components/SendCard";
import { formatTusd8 } from "@/lib/format";
import { getLedgerStats, listPayees, syncEventsOnDemand } from "@/lib/indexer";

export const dynamic = "force-dynamic";

const STEPS = [
  {
    title: "You seal the money for one purpose",
    body: "Pick the school, clinic, pharmacy or landlord from a verified registry. One signature, no gas.",
    tag: "Sealed",
  },
  {
    title: "The payee claims against a real invoice",
    body: "Only that payee can claim, and never more than the cap you set per claim.",
    tag: "Claimed",
  },
  {
    title: "Grandma approves the big ones",
    body: "Claims above your threshold wait for your guardian to approve with Face ID or a fingerprint.",
    tag: "Approved",
  },
  {
    title: "Paid to purpose, receipt for everyone",
    body: "Funds land with the payee and a public Proof of Errand receipt is created. Unspent money returns to you.",
    tag: "Delivered",
  },
];

const SAFETY = [
  {
    icon: BadgeCheck,
    title: "It can only reach who you chose",
    body: "Names are checked against an on-chain registry before you send, so a look-alike account is caught early.",
    tech: "Confirmation of Payee · PayeeRegistry",
  },
  {
    icon: Fingerprint,
    title: "A trusted person signs off",
    body: "Big claims wait for your guardian. They approve with a passkey: no seed phrase, no app to learn.",
    tech: "ERC-4337 passkey account · P-256 WebAuthn",
  },
  {
    icon: CircleDollarSign,
    title: "Limits the contract enforces",
    body: "A per-claim cap and an expiry date are written into the Errand itself, not just into our app.",
    tech: "ErrandVault caps · expiry",
  },
  {
    icon: Bot,
    title: "The AI agent can never pay",
    body: "The Errand Agent drafts for you. Its key is only allowed to draft, so a hijacked agent moves nothing.",
    tech: "AgentPolicy session key · draftErrand only",
  },
  {
    icon: KeyRound,
    title: "Sealed against future quantum attacks",
    body: "Long-lived Errands get a one-time post-quantum key for early reclaim, used once and then burned.",
    tech: "WOTS+ one-time signature · 2,176-byte proof",
  },
  {
    icon: Undo2,
    title: "Unspent money comes home",
    body: "When the Errand expires, anyone can trigger the return. The leftover goes back to you, every cent.",
    tech: "Permissionless sweep · keeper",
  },
];

const FAQ = [
  {
    q: "Does my family need a crypto wallet?",
    a: "No. The guardian opens a link and approves with Face ID or a fingerprint. The school or clinic claims from the Payee console.",
  },
  {
    q: "What if the school doesn't use all the money?",
    a: "Whatever is left returns to you when the Errand expires. You can also reclaim early with your one-time recovery key.",
  },
  {
    q: "Can the AI agent move my money?",
    a: "No. It only proposes drafts. The contract rejects any attempt by the agent's key to fund, release or reclaim.",
  },
  {
    q: "Is this real money?",
    a: "Not yet. Idira runs on QDay Aevum Testnet with tUSD8, a test dollar with no real value. Demo amounts stand in for real fees.",
  },
];

export default async function HomePage() {
  await syncEventsOnDemand().catch(() => null);
  const [stats, payees] = await Promise.all([getLedgerStats(), listPayees().catch(() => [])]);
  const verified = payees
    .filter((p) => p.status === "Active")
    .map((p) => ({ legalName: p.legalName, category: p.category, city: p.city }));

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-12 px-4 pb-16 pt-10 sm:px-6 lg:grid-cols-12 lg:pb-24 lg:pt-16">
          <div className="animate-rise lg:col-span-6">
            <span className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold" style={{ backgroundColor: "var(--paper-elevated)" }}>
              <span className="live-dot" />
              Live on QDay Aevum Testnet
            </span>
            <h1 className="font-serif-display mt-6 text-[44px] leading-[1.02] sm:text-6xl lg:text-[72px]">
              Send money home that can only pay for{" "}
              <span className="font-voice" style={{ color: "var(--forest-2)" }}>
                what you meant.
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-[var(--muted)]">
              Idira turns a remittance into an <strong className="text-[var(--ink)]">Errand</strong>:
              school fees that only the school can collect, medicine money only a pharmacy can
              claim. Grandma approves the big ones with Face ID. Anything unspent comes back.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/errands/new" className="btn btn-primary" style={{ padding: "0.95rem 1.4rem" }}>
                Send an Errand
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link href="#how" className="btn btn-ghost" style={{ padding: "0.95rem 1.4rem" }}>
                See how it works
              </Link>
            </div>
            <ul className="mt-9 grid max-w-lg grid-cols-1 gap-2.5 text-sm sm:grid-cols-2">
              {[
                "Verified payees only",
                "Guardian approval with Face ID",
                "No gas, one signature",
                "Unspent money returns",
              ].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <span className="grid h-5 w-5 place-items-center rounded-full" style={{ backgroundColor: "var(--lime)" }}>
                    <Check className="h-3 w-3" style={{ color: "var(--lime-ink)" }} />
                  </span>
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="animate-rise lg:col-span-6 lg:pl-6" style={{ animationDelay: "120ms" }}>
            <SendCard payees={verified} />
          </div>
        </div>
      </section>

      {/* Live proof strip */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="card-forest grid grid-cols-2 gap-6 p-6 sm:p-8 md:grid-cols-4">
          {[
            { label: "Errands sealed", value: String(stats.errandsSealed) },
            { label: "Delivered to purpose", value: formatTusd8(stats.deliveredToPurpose) },
            { label: "Bad claims refused", value: String(stats.claimsRefused) },
            { label: "Verified payees", value: String(stats.activePayees) },
          ].map((s) => (
            <div key={s.label}>
              <p className="text-xs font-semibold" style={{ color: "rgba(233,243,236,0.7)" }}>
                {s.label}
              </p>
              <p className="tabular-nums-hero mt-1.5 text-3xl font-semibold" style={{ color: "#fff" }}>
                {s.value}
              </p>
            </div>
          ))}
          <div className="col-span-2 flex flex-wrap items-center justify-between gap-3 border-t pt-5 text-sm md:col-span-4" style={{ borderColor: "rgba(233,243,236,0.15)" }}>
            <span style={{ color: "rgba(233,243,236,0.75)" }}>
              Read live from the Aevum chain. Every number links to a transaction.
            </span>
            <Link href="/ledger" className="btn btn-lime btn-sm">
              Open the public ledger
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-20 sm:px-6 lg:py-28">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="eyebrow">How an Errand works</p>
            <h2 className="font-serif-display mt-3 text-4xl leading-tight sm:text-5xl">
              Like a tracked parcel, <span className="font-voice">but for money.</span>
            </h2>
            <p className="mt-5 text-[var(--muted)]">
              Every Errand has a purpose, a payee, rules and a deadline. You and your family can
              see exactly where it is, with a chain receipt at every step.
            </p>
            <Link href="/errands/new" className="btn btn-primary mt-8">
              Start your first Errand
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="lg:col-span-7">
            <div className="card p-6 sm:p-8">
              <div className="flex items-center justify-between gap-3 border-b pb-5">
                <div>
                  <p className="text-xs font-semibold text-[var(--muted)]">Errand · School fees</p>
                  <p className="font-serif-display mt-1 text-2xl">Tunde&apos;s Term 2 fees</p>
                </div>
                <div className="text-right">
                  <p className="tabular-nums-hero text-2xl font-semibold">4.20</p>
                  <p className="text-xs text-[var(--muted)]">tUSD8 · Greenfield College</p>
                </div>
              </div>
              <ol className="mt-6 space-y-0">
                {STEPS.map((s, i) => (
                  <li key={s.title} className="relative flex gap-4 pb-7 last:pb-0">
                    {i < STEPS.length - 1 && (
                      <span aria-hidden="true" className="absolute left-[15px] top-9 h-[calc(100%-28px)] w-0.5" style={{ backgroundColor: i < 2 ? "var(--moss)" : "var(--rule)" }} />
                    )}
                    <span
                      className="relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold"
                      style={
                        i < 3
                          ? { backgroundColor: "var(--moss)", color: "#fff" }
                          : { backgroundColor: "var(--paper-sunk)", color: "var(--muted)" }
                      }
                    >
                      {i < 3 ? <Check className="h-4 w-4" /> : i + 1}
                    </span>
                    <div className="pt-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold">{s.title}</p>
                        <span className={`pill ${i < 3 ? "pill-moss" : "pill-neutral"}`}>
                          {i === 3 ? (
                            <>
                              <Clock3 className="h-3 w-3" /> Next
                            </>
                          ) : (
                            s.tag
                          )}
                        </span>
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-[var(--muted)]">{s.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* Safety */}
      <section id="safety" className="scroll-mt-24 border-y py-20 lg:py-28" style={{ backgroundColor: "var(--paper-elevated)" }}>
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="eyebrow">Safety, in plain English</p>
            <h2 className="font-serif-display mt-3 text-4xl leading-tight sm:text-5xl">
              The rules live in the contract, <span className="font-voice">not in a promise.</span>
            </h2>
          </div>
          <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SAFETY.map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="rounded-[20px] border p-6" style={{ backgroundColor: "var(--paper)" }}>
                  <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ backgroundColor: "var(--forest)", color: "var(--lime)" }}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-5 text-lg font-semibold">{f.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{f.body}</p>
                  <p className="font-mono-hash mt-4 text-[11px] text-[var(--muted)]">Under the hood: {f.tech}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Who it's for */}
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {[
            {
              who: "For the sender abroad",
              line: "Know your money paid the fees, not something else.",
              href: "/errands/new",
              cta: "Send an Errand",
            },
            {
              who: "For the guardian at home",
              line: "Approve big payments with a fingerprint. Nothing to install.",
              href: "/beneficiary",
              cta: "Open approvals",
            },
            {
              who: "For schools and clinics",
              line: "Claim against your invoice and get paid directly in stablecoins.",
              href: "/payee",
              cta: "Open Payee console",
            },
          ].map((c) => (
            <Link key={c.who} href={c.href} className="card group flex flex-col justify-between p-6 transition-editorial hover:-translate-y-0.5">
              <div>
                <p className="eyebrow">{c.who}</p>
                <p className="font-serif-display mt-3 text-2xl leading-snug">{c.line}</p>
              </div>
              <span className="mt-8 inline-flex items-center gap-1.5 text-sm font-semibold" style={{ color: "var(--forest-2)" }}>
                {c.cta}
                <ArrowRight className="h-4 w-4 transition-editorial group-hover:translate-x-0.5" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-4 pb-8 sm:px-6">
        <h2 className="font-serif-display text-center text-4xl">Questions families ask</h2>
        <div className="mt-10 divide-y rounded-[20px] border" style={{ backgroundColor: "var(--paper-elevated)" }}>
          {FAQ.map((f) => (
            <details key={f.q} className="group px-6 py-5">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                {f.q}
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full text-lg transition-editorial group-open:rotate-45" style={{ backgroundColor: "var(--paper-sunk)" }}>
                  +
                </span>
              </summary>
              <p className="mt-3 text-sm leading-relaxed text-[var(--muted)]">{f.a}</p>
            </details>
          ))}
        </div>
        <div className="mt-12 flex flex-col items-center gap-3 text-center">
          <ShieldCheck className="h-6 w-6" style={{ color: "var(--moss)" }} />
          <p className="max-w-md text-sm text-[var(--muted)]">
            Open source, MIT licensed, and every Errand verifiable on the Aevum explorer.
          </p>
        </div>
      </section>
    </div>
  );
}
