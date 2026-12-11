"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useAccount, useConnect, useDisconnect, useSignMessage, useSwitchChain } from "wagmi";
import {
  Building2,
  Fingerprint,
  Inbox,
  LogOut,
  Menu,
  ScrollText,
  Send,
  Sparkles,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { AEVUM_CHAIN_ID, AEVUM_EXPLORER_URL, aevumTestnet, areContractsDeployed } from "@/lib/chain";
import { shortenHash } from "@/lib/format";

interface NavItem {
  href: string;
  label: string;
  hint: string;
  icon: LucideIcon;
}

const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
  {
    title: "Family",
    items: [
      { href: "/errands", label: "My Errands", hint: "Track every send", icon: Inbox },
      { href: "/beneficiary", label: "Approvals", hint: "Guardian Face ID", icon: Fingerprint },
    ],
  },
  {
    title: "Partners",
    items: [{ href: "/payee", label: "Payee console", hint: "Schools & clinics claim", icon: Building2 }],
  },
  {
    title: "Assist",
    items: [{ href: "/agent", label: "Errand Agent", hint: "Drafts only, never pays", icon: Sparkles }],
  },
  {
    title: "Transparency",
    items: [{ href: "/ledger", label: "Public ledger", hint: "Every Errand on-chain", icon: ScrollText }],
  },
];

const MARKETING_PREFIXES = ["/r/", "/privacy", "/terms", "/cookies", "/security"];

function isMarketingRoute(pathname: string | null) {
  if (!pathname || pathname === "/") return true;
  return MARKETING_PREFIXES.some((p) => pathname.startsWith(p));
}

function isActive(pathname: string | null, href: string) {
  if (!pathname) return false;
  if (href === "/errands") return pathname === "/errands" || /^\/errands\/\d+/.test(pathname);
  return pathname === href || pathname.startsWith(href + "/");
}

export function IdiraWordmark({ inverted = false }: { inverted?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="30" height="30" viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <rect width="64" height="64" rx="18" fill={inverted ? "var(--lime)" : "var(--forest)"} />
        <path
          d="M14 22.5C14 20.567 15.567 19 17.5 19h29c1.933 0 3.5 1.567 3.5 3.5v19c0 1.933-1.567 3.5-3.5 3.5h-29A3.5 3.5 0 0 1 14 41.5v-19Z"
          stroke={inverted ? "var(--forest)" : "#ffffff"}
          strokeWidth="3"
        />
        <path
          d="M15.5 21.5 32 34l16.5-12.5"
          stroke={inverted ? "var(--forest)" : "#ffffff"}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="32" cy="34" r="6.5" fill={inverted ? "var(--forest)" : "var(--lime)"} />
      </svg>
      <span
        className="font-display text-[19px] font-semibold"
        style={{ color: inverted ? "#fff" : "var(--ink)" }}
      >
        Idira
      </span>
    </span>
  );
}

function NetworkBadge({ compact = false }: { compact?: boolean }) {
  const deployed = areContractsDeployed();
  return (
    <a
      href={AEVUM_EXPLORER_URL}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-editorial hover:bg-[var(--paper-sunk)]"
      style={{ backgroundColor: "var(--paper-elevated)" }}
      title={`QDay Aevum Testnet, chain ${AEVUM_CHAIN_ID}`}
    >
      <span className="live-dot" style={deployed ? undefined : { background: "var(--amber)", animation: "none" }} />
      {compact ? "Aevum" : deployed ? "Aevum Testnet · Live" : "Aevum Testnet · Not deployed"}
    </a>
  );
}

