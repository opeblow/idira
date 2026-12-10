import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy | Idira",
  description: "What Idira stores, processes, and sends to service providers.",
};

export default function PrivacyPage() {
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <p className="font-mono-hash text-xs uppercase tracking-[0.16em] text-[var(--clay)]">TRUST &amp; PRIVACY</p>
      <h1 className="font-display mt-2 text-3xl font-semibold">Privacy at Idira</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">Idira prototype · Updated December 2026</p>

      <div className="mt-8 space-y-7 text-sm leading-relaxed">
        <section>
          <h2 className="font-display text-xl font-semibold">What Idira handles</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-[var(--muted)]">
            <li>Your connected wallet address and public transactions. Blockchain records are public and cannot be removed by Idira.</li>
            <li>A wallet sign-in session stored in a secure, HttpOnly cookie. The server stores a hash of its random token, wallet address, chain, creation time, and expiry; the session expires after 12 hours or when you sign out.</li>
            <li>Errand, payee, claim, audit, and indexer records in the configured Postgres database. Invoice references can be public on-chain as hashes; do not put personal data in them.</li>
            <li>Invoice text, uploaded documents, and agent prompts sent to Idira. If Gemini is configured, the relevant input is sent to Google for processing. Without Gemini, text uses local deterministic extraction; image extraction is unavailable.</li>
            <li>Browser-local theme preference, guardian passkey metadata, and encrypted WOTS+ recovery material. Your passkey private key remains with your device authenticator.</li>
          </ul>
        </section>

        <section>
          <h2 className="font-display text-xl font-semibold">Cookies and local storage</h2>
          <p className="mt-2 text-[var(--muted)]">
            Idira uses one essential session cookie for wallet sign-in. It is HttpOnly, SameSite Strict, Secure in production, and contains no wallet address or profile data. No advertising or analytics cookies are set. Theme and recovery preferences use browser local storage, which you can clear in your browser settings. See <a className="underline" href="/cookies">Cookie details</a>.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-semibold">Service providers</h2>
          <p className="mt-2 text-[var(--muted)]">
            Depending on deployment configuration, requests may be processed by the hosting provider, QDay RPC and explorer, Neon Postgres, Google Gemini, and the configured x402 facilitator. Each provider has its own retention and privacy practices. This prototype does not currently use first-party analytics or advertising trackers.
          </p>
        </section>

        <section>
          <h2 className="font-display text-xl font-semibold">Your choices and contact</h2>
          <p className="mt-2 text-[var(--muted)]">
            You can sign out, clear browser storage, or avoid submitting invoice text and prompts. Database records are controlled by the instance operator; public blockchain records cannot be edited or deleted. For privacy requests, use a private contact method listed on the repository owner&apos;s GitHub profile. Do not post personal information in public issues.
          </p>
        </section>

        <p className="border-t pt-4 text-xs text-[var(--muted)]">
          Idira currently targets QDay Aevum Testnet only. This notice describes this prototype and is not a substitute for deployment-specific legal review.
        </p>
      </div>
    </article>
  );
}
