import { keccak256, stringToBytes, type Hex } from "viem";
import { AEVUM_EXPLORER_URL } from "./chain";

export const PURPOSE_OPTIONS = [
  { key: "SCHOOL_FEES", label: "School fees", category: 1 },
  { key: "MEDICATION", label: "Medication", category: 3 },
  { key: "CLINIC_CARE", label: "Clinic care", category: 2 },
  { key: "RENT", label: "Rent", category: 4 },
] as const;

export const CATEGORY_LABELS: Record<number, string> = {
  1: "School",
  2: "Clinic",
  3: "Pharmacy",
  4: "Landlord",
};

export function purposeHashFromKey(key: string): Hex {
  return keccak256(stringToBytes(key));
}

export function purposeLabelFromHash(hash: string): string {
  for (const opt of PURPOSE_OPTIONS) {
    if (purposeHashFromKey(opt.key).toLowerCase() === hash.toLowerCase()) {
      return opt.label;
    }
  }
  return "Purpose-bound Errand";
}

export function formatTusd8(
  rawAmount: bigint | string | number,
  options?: { showCurrency?: boolean }
): string {
  const val = typeof rawAmount === "bigint" ? rawAmount : BigInt(rawAmount || 0);
  const negative = val < 0n;
  const abs = negative ? -val : val;
  const whole = abs / 1_000_000n;
  const frac = (abs % 1_000_000n).toString().padStart(6, "0").slice(0, 2);
  const formatted = `${negative ? "-" : ""}${whole.toLocaleString("en-US")}.${frac}`;
  return options?.showCurrency === false ? formatted : `${formatted} tUSD8`;
}

export function parseTusd8(human: string): bigint {
  const cleaned = human.replace(/[^0-9.]/g, "").trim();
  if (!cleaned) return 0n;
  const [wholePart = "0", fracPart = ""] = cleaned.split(".");
  const paddedFrac = (fracPart + "000000").slice(0, 6);
  return BigInt(wholePart || "0") * 1_000_000n + BigInt(paddedFrac);
}

export function shortenHash(hash: string, left = 6, right = 4): string {
  if (!hash || hash.length <= left + right + 2) return hash;
  return `${hash.slice(0, left + 2)}...${hash.slice(-right)}`;
}

export function explorerTxUrl(txHash: string): string {
  return `${AEVUM_EXPLORER_URL}/tx/${txHash}`;
}

export function explorerAddressUrl(address: string): string {
  return `${AEVUM_EXPLORER_URL}/address/${address}`;
}

export function buildWhatsAppShareUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