/** Wallet connect, chain switch and (when the server has a database) SIWE sign-in. */
export function WalletControls() {
  const [mounted, setMounted] = useState(false);
  const { address, chainId, isConnected } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { signMessageAsync } = useSignMessage();
  const { switchChain } = useSwitchChain();
  const [authEnabled, setAuthEnabled] = useState(false);
  const [sessionAddress, setSessionAddress] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
    void fetch("/api/auth/session", { cache: "no-store" })
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        setAuthEnabled(Boolean(data?.authEnabled));
        setSessionAddress(data?.authenticated ? data.address : null);
      })
      .catch(() => setSessionAddress(null));
  }, []);

  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(t);
  }, [message]);

  function handleConnect() {
    const connector = connectors[0];
    if (typeof window !== "undefined" && !(window as unknown as { ethereum?: unknown }).ethereum) {
      setMessage("No browser wallet found. Install MetaMask or Rabby to continue.");
      return;
    }
    if (connector) connect({ connector });
  }

  async function signIn() {
    if (!address) return;
    if (chainId !== AEVUM_CHAIN_ID) {
      setMessage(`Switch to Aevum Testnet (chain ${AEVUM_CHAIN_ID}) before signing in.`);
      return;
    }
    setAuthBusy(true);
    setMessage(null);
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
      setMessage(err instanceof Error ? err.message : "Wallet sign-in failed.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOut() {
    setAuthBusy(true);
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) throw new Error("Could not end the wallet session.");
      setSessionAddress(null);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Sign out failed.");
    } finally {
      setAuthBusy(false);
    }
  }

  if (!mounted) {
    return <div className="h-9 w-32 rounded-full" style={{ backgroundColor: "var(--paper-sunk)" }} />;
  }

  const signedIn = Boolean(address && sessionAddress?.toLowerCase() === address.toLowerCase());

  return (
    <div className="relative flex items-center gap-2">
      {isConnected && address ? (
        <>
          {chainId !== aevumTestnet.id && (
            <button
              type="button"
              onClick={() => switchChain({ chainId: aevumTestnet.id })}
              className="btn btn-sm"
              style={{ backgroundColor: "var(--amber-soft)", color: "var(--amber)" }}
            >
              Switch to Aevum
            </button>
          )}
          {authEnabled && (
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void (signedIn ? signOut() : signIn())}
              className="btn btn-ghost btn-sm"
            >
              {authBusy ? "Signing…" : signedIn ? "Sign out" : "Sign in"}
            </button>
          )}
          <button
            type="button"
            onClick={() => disconnect()}
            className="btn btn-ghost btn-sm group"
            title="Disconnect wallet"
          >
            <span
              className="grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold"
              style={{ backgroundColor: "var(--lime)", color: "var(--lime-ink)" }}
            >
              {address.slice(2, 3).toUpperCase()}
            </span>
            <span className="font-mono-hash text-xs">{shortenHash(address, 4, 4)}</span>
            <LogOut className="hidden h-3.5 w-3.5 text-[var(--muted)] group-hover:block" />
          </button>
        </>
      ) : (
        <button type="button" onClick={handleConnect} disabled={isPending} className="btn btn-primary btn-sm">
          <Wallet className="h-4 w-4" />
          {isPending ? "Connecting…" : "Connect wallet"}
        </button>
      )}
      {message && (
        <p
          role="status"
          aria-live="polite"
          className="absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border p-3 text-xs"
          style={{ backgroundColor: "var(--paper-elevated)", boxShadow: "var(--shadow-float)", color: "var(--clay)" }}
        >
          {message}
        </p>
      )}
    </div>
  );
}

