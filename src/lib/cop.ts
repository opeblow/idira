import { keccak256, stringToBytes, type Address } from "viem";

export type CopVerdict = "Match" | "Close" | "None";

export interface RegistryCandidate {
  address: Address;
  legalName: string;
  category: number;
  status: "Active" | "Suspended";
  aliases?: string[];
  city?: string;
}

export interface CopResult {
  verdict: CopVerdict;
  score: number; // 0..1
  inputName: string;
  matchedPayee: RegistryCandidate | null;
  reason: string;
}

const STOP_SUFFIXES = new Set([
  "ltd",
  "limited",
  "plc",
  "inc",
  "llc",
  "nigeria",
  "ng",
]);

export function normalizeInstitutionName(raw: string): string {
  const tokens = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter((t) => !STOP_SUFFIXES.has(t));
  return tokens.join(" ").trim();
}

export function jaroWinkler(s1: string, s2: string): number {
  if (s1 === s2) return 1;
  if (!s1.length || !s2.length) return 0;

  const matchDistance = Math.floor(Math.max(s1.length, s2.length) / 2) - 1;
  const s1Matches = new Array<boolean>(s1.length).fill(false);
  const s2Matches = new Array<boolean>(s2.length).fill(false);

  let matches = 0;
  for (let i = 0; i < s1.length; i++) {
    const start = Math.max(0, i - matchDistance);
    const end = Math.min(i + matchDistance + 1, s2.length);
    for (let j = start; j < end; j++) {
      if (s2Matches[j] || s1[i] !== s2[j]) continue;
      s1Matches[i] = true;
      s2Matches[j] = true;
      matches++;
      break;
    }
  }
  if (matches === 0) return 0;

  let t = 0;
  let k = 0;
  for (let i = 0; i < s1.length; i++) {
    if (!s1Matches[i]) continue;
    while (!s2Matches[k]) k++;
    if (s1[i] !== s2[k]) t++;
    k++;
  }
  const jaro =
    (matches / s1.length + matches / s2.length + (matches - t / 2) / matches) / 3;

  let prefix = 0;
  for (let i = 0; i < Math.min(4, s1.length, s2.length); i++) {
    if (s1[i] === s2[i]) prefix++;
    else break;
  }
  return jaro + prefix * 0.1 * (1 - jaro);
}

export function runConfirmationOfPayee(
  inputName: string,
  candidates: RegistryCandidate[],
  requiredCategory?: number
): CopResult {
  const normInput = normalizeInstitutionName(inputName);
  if (!normInput) {
    return {
      verdict: "None",
      score: 0,
      inputName,
      matchedPayee: null,
      reason: "Payee name is empty.",
    };
  }

  let bestCandidate: RegistryCandidate | null = null;
  let bestScore = 0;
  let exactCanonical = false;

  for (const c of candidates) {
    if (c.status !== "Active") continue;
    if (requiredCategory && requiredCategory > 0 && c.category !== requiredCategory) {
      continue;
    }

    const namesToCheck = [c.legalName, ...(c.aliases ?? [])];
    for (const candidateName of namesToCheck) {
      const normCand = normalizeInstitutionName(candidateName);
      if (normInput === normCand) {
        bestCandidate = c;
        bestScore = 1;
        exactCanonical =
          inputName.trim().toLowerCase() === candidateName.trim().toLowerCase();
        break;
      }
      const jw = jaroWinkler(normInput, normCand);
      const inputTokens = new Set(normInput.split(" "));
      const candTokens = new Set(normCand.split(" "));
      let overlap = 0;
      for (const tok of inputTokens) {
        if (candTokens.has(tok)) overlap++;
      }
      const jaccard = overlap / new Set([...inputTokens, ...candTokens]).size;
      const combined = 0.7 * jw + 0.3 * jaccard;

      if (combined > bestScore) {
        bestScore = combined;
        bestCandidate = c;
      }
    }
    if (exactCanonical) break;
  }

  const rounded = Math.round(bestScore * 100) / 100;

  if (bestCandidate && (exactCanonical || bestScore >= 0.99)) {
    return {
      verdict: "Match",
      score: rounded,
      inputName,
      matchedPayee: bestCandidate,
      reason: `Exact registry match for ${bestCandidate.legalName}.`,
    };
  }

  if (bestCandidate && bestScore >= 0.72) {
    return {
      verdict: "Close",
      score: rounded,
      inputName,
      matchedPayee: bestCandidate,
      reason: `Bill says "${inputName}". Registry holds verified entity "${bestCandidate.legalName}". Explicit confirmation required.`,
    };
  }

  return {
    verdict: "None",
    score: rounded,
    inputName,
    matchedPayee: null,
    reason: "No verified active institution matched this payee name in the registry.",
  };
}

export function hashOverrideReason(reason: string): `0x${string}` {
  const trimmed = reason.trim();
  if (!trimmed) {
    return "0x0000000000000000000000000000000000000000000000000000000000000000";
  }
  return keccak256(stringToBytes(trimmed));
}
