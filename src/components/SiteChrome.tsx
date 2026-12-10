"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAccount, useConnect, useDisconnect, useSignMessage, useSwitchChain } from "wagmi";
import { Moon, Sun, Wallet, ShieldCheck, AlertTriangle } from "lucide-react";
import { AEVUM_CHAIN_ID, aevumTestnet, areContractsDeployed } from "@/lib/chain";
import { shortenHash } from "@/lib/format";

const NAV_ITEMS = [
  { href: "/errands", label: "Errands" },
  { href: "/errands/new", label: "New Errand" },
  { href: "/beneficiary", label: "Beneficiary" },
  { href: "/payee", label: "Payee Console" },
  { href: "/agent", label: "Errand Agent" },
  { href: "/ledger", label: "Errand Ledger" },
];

export function IdiraWordmark() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="26" height="26" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <rect width="64" height="64" rx="12" fill="var(--ink)" />
        <rect
          x="10"
          y="18"
          width="44"
          height="28"
          rx="3"
          stroke="var(--paper)"
          strokeWidth="2.8"
        />
        <path
          d="M11 20L32 35L53 20"
          stroke="var(--paper)"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="34" r="7" fill="var(--clay)" stroke="var(--paper)" strokeWidth="1.5" />
      </svg>
      <span className="font-display text-lg font-semibold tracking-tight">Idira</span>
    </span>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const [dark, setDark] = useState(false);
  const [mounted, setMounted] = useState(false);
  const { address, chainId, isConnected } = useAccount();
  const { connect, connectors } = useConnect();
  const { disconnect } = useDisconnect();
  const { signMessageAsync } = useSignMessage();
  const { switchChain } = useSwitchChain();
  const deployed = areContractsDeployed();
  const [sessionAddress, setSessionAddress] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
    const saved = localStorage.getItem("idira-theme");
    const prefersDark =
      saved === "dark" ||
      (!saved && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.classList.toggle("dark", prefersDark);
    setDark(prefersDark);
    void fetch("/api/auth/session", { cache: "no-store" })
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => setSessionAddress(data?.authenticated ? data.address : null))
      .catch(() => setSessionAddress(null));
  }, []);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("idira-theme", next ? "dark" : "light");
  }

  async function signIn() {
    if (!address) return;
    if (chainId !== AEVUM_CHAIN_ID) {
      setAuthMessage(`Switch to Aevum Testnet (chain ${AEVUM_CHAIN_ID}) before signing in.`);
      return;
    }

    setAuthBusy(true);
    setAuthMessage(null);
    try {
      const challengeResponse = await fetch("/api/auth/nonce", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address, chainId }),
      });
      const challenge = await challengeResponse.json();
      if (!challengeResponse.ok) throw new Error(challenge.error || "Could not start wallet sign-in.");

      const signature = await signMessageAsync({ message: challenge.message });
      const verifyResponse = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ address, message: challenge.message, signature }),
      });
      const verified = await verifyResponse.json();
      if (!verifyResponse.ok) throw new Error(verified.error || "Wallet sign-in failed.");
      setSessionAddress(verified.address);
    } catch (err) {
      setAuthMessage(err instanceof Error ? err.message : "Wallet sign-in failed.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOut() {
    setAuthBusy(true);
    setAuthMessage(null);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Could not end the wallet session.");
      setSessionAddress(null);
    } catch (err) {
      setAuthMessage(err instanceof Error ? err.message : "Sign out failed.");
    } finally {
      setAuthBusy(false);
    }
  }

  return (
    <header className="border-b" style={{ borderColor: "var(--rule)", backgroundColor: "var(--paper)" }}>
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="hover:opacity-80 transition-editorial">
            <IdiraWordmark />
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
            {NAV_ITEMS.map((item) => {
              const active =
                pathname === item.href ||
                (item.href !== "/" && pathname?.startsWith(item.href + "/"));
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-md px-2.5 py-1.5 text-sm transition-editorial"
                  style={{
                    backgroundColor: active ? "var(--paper-elevated)" : "transparent",
                    fontWeight: active ? 600 : 400,
                    color: active ? "var(--ink)" : "var(--muted)",
                  }}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2.5">
          <span
            className="hidden items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono-hash text-[11px] sm:inline-flex"
            style={{
              borderColor: deployed ? "var(--moss)" : "var(--rule)",
              color: deployed ? "var(--moss)" : "var(--muted)",
              backgroundColor: deployed ? "var(--moss-soft)" : "var(--paper-elevated)",
            }}
          >
            {deployed ? (
              <ShieldCheck className="h-3.5 w-3.5" />
            ) : (
              <AlertTriangle className="h-3.5 w-3.5" />
            )}
            {deployed ? "Aevum 44005 · Live" : "Aevum 44005 · Local Build"}
          </span>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle color theme"
            className="cursor-pointer rounded-md border p-2 transition-editorial hover:opacity-80"
            style={{ borderColor: "var(--rule)", backgroundColor: "var(--paper-elevated)" }}
          >
            {mounted && dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {mounted && isConnected && address ? (
            <div className="flex items-center gap-1.5">
              {chainId !== aevumTestnet.id && (
                <button
                  type="button"
                  onClick={() => switchChain({ chainId: aevumTestnet.id })}
                  className="cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-medium transition-editorial"
                  style={{
                    borderColor: "var(--clay)",
                    color: "var(--clay)",
                    backgroundColor: "var(--clay-soft)",
                  }}
                >
                  Switch to Aevum
                </button>
              )}
              <button
                type="button"
                onClick={() => disconnect()}
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 font-mono-hash text-xs transition-editorial hover:opacity-80"
                style={{ borderColor: "var(--rule)", backgroundColor: "var(--paper-elevated)" }}
                title="Disconnect wallet"
              >
                <Wallet className="h-3.5 w-3.5" />
                {shortenHash(address, 4, 4)}
              </button>
              <button
                type="button"
                disabled={authBusy}
                onClick={() =>
                  sessionAddress?.toLowerCase() === address.toLowerCase()
                    ? void signOut()
                    : void signIn()
                }
                className="cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-medium transition-editorial hover:opacity-80 disabled:opacity-50"
                style={{ borderColor: "var(--rule)", backgroundColor: "var(--paper-elevated)" }}
                aria-label={sessionAddress?.toLowerCase() === address.toLowerCase() ? "Sign out" : "Sign in with wallet"}
              >
                {authBusy
                  ? "Signing…"
                  : sessionAddress?.toLowerCase() === address.toLowerCase()
                    ? "Sign out"
                    : "Sign in"}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => connect({ connector: connectors[0] })}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-editorial hover:opacity-90"
              style={{ backgroundColor: "var(--ink)", color: "var(--paper)" }}
            >
              <Wallet className="h-3.5 w-3.5" />
              Connect wallet
            </button>
          )}
          {mounted && sessionAddress && !isConnected && (
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void signOut()}
              className="cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-medium"
              style={{ borderColor: "var(--rule)", backgroundColor: "var(--paper-elevated)" }}
            >
              Sign out {shortenHash(sessionAddress, 4, 4)}
            </button>
          )}
        </div>
      </div>
      {authMessage && (
        <p className="mx-auto max-w-6xl px-4 pb-2 text-xs text-[var(--clay)] sm:px-6" role="status" aria-live="polite">
          {authMessage}
        </p>
      )}

      {/* Mobile nav strip */}
      <div className="flex gap-1 overflow-x-auto border-t px-4 py-2 md:hidden" style={{ borderColor: "var(--rule)" }}>
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className="whitespace-nowrap rounded-md px-2.5 py-1 text-xs"
            style={{
              backgroundColor:
                pathname === item.href ? "var(--paper-elevated)" : "transparent",
              color: pathname === item.href ? "var(--ink)" : "var(--muted)",
              fontWeight: pathname === item.href ? 600 : 400,
            }}
          >
            {item.label}
          </Link>
        ))}
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t py-10 text-xs" style={{ borderColor: "var(--rule)" }}>
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-4 sm:grid-cols-4 sm:px-6">
        <div className="sm:col-span-2">
          <IdiraWordmark />
          <p className="mt-3 max-w-md leading-relaxed text-[var(--muted)]">
            Purpose-bound remittances on QDay Aevum Testnet (chain 44005). Testnet only: tUSD8 has
            no monetary value, and no third-party security audit has been completed.
          </p>
        </div>
        <div>
          <p className="font-mono-hash uppercase tracking-wider text-[var(--muted)]">Surfaces</p>
          <ul className="mt-2.5 space-y-1.5">
            <li>
              <Link href="/errands/new" className="hover:underline">
                Seal an Errand
              </Link>
            </li>
            <li>
              <Link href="/beneficiary" className="hover:underline">
                Beneficiary passkey view
              </Link>
            </li>
            <li>
              <Link href="/payee" className="hover:underline">
                Payee Console
              </Link>
            </li>
            <li>
              <Link href="/ledger" className="hover:underline">
                Errand Ledger
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <p className="font-mono-hash uppercase tracking-wider text-[var(--muted)]">Protocol</p>
          <ul className="mt-2.5 space-y-1.5">
            <li>
              <Link href="/agent" className="hover:underline">
                Errand Agent (draft-only)
              </Link>
            </li>
            <li>
              <Link href="/r/1" className="hover:underline">
                Sample Proof of Errand
              </Link>
            </li>
            <li>
              <a
                href="https://explorer-test.qday.info"
                target="_blank"
                rel="noreferrer"
                className="hover:underline"
              >
                Aevum Testnet Explorer
              </a>
            </li>
            <li>
              <Link href="/api/health" className="hover:underline">
                Node &amp; contract status
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <p className="font-mono-hash uppercase tracking-wider text-[var(--muted)]">Trust</p>
          <ul className="mt-2.5 space-y-1.5">
            <li><Link href="/privacy" className="hover:underline">Privacy</Link></li>
            <li><Link href="/terms" className="hover:underline">Terms of use</Link></li>
            <li><Link href="/cookies" className="hover:underline">Cookie details</Link></li>
            <li><Link href="/security" className="hover:underline">Security</Link></li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