function SidebarNav({ pathname, onNavigate }: { pathname: string | null; onNavigate?: () => void }) {
  return (
    <nav aria-label="App navigation" className="flex flex-col gap-6">
      {NAV_GROUPS.map((group) => (
        <div key={group.title}>
          <p className="px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
            {group.title}
          </p>
          <ul className="mt-2 space-y-1">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition-editorial"
                    style={{
                      backgroundColor: active ? "var(--paper-elevated)" : "transparent",
                      boxShadow: active ? "var(--shadow-card)" : "none",
                    }}
                  >
                    <span
                      className="grid h-8 w-8 shrink-0 place-items-center rounded-lg"
                      style={{
                        backgroundColor: active ? "var(--forest)" : "var(--paper-sunk)",
                        color: active ? "var(--lime)" : "var(--muted)",
                      }}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold leading-tight">{item.label}</span>
                      <span className="block truncate text-xs text-[var(--muted)]">{item.hint}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

const MOBILE_TABS: NavItem[] = [
  { href: "/errands", label: "Errands", hint: "", icon: Inbox },
  { href: "/beneficiary", label: "Approve", hint: "", icon: Fingerprint },
  { href: "/errands/new", label: "Send", hint: "", icon: Send },
  { href: "/agent", label: "Agent", hint: "", icon: Sparkles },
  { href: "/payee", label: "Payees", hint: "", icon: Building2 },
];

function AppFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[272px_1fr]">
      {/* Desktop sidebar */}
      <aside
        className="sticky top-0 hidden h-screen flex-col justify-between border-r px-4 py-6 lg:flex"
        style={{ backgroundColor: "var(--paper)" }}
      >
        <div>
          <Link href="/" className="block px-3">
            <IdiraWordmark />
          </Link>
          <Link
            href="/errands/new"
            className="btn btn-lime mt-7 w-full"
            style={{ padding: "0.85rem 1rem" }}
            aria-current={pathname === "/errands/new" ? "page" : undefined}
          >
            <Send className="h-4 w-4" />
            Send money
          </Link>
          <div className="mt-7">
            <SidebarNav pathname={pathname} />
          </div>
        </div>
        <div className="space-y-3 px-1">
          <NetworkBadge />
          <p className="px-2 text-[11px] leading-relaxed text-[var(--muted)]">
            Testnet demo. tUSD8 has no real-world value.{" "}
            <Link href="/security" className="underline">
              Security
            </Link>
          </p>
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-col">
        {/* Top bar */}
        <header
          className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b px-4 py-3 backdrop-blur sm:px-6 lg:justify-end lg:px-10"
          style={{ backgroundColor: "rgba(244, 242, 234, 0.85)" }}
        >
          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              className="grid h-9 w-9 place-items-center rounded-full border"
              style={{ backgroundColor: "var(--paper-elevated)" }}
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <Link href="/">
              <IdiraWordmark />
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex lg:hidden">
              <NetworkBadge compact />
            </span>
            <WalletControls />
          </div>
        </header>

        <main className="flex-1 pb-28 lg:pb-12">{children}</main>
      </div>

      {/* Mobile bottom tabs */}
      <nav
        aria-label="Primary"
        className="fixed inset-x-3 bottom-3 z-40 flex items-center justify-between rounded-2xl border px-2 py-1.5 lg:hidden"
        style={{ backgroundColor: "rgba(255,255,255,0.96)", boxShadow: "var(--shadow-float)" }}
      >
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = isActive(pathname, tab.href);
          const isSend = tab.href === "/errands/new";
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className="flex flex-1 flex-col items-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold"
              style={{ color: active ? "var(--forest)" : "var(--muted)" }}
            >
              <span
                className="grid place-items-center rounded-full"
                style={
                  isSend
                    ? { width: 40, height: 40, backgroundColor: "var(--forest)", color: "var(--lime)", marginTop: -14, boxShadow: "var(--shadow-float)" }
                    : { width: 28, height: 28, backgroundColor: active ? "var(--moss-soft)" : "transparent" }
                }
              >
                <Icon className="h-[18px] w-[18px]" />
              </span>
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {/* Mobile menu sheet */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0"
            style={{ backgroundColor: "rgba(13,31,22,0.35)" }}
            onClick={() => setMenuOpen(false)}
          />
          <div
            className="animate-rise absolute inset-y-0 left-0 flex w-[86%] max-w-sm flex-col justify-between overflow-y-auto px-4 py-5"
            style={{ backgroundColor: "var(--paper)" }}
          >
            <div>
              <div className="flex items-center justify-between px-3">
                <IdiraWordmark />
                <button
                  type="button"
                  onClick={() => setMenuOpen(false)}
                  className="grid h-9 w-9 place-items-center rounded-full border"
                  style={{ backgroundColor: "var(--paper-elevated)" }}
                  aria-label="Close menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <Link href="/errands/new" className="btn btn-lime mt-6 w-full">
                <Send className="h-4 w-4" />
                Send money
              </Link>
              <div className="mt-6">
                <SidebarNav pathname={pathname} onNavigate={() => setMenuOpen(false)} />
              </div>
            </div>
            <div className="mt-6 px-1">
              <NetworkBadge />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MarketingFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-30 backdrop-blur" style={{ backgroundColor: "rgba(244, 242, 234, 0.85)" }}>
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <Link href="/" aria-label="Idira home">
            <IdiraWordmark />
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-[var(--muted)] md:flex" aria-label="Site">
            <Link href="/#how" className="hover:text-[var(--ink)]">How it works</Link>
            <Link href="/#safety" className="hover:text-[var(--ink)]">Safety</Link>
            <Link href="/agent" className="hover:text-[var(--ink)]">Errand Agent</Link>
            <Link href="/ledger" className="hover:text-[var(--ink)]">Public ledger</Link>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/errands" className="btn btn-ghost btn-sm hidden sm:inline-flex">
              Open app
            </Link>
            <Link href="/errands/new" className="btn btn-primary btn-sm">
              Send money
            </Link>
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <SiteFooter />
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return isMarketingRoute(pathname) ? (
    <MarketingFrame>{children}</MarketingFrame>
  ) : (
    <AppFrame>{children}</AppFrame>
  );
}

export function SiteFooter() {
  return (
    <footer className="card-forest mx-3 mb-3 mt-16 rounded-[28px] px-6 py-12 text-sm sm:mx-4 sm:px-10">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-5">
        <div className="lg:col-span-2">
          <IdiraWordmark inverted />
          <p className="mt-4 max-w-sm leading-relaxed" style={{ color: "rgba(233,243,236,0.75)" }}>
            Money that knows why. Purpose-bound remittances on QDay Aevum Testnet. Testnet only:
            tUSD8 has no monetary value, and no third-party audit has been completed.
          </p>
        </div>
        {[
          {
            title: "Product",
            links: [
              ["/errands/new", "Send money"],
              ["/errands", "My Errands"],
              ["/beneficiary", "Guardian approvals"],
              ["/payee", "Payee console"],
            ],
          },
          {
            title: "Proof",
            links: [
              ["/ledger", "Public ledger"],
              ["/agent", "Errand Agent"],
              [AEVUM_EXPLORER_URL, "Aevum explorer"],
              ["/api/health", "Contract status"],
            ],
          },
          {
            title: "Trust",
            links: [
              ["/security", "Security"],
              ["/privacy", "Privacy"],
              ["/terms", "Terms of use"],
              ["/cookies", "Cookies"],
            ],
          },
        ].map((col) => (
          <div key={col.title}>
            <p className="text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: "var(--lime)" }}>
              {col.title}
            </p>
            <ul className="mt-3 space-y-2">
              {col.links.map(([href, label]) => (
                <li key={href}>
                  {href.startsWith("http") ? (
                    <a href={href} target="_blank" rel="noreferrer" className="hover:underline" style={{ color: "rgba(233,243,236,0.85)" }}>
                      {label}
                    </a>
                  ) : (
                    <Link href={href} className="hover:underline" style={{ color: "rgba(233,243,236,0.85)" }}>
                      {label}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </footer>
  );
}
