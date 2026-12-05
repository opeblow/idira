import { describe, expect, it } from "vitest";
import { keccak256, stringToBytes } from "viem";
import { runConfirmationOfPayee } from "../cop";
import { formatTusd8, parseTusd8 } from "../format";
import {
  WOTS_PROOF_BYTES,
  computePubSeed,
  computeReclaimDigest,
  deriveWotsKeypair,
  sealGeometryFromCommit,
  signWots,
  verifyWotsLocal,
} from "../wots";
import { UNANCHORED_COP_REFERENCE } from "../indexer";

describe("WOTS+ client prover & verifier", () => {
  it("produces 2176-byte proof matching Solidity layout and rejects tampering", () => {
    const sender = "0x1111111111111111111111111111111111111111";
    const vault = "0x2222222222222222222222222222222222222222";
    const nonce = keccak256(stringToBytes("nonce-1"));
    const masterSeed = keccak256(stringToBytes("master-secret-1"));
    const pubSeed = computePubSeed(sender, nonce, 44005, vault);

    const kp = deriveWotsKeypair(masterSeed, pubSeed);
    const digest = computeReclaimDigest(1, 44005, vault);
    const proof = signWots(kp, digest);

    expect((proof.length - 2) / 2).toBe(WOTS_PROOF_BYTES);
    expect(verifyWotsLocal(digest, kp.sealCommit, proof)).toBe(true);

    // Tamper 1 byte in proof
    const tampered = `${proof.slice(0, 100)}${proof[100] === "a" ? "b" : "a"}${proof.slice(101)}` as `0x${string}`;
    expect(verifyWotsLocal(digest, kp.sealCommit, tampered)).toBe(false);

    // Wrong digest
    expect(
      verifyWotsLocal(computeReclaimDigest(2, 44005, vault), kp.sealCommit, proof)
    ).toBe(false);
  });

  it("generates deterministic seal geometry from sealCommit", () => {
    const g1 = sealGeometryFromCommit("0xab12cd3400000000000000000000000000000000000000000000000000000000");
    const g2 = sealGeometryFromCommit("0xab12cd3400000000000000000000000000000000000000000000000000000000");
    expect(g1).toEqual(g2);
    expect(g1.spokes).toBeGreaterThanOrEqual(8);
  });
});

describe("Confirmation of Payee (CoP)", () => {
  it("distinguishes Match, Close (typo), and None", () => {
    const exact = runConfirmationOfPayee(
      "Greenfield College Ltd",
      UNANCHORED_COP_REFERENCE,
      1
    );
    expect(exact.verdict).toBe("Match");

    const close = runConfirmationOfPayee(
      "Greenfeild College Ltd",
      UNANCHORED_COP_REFERENCE,
      1
    );
    expect(close.verdict).toBe("Close");
    expect(close.matchedPayee?.legalName).toBe("Greenfield College Ltd");

    const none = runConfirmationOfPayee(
      "Fake Bursar Personal Account",
      UNANCHORED_COP_REFERENCE,
      1
    );
    expect(none.verdict).toBe("None");
  });
});

describe("tUSD8 formatting", () => {
  it("always formats with currency and parses 6 decimals", () => {
    expect(parseTusd8("4.20")).toBe(4_200_000n);
    expect(formatTusd8(4_200_000n)).toBe("4.20 tUSD8");
    expect(formatTusd8(3_800_000n)).toBe("3.80 tUSD8");
  });
});
