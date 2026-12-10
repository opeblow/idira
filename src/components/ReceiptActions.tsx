"use client";

import { useState } from "react";
import { buildWhatsAppShareUrl } from "@/lib/format";
import { Download, Share2 } from "lucide-react";

export function ReceiptActions({
  errandId,
  purposeLabel,
}: {
  errandId: number;
  purposeLabel: string;
}) {
  const [copied, setCopied] = useState(false);

  function handleShareWhatsApp() {
    const url = `${window.location.origin}/r/${errandId}`;
    const shareUrl = buildWhatsAppShareUrl(
      `Proof of Errand #${errandId} (${purposeLabel}) on Idira: ${url}`
    );
    window.open(shareUrl, "_blank", "noopener,noreferrer");
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(`${window.location.origin}/r/${errandId}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="no-print flex flex-wrap gap-3 border-t px-6 py-5 sm:px-8" style={{ borderColor: "var(--rule)" }}>
      <button
        type="button"
        onClick={handleShareWhatsApp}
        className="cursor-pointer inline-flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium transition-editorial hover:opacity-90"
        style={{ backgroundColor: "var(--clay)", color: "#fff" }}
      >
        <Share2 className="h-4 w-4" />
        Share to family
      </button>
      <button
        type="button"
        onClick={() => window.print()}
        className="cursor-pointer inline-flex items-center justify-center gap-2 rounded-full border px-4 py-2.5 text-sm font-medium transition-editorial hover:opacity-80"
        style={{ backgroundColor: "var(--paper)" }}
      >
        <Download className="h-4 w-4" />
        Download PDF
      </button>
      <button
        type="button"
        onClick={() => void handleCopy()}
        className="cursor-pointer rounded-full border px-3 py-2.5 text-xs font-mono-hash"
        style={{ backgroundColor: "var(--paper)" }}
      >
        {copied ? "Copied URL" : "Copy link"}
      </button>
    </div>
  );
}
