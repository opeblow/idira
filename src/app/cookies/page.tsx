import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Cookie details | Idira",
  description: "How Idira uses its essential sign-in cookie and browser storage.",
};

export default function CookiesPage() {
  return (
    <article className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <p className="font-mono-hash text-xs uppercase tracking-[0.16em] text-[var(--clay)]">TRUST &amp; PRIVACY</p>
      <h1 className="font-display mt-2 text-3xl font-semibold">Cookie details</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">Idira prototype · Updated December 2026</p>

      <div className="mt-8 space-y-6 text-sm leading-relaxed">
        <section>
          <h2 className="font-display text-xl font-semibold">Essential sign-in cookie</h2>
          <p className="mt-2 text-[var(--muted)]">
            When you sign in with your wallet, Idira sets a random session token in an HttpOnly cookie. The cookie is inaccessible to page JavaScript, uses SameSite Strict, is Secure in production, and expires after 12 hours. Its sole purpose is to keep your wallet session active. Signing out revokes the server-side session and clears the cookie.
          </p>
        </section>
        <section>
          <h2 className="font-display text-xl font-semibold">No optional tracking cookies</h2>
          <p className="mt-2 text-[var(--muted)]">
            Idira currently sets no advertising, analytics, or cross-site tracking cookies. Wallet extensions and external providers may operate under their own settings and privacy notices.
          </p>
        </section>
        <section>
          <h2 className="font-display text-xl font-semibold">Browser storage</h2>
          <p className="mt-2 text-[var(--muted)]">
            Theme preference, guardian passkey metadata, and encrypted recovery material are stored in local storage, not cookies. Clearing site data removes these local copies. Keep a separate recovery-file backup before clearing storage.
          </p>
        </section>
      </div>
    </article>
  );
}
