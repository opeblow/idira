import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Terms of use | Idira",
  description: "Prototype use conditions and limitations for Idira.",
};

export default function TermsPage() {
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <p className="font-mono-hash text-xs uppercase tracking-[0.16em] text-[var(--clay)]">PRODUCT TERMS</p>
      <h1 className="font-display mt-2 text-3xl font-semibold">Terms of use</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">Prototype use conditions · Updated December 10, 2026</p>

      <div className="mt-8 space-y-7 text-sm leading-relaxed">
        <p className="rounded-xl border p-4 text-[var(--muted)]" style={{ backgroundColor: "var(--paper-elevated)" }}>
          Idira is an experimental testnet prototype. The operator&apos;s legal identity, contact address, and governing jurisdiction have not been supplied for this deployment; those details need to be added before a commercial or production launch.
        </p>
        <section>
          <h2 className="font-display text-xl font-semibold">Testnet only</h2>
          <p className="mt-2 text-[var(--muted)]">
            Idira currently targets QDay Aevum Testnet. tUSD8 and tQDAY are test tokens with no monetary value. The application does not exchange fiat currency, provide a live remittance service, or promise a financial return. Do not deposit real assets or submit production financial records.
          </p>
        </section>
        <section>
          <h2 className="font-display text-xl font-semibold">Wallets and transactions</h2>
          <p className="mt-2 text-[var(--muted)]">
            You are responsible for checking the recipient, amount, rules, network, and transaction details before signing. Blockchain transactions and published data may be public, irreversible, and outside Idira&apos;s control. Keep your wallet, passkey, and WOTS+ recovery passphrase secure. Idira cannot restore a lost wallet or passphrase.
          </p>
        </section>
        <section>
          <h2 className="font-display text-xl font-semibold">Automated features</h2>
          <p className="mt-2 text-[var(--muted)]">
            Invoice extraction and Errand Agent output are suggestions for review. They can be incomplete or wrong. You remain responsible for confirming all details; the Agent cannot authorize or execute money movement.
          </p>
        </section>
        <section>
          <h2 className="font-display text-xl font-semibold">Availability and risk</h2>
          <p className="mt-2 text-[var(--muted)]">
            The application and unaudited contracts are provided as an experiment and may change, fail, or be unavailable. Use them only with testnet accounts and data. Applicable rights that cannot legally be waived remain unaffected by these prototype conditions.
          </p>
        </section>
        <p className="border-t pt-4 text-xs text-[var(--muted)]">
          This page describes current prototype limits; it is not a substitute for deployment-specific legal terms or review.
        </p>
      </div>
    </article>
  );
}
