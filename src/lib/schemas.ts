import { z } from "zod";

export const addressSchema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{40}$/, "Invalid EVM address");

export const bytes32Schema = z
  .string()
  .regex(/^0x[a-fA-F0-9]{64}$/, "Invalid 32-byte hex value");

export const hexSchema = z
  .string()
  .regex(/^0x([a-fA-F0-9]{2})*$/, "Invalid hex payload");

export const invoiceExtractedSchema = z.object({
  payeeName: z.string().min(1),
  payeeConfidence: z.number().min(0).max(1),
  amountTusd8: z.string().min(1),
  amountConfidence: z.number().min(0).max(1),
  invoiceRef: z.string().min(1),
  refConfidence: z.number().min(0).max(1),
  dueDate: z.string(),
  dueDateConfidence: z.number().min(0).max(1),
  category: z.enum(["SCHOOL_FEES", "MEDICATION", "CLINIC_CARE", "RENT"]),
  payoutHint: z.string().optional(),
  sourceMethod: z.enum(["gemini-vision", "local-parser"]),
  injectionWarning: z.string().optional(),
});

export const copVerifyRequestSchema = z.object({
  payeeName: z.string().min(1).max(160),
  category: z.number().int().min(0).max(4).optional(),
  errandDraftMode: z.boolean().optional(),
});

export const relayCreateSchema = z.object({
  action: z.literal("createWithAuthorization"),
  params: z.object({
    sender: addressSchema,
    guardian: addressSchema,
    purposeKey: z.enum(["SCHOOL_FEES", "MEDICATION", "CLINIC_CARE", "RENT"]),
    payeeCategory: z.number().int().min(1).max(4),
    payees: z.array(addressSchema).min(1).max(20),
    amount: z.string().regex(/^\d+$/),
    perClaimCap: z.string().regex(/^\d+$/),
    guardianThreshold: z.string().regex(/^\d+$/),
    expiry: z.number().int().positive(),
    sealCommit: bytes32Schema,
    copOverrideReason: z.string().max(240).optional(),
    copOverrideHash: bytes32Schema.optional(),
  }),
  auth: z.object({
    from: addressSchema,
    to: addressSchema,
    value: z.string().regex(/^\d+$/),
    validAfter: z.number().int().min(0),
    validBefore: z.number().int().positive(),
    nonce: bytes32Schema,
    v: z.number().int().min(27).max(28),
    r: bytes32Schema,
    s: bytes32Schema,
  }),
});

export const relaySweepSchema = z.object({
  action: z.literal("sweep"),
  errandId: z.string().regex(/^\d+$/),
});

export const relayPasskeySchema = z.object({
  action: z.literal("executeWithPasskey"),
  accountAddress: addressSchema,
  dest: addressSchema,
  value: z.literal("0"),
  data: hexSchema.refine((d) => d.length <= 2 + 2 * 256, "Call data too long"),
  signature: hexSchema.refine((d) => d.length <= 2 + 2 * 4096, "Signature too long"),
  // The passkey's public key and salt let the relayer prove accountAddress is a
  // PasskeyGuardianFactory account (CREATE2) and deploy it on first use.
  passkey: z.object({
    qx: bytes32Schema,
    qy: bytes32Schema,
    salt: bytes32Schema,
  }),
});

export const relayRejectRefusalLogSchema = z.object({
  action: z.literal("logRefusedAttempt"),
  actor: z.string().min(1).max(80),
  subject: z.string().min(1).max(80),
  reason: z.string().min(1).max(240),
});

export const relayPayloadSchema = z.discriminatedUnion("action", [
  relayCreateSchema,
  relaySweepSchema,
  relayPasskeySchema,
  relayRejectRefusalLogSchema,
]);

export const agentDraftRequestSchema = z.object({
  prompt: z.string().min(4).max(1000),
  sender: addressSchema.optional(),
  invoiceText: z.string().max(4000).optional(),
});
