import {
  bytesToHex,
  concatHex,
  encodePacked,
  hexToBytes,
  keccak256,
  type Address,
  type Hex,
} from "viem";

/**
 * WOTS+ (Winternitz One-Time Signature Plus) client prover & verifier.
 * Matches contracts/src/WotsVerifier.sol byte-for-byte:
 * - n = 32 bytes, w = 16 (base-16 nibbles)
 * - l1 = 64 message nibbles, l2 = 3 checksum nibbles, total l = 67 chains
 * - proof = pubSeed (32B) || sig[0..66] (67 * 32B) = 2176 bytes
 */
export const WOTS_W = 16;
export const WOTS_L1 = 64;
export const WOTS_L2 = 3;
export const WOTS_L = 67;
export const WOTS_PROOF_BYTES = 32 + 67 * 32;

/**
 * Copies bytes into an ArrayBuffer-backed Uint8Array so WebCrypto's
 * BufferSource typings (which reject ArrayBufferLike-backed views) accept it.
 */
function toBufferSource(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy;
}

export interface WotsKeypair {
  masterSeed: Hex;
  pubSeed: Hex;
  sk: Hex[];
  pk: Hex[];
  sealCommit: Hex;
}

/**
 * Derives the WOTS+ pubSeed from a random per-Errand salt. It must not be the
 * EIP-3009 nonce: that nonce commits to the Errand params (including sealCommit),
 * so deriving the seal from it would be circular.
 */
export function computePubSeed(
  sender: Address,
  sealSalt: Hex,
  chainId: number,
  vaultAddress: Address
): Hex {
  return keccak256(
    encodePacked(
      ["address", "bytes32", "uint256", "address"],
      [sender, sealSalt, BigInt(chainId), vaultAddress]
    )
  );
}

function chainStep(
  val: Hex,
  pubSeed: Hex,
  chainIdx: number,
  startStep: number,
  steps: number
): Hex {
  let cur = val;
  for (let s = startStep; s < startStep + steps; s++) {
    cur = keccak256(
      encodePacked(
        ["bytes32", "uint8", "uint8", "bytes32"],
        [pubSeed, chainIdx, s, cur]
      )
    );
  }
  return cur;
}

export function messageAndChecksumDigits(digest: Hex): number[] {
  const bytes = hexToBytes(digest);
  if (bytes.length !== 32) {
    throw new Error(`Expected 32-byte digest, got ${bytes.length}`);
  }
  const digits = new Array<number>(WOTS_L);
  let csum = 0;
  for (let k = 0; k < 32; k++) {
    const b = bytes[k];
    const hi = b >> 4;
    const lo = b & 0x0f;
    digits[2 * k] = hi;
    digits[2 * k + 1] = lo;
    csum += 15 - hi + (15 - lo);
  }
  digits[64] = (csum >> 8) & 0x0f;
  digits[65] = (csum >> 4) & 0x0f;
  digits[66] = csum & 0x0f;
  return digits;
}

export function deriveWotsKeypair(masterSeed: Hex, pubSeed: Hex): WotsKeypair {
  const sk: Hex[] = [];
  const pk: Hex[] = [];
  for (let i = 0; i < WOTS_L; i++) {
    const secret = keccak256(
      encodePacked(["bytes32", "bytes32", "uint8"], [masterSeed, pubSeed, i])
    );
    sk.push(secret);
    pk.push(chainStep(secret, pubSeed, i, 0, 15));
  }
  const packed = concatHex([pubSeed, ...pk]);
  const sealCommit = keccak256(packed);
  return { masterSeed, pubSeed, sk, pk, sealCommit };
}

export function signWots(kp: WotsKeypair, digest: Hex): Hex {
  const digits = messageAndChecksumDigits(digest);
  const sigChunks: Hex[] = [];
  for (let i = 0; i < WOTS_L; i++) {
    sigChunks.push(chainStep(kp.sk[i], kp.pubSeed, i, 0, digits[i]));
  }
  return concatHex([kp.pubSeed, ...sigChunks]);
}

export function verifyWotsLocal(
  digest: Hex,
  sealCommit: Hex,
  wotsProof: Hex
): boolean {
  const raw = hexToBytes(wotsProof);
  if (raw.length !== WOTS_PROOF_BYTES) return false;
  const pubSeed = bytesToHex(raw.slice(0, 32));
  const digits = messageAndChecksumDigits(digest);
  const pk: Hex[] = [];
  for (let i = 0; i < WOTS_L; i++) {
    const chunk = bytesToHex(raw.slice(32 + i * 32, 32 + (i + 1) * 32));
    pk.push(chainStep(chunk, pubSeed, i, digits[i], 15 - digits[i]));
  }
  const recoveredCommit = keccak256(concatHex([pubSeed, ...pk]));
  return recoveredCommit.toLowerCase() === sealCommit.toLowerCase();
}

export function computeReclaimDigest(
  errandId: bigint | number,
  chainId: number,
  vaultAddress: Address
): Hex {
  return keccak256(
    encodePacked(
      ["uint256", "string", "uint256", "address"],
      [BigInt(errandId), "RECLAIM", BigInt(chainId), vaultAddress]
    )
  );
}

/**
 * Generates deterministic geometric rings/spokes from the first bytes of sealCommit
 * so every Errand has a visually unique clay-red Quantum Seal stamp.
 */
export function sealGeometryFromCommit(sealCommit: string): {
  spokes: number;
  rings: number[];
  rotationDeg: number;
  notchMask: number;
} {
  const clean = sealCommit.replace(/^0x/, "").padEnd(64, "0");
  const b0 = parseInt(clean.slice(0, 2), 16);
  const b1 = parseInt(clean.slice(2, 4), 16);
  const b2 = parseInt(clean.slice(4, 6), 16);
  const b3 = parseInt(clean.slice(6, 8), 16);
  return {
    spokes: 8 + (b0 % 9),
    rings: [18 + (b1 % 5), 27 + (b2 % 4), 35],
    rotationDeg: Math.round((b3 / 255) * 45),
    notchMask: (b0 << 8) | b1,
  };
}

/**
 * Encrypts a WOTS+ master seed + pubSeed with AES-GCM (browser WebCrypto)
 * for local persistence or exportable recovery file fallback.
 */
export async function encryptWotsRecovery(
  payload: { masterSeed: Hex; pubSeed: Hex; sealCommit: Hex; errandNonce: Hex },
  passphrase: string
): Promise<string> {
  const enc = new TextEncoder();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 100_000, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"]
  );
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    enc.encode(JSON.stringify(payload))
  );
  return JSON.stringify(
    {
      version: 1,
      scheme: "WOTS+-SHA256-AESGCM",
      sealCommit: payload.sealCommit,
      salt: bytesToHex(salt),
      iv: bytesToHex(iv),
      ciphertext: bytesToHex(new Uint8Array(ct)),
    },
    null,
    2
  );
}

export async function decryptWotsRecovery(
  recoveryJson: string,
  passphrase: string
): Promise<{ masterSeed: Hex; pubSeed: Hex; sealCommit: Hex; errandNonce: Hex }> {
  const parsed = JSON.parse(recoveryJson) as {
    salt: Hex;
    iv: Hex;
    ciphertext: Hex;
  };
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  const key = await crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: toBufferSource(hexToBytes(parsed.salt)),
      iterations: 100_000,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["decrypt"]
  );
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: toBufferSource(hexToBytes(parsed.iv)) },
    key,
    toBufferSource(hexToBytes(parsed.ciphertext))
  );
  return JSON.parse(new TextDecoder().decode(pt));
}
