import {
  bytesToHex,
  encodeAbiParameters,
  hexToBytes,
  keccak256,
  parseAbiParameters,
  stringToBytes,
  type Hex,
} from "viem";

const P256_N = BigInt(
  "0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551"
);
const P256_HALF_N = BigInt(
  "0x7fffffff800000007fffffffffffffffde737d56d38bcf4279dce5617e3192a8"
);

export interface PasskeyCredentialRecord {
  credentialIdB64: string;
  qx: Hex;
  qy: Hex;
  salt: Hex;
  guardianAddress?: string;
}

function bufferToBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToUint8Array(b64u: string): Uint8Array {
  const padded = b64u.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (b64u.length % 4)) % 4);
  const bin = atob(padded);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Extracts uncompressed P-256 (x, y) coordinates from a WebAuthn SPKI public key.
 * SPKI for P-256 ends with 0x04 || X(32) || Y(32) (65 bytes).
 */
export function extractP256CoordsFromSpki(spkiBytes: Uint8Array): { qx: Hex; qy: Hex } {
  const offset = spkiBytes.length - 65;
  if (offset < 0 || spkiBytes[offset] !== 0x04) {
    throw new Error("Unsupported passkey public key format; expected uncompressed P-256 SPKI");
  }
  const x = spkiBytes.slice(offset + 1, offset + 33);
  const y = spkiBytes.slice(offset + 33, offset + 65);
  return { qx: bytesToHex(x), qy: bytesToHex(y) };
}

/**
 * Parses a DER-encoded ECDSA signature into normalized low-s (r, s) 32-byte values
 * compatible with OpenZeppelin P256.verify().
 */
export function parseDerP256Signature(der: Uint8Array): { r: Hex; s: Hex } {
  let idx = 0;
  if (der[idx++] !== 0x30) throw new Error("Invalid DER signature sequence");
  idx++; // sequence length
  if (der[idx++] !== 0x02) throw new Error("Invalid DER R integer");
  const rLen = der[idx++];
  const rSlice = der.slice(idx, idx + rLen);
  idx += rLen;

  if (der[idx++] !== 0x02) throw new Error("Invalid DER S integer");
  const sLen = der[idx++];
  const sSlice = der.slice(idx, idx + sLen);

  const normalize32 = (arr: Uint8Array): Uint8Array => {
    const trimmed = arr[0] === 0 && arr.length > 32 ? arr.slice(arr.length - 32) : arr;
    const out = new Uint8Array(32);
    out.set(trimmed, 32 - Math.min(32, trimmed.length));
    return out;
  };

  const rBytes = normalize32(rSlice);
  const sBytes = normalize32(sSlice);

  let sVal = BigInt(bytesToHex(sBytes));
  if (sVal > P256_HALF_N) {
    sVal = P256_N - sVal;
  }
  const sHex = `0x${sVal.toString(16).padStart(64, "0")}` as Hex;
  return { r: bytesToHex(rBytes), s: sHex };
}

export async function createGuardianPasskey(label: string): Promise<PasskeyCredentialRecord> {
  if (typeof window === "undefined" || !window.PublicKeyCredential) {
    throw new Error("WebAuthn passkeys are not available in this browser.");
  }

  const userId = crypto.getRandomValues(new Uint8Array(16));
  const challenge = crypto.getRandomValues(new Uint8Array(32));

  const cred = (await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: { name: "Idira Guardian" },
      user: {
        id: userId,
        name: label || "beneficiary-guardian",
        displayName: label || "Idira Guardian",
      },
      pubKeyCredParams: [{ alg: -7, type: "public-key" }], // ES256 (P-256)
      authenticatorSelection: {
        userVerification: "required",
        residentKey: "preferred",
      },
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;

  if (!cred) throw new Error("Passkey creation was cancelled.");
  const response = cred.response as AuthenticatorAttestationResponse;
  const spki = response.getPublicKey?.();
  if (!spki) {
    throw new Error("Browser did not expose SPKI public key for ES256 passkey.");
  }

  const { qx, qy } = extractP256CoordsFromSpki(new Uint8Array(spki));
  const salt = keccak256(stringToBytes(`idira-guardian-${cred.id}`));

  return {
    credentialIdB64: bufferToBase64Url(cred.rawId),
    qx,
    qy,
    salt,
  };
}

export async function signChallengeWithPasskey(
  credentialIdB64: string,
  challengeBytes32: Hex
): Promise<Hex> {
  const challengeBytes = hexToBytes(challengeBytes32);
  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: challengeBytes.buffer.slice(
        challengeBytes.byteOffset,
        challengeBytes.byteOffset + challengeBytes.byteLength
      ) as ArrayBuffer,
      allowCredentials: [
        {
          id: base64UrlToUint8Array(credentialIdB64).buffer as ArrayBuffer,
          type: "public-key",
        },
      ],
      userVerification: "required",
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;

  if (!assertion) throw new Error("Passkey approval cancelled.");
  const resp = assertion.response as AuthenticatorAssertionResponse;
  const authData = new Uint8Array(resp.authenticatorData);
  const clientDataText = new TextDecoder().decode(resp.clientDataJSON);
  const challengeB64 = bufferToBase64Url(challengeBytes);

  const marker = `"challenge":"${challengeB64}"`;
  const idx = clientDataText.indexOf(marker);
  if (idx === -1) {
    throw new Error("Unable to locate challenge inside WebAuthn clientDataJSON.");
  }

  const splitStart = idx + `"challenge":"`.length;
  const pre = clientDataText.slice(0, splitStart);
  const post = clientDataText.slice(splitStart + challengeB64.length);
  const { r, s } = parseDerP256Signature(new Uint8Array(resp.signature));

  return encodeAbiParameters(
    parseAbiParameters("(bytes32 r, bytes32 s, bytes authenticatorData, string clientDataJSONPre, string clientDataJSONPost)"),
    [
      {
        r,
        s,
        authenticatorData: bytesToHex(authData),
        clientDataJSONPre: pre,
        clientDataJSONPost: post,
      },
    ]
  );
}
