import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Security | Idira",
  description: "Security status and vulnerability reporting for the Idira prototype.",
};

export default function SecurityPage() {
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <p className="font-mono-hash text-xs uppercase tracking-[0.16em] text-[var(--clay)]">TRUST &amp; SECURITY</p>
      <h1 className="font-display mt-2 text-3xl font-semibold">Security status</h1>
      <div className="mt-8 space-y-6 text-sm leading-relaxed text-[var(--muted)]">
        <p>
          Idira is a testnet prototype. Its smart contracts have not received a third-party security audit, and tUSD8 has no real-world value. Never use real funds or production personal data with this deployment.
        </p>
        <section>
          <h2 className="font-display text-xl font-semibold text-[var(--ink)]">Report a vulnerability privately</h2>
          <p className="mt-2">
            Please do not publish exploit details or personal data in a public issue. Use <a className="underline" href="https://github.com/opeblow/idira/security/advisories/new" target="_blank" rel="noreferrer">GitHub private vulnerability reporting</a> if available, or contact the maintainers through a private channel listed on the repository owner&apos;s GitHub profile.
          </p>
        </section>
        <p>
          Read the repository&apos;s <a className="underline" href="https://github.com/opeblow/idira/blob/main/SECURITY.md" target="_blank" rel="noreferrer">security model and threat analysis</a> for known controls and limitations.
        </p>
      </div>
    </article>
  );
}
