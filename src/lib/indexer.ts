import { eq, desc } from "drizzle-orm";
import { keccak256, stringToBytes, type Address } from "viem";
import { ensureDbSchema, getDb, hasDatabase } from "@/db";
import { auditLog, claims, drafts, errands, indexerState, payees, relayerNonces } from "@/db/schema";
import { ERRAND_VAULT_ABI, PAYEE_REGISTRY_ABI } from "./abis";
import {
  AEVUM_CHAIN_ID,
  areContractsDeployed,
  getContractAddresses,
  getPublicClient,
} from "./chain";
import { purposeLabelFromHash } from "./format";
import type { RegistryCandidate } from "./cop";

export interface IndexedErrand {
  id: number;
  chainId: number;
  sender: string;
  guardian: string;
  purposeHash: string;
  purposeLabel: string;
  payeeCategory: number;
  payees: string[];
  initialAmount: string;
  balance: string;
  pendingAmount: string;
  perClaimCap: string;
  guardianThreshold: string;
  expiry: number;
  sealCommit: string;
  sealSpent: boolean;
  closed: boolean;
  copOverrideHash: string;
  status: string;
  txHash: string;
  blockNumber: number;
}

export interface IndexedClaim {
  claimId: number;
  errandId: number;
  payee: string;
  amount: string;
  invoiceRefHash: string;
  invoiceRefPlain?: string | null;
  status: "Pending" | "Settled" | "Rejected";
  reasonCode?: string | null;
  txHash: string;
  blockNumber: number;
}

export interface IndexedPayee extends RegistryCandidate {
  attestationHash: string;
  onChain: boolean;
}

export interface AuditEntry {
  id: string;
  actor: string;
  action: string;
  subject: string;
  payloadHash: string;
  metadata?: unknown;
  ts: string;
}

interface MemStore {
  lastBlock: number;
  errands: Map<number, IndexedErrand>;
  claims: Map<number, IndexedClaim>;
  payees: Map<string, IndexedPayee>;
  audit: AuditEntry[];
  nonces: Map<string, { txHash: string; status: string }>;
  drafts: Map<
    string,
    {
      draftId: string;
      author: string;
      paramsJson: unknown;
      citations: string[];
      diffText: string;
      createdAt: string;
    }
  >;
}

const globalForMem = globalThis as unknown as { __idiraMemStore?: MemStore };

function getMemStore(): MemStore {
  if (!globalForMem.__idiraMemStore) {
    globalForMem.__idiraMemStore = {
      lastBlock: 0,
      errands: new Map(),
      claims: new Map(),
      payees: new Map(),
      audit: [],
      nonces: new Map(),
      drafts: new Map(),
    };
  }
  return globalForMem.__idiraMemStore;
}

/**
 * Reference directory metadata used purely for CoP fuzzy name testing when contracts
 * are not yet deployed; clearly flagged onChain: false so the UI never fakes chain state.
 */
export const UNANCHORED_COP_REFERENCE: IndexedPayee[] = [
  {
    address: "0x1111111111111111111111111111111111110001",
    legalName: "Greenfield College Ltd",
    category: 1,
    status: "Active",
    attestationHash: keccak256(stringToBytes("CAC-GREENFIELD-001")),
    aliases: ["Greenfield College", "Greenfield College Ikorodu"],
    city: "Ikorodu, Lagos",
    onChain: false,
  },
  {
    address: "0x1111111111111111111111111111111111110002",
    legalName: "Ikorodu Community Pharmacy Ltd",
    category: 3,
    status: "Active",
    attestationHash: keccak256(stringToBytes("PCN-IKORODU-009")),
    aliases: ["Ikorodu Pharmacy", "Ikorodu Community Pharmacy"],
    city: "Ikorodu, Lagos",
    onChain: false,
  },
  {
    address: "0x1111111111111111111111111111111111110003",
    legalName: "St. Nicholas Clinic Lagos",
    category: 2,
    status: "Active",
    attestationHash: keccak256(stringToBytes("HEFAMAA-STNIC-014")),
    aliases: ["St Nicholas Clinic", "Saint Nicholas Clinic"],
    city: "Lagos Island, Lagos",
    onChain: false,
  },
  {
    address: "0x1111111111111111111111111111111111110004",
    legalName: "Adetola Properties Ltd",
    category: 4,
    status: "Active",
    attestationHash: keccak256(stringToBytes("LASRERA-ADETOLA-021")),
    aliases: ["Adetola Properties", "Adetola Estates"],
    city: "Yaba, Lagos",
    onChain: false,
  },
];

// rpc-test.qday.info rejects eth_getLogs ranges wider than 1,000 blocks.
const CHUNK_SIZE = 1000n;

export async function syncEventsOnDemand(): Promise<{
  synced: boolean;
  deployed: boolean;
  lastBlock: number;
  latestBlock: number;
  eventsProcessed: number;
}> {
  if (!areContractsDeployed()) {
    return {
      synced: false,
      deployed: false,
      lastBlock: 0,
      latestBlock: 0,
      eventsProcessed: 0,
    };
  }

  const addrs = getContractAddresses();
  const client = getPublicClient();
  const latestBlock = await client.getBlockNumber();

  let lastBlock = Number(addrs.deploymentBlock);
  const db = getDb();
  if (db) {
    await ensureDbSchema();
    const rows = await db
      .select()
      .from(indexerState)
      .where(eq(indexerState.key, "aevum_44005"));
    if (rows[0]) {
      lastBlock = Math.max(lastBlock, Number(rows[0].lastBlock) + 1);
    }
  } else {
    const mem = getMemStore();
    if (mem.lastBlock > 0) {
      lastBlock = Math.max(lastBlock, mem.lastBlock + 1);
    }
  }

  let from = BigInt(lastBlock);
  if (from > latestBlock) {
    return {
      synced: true,
      deployed: true,
      lastBlock: Number(latestBlock),
      latestBlock: Number(latestBlock),
      eventsProcessed: 0,
    };
  }

  let processed = 0;

  while (from <= latestBlock) {
    const to = from + CHUNK_SIZE - 1n > latestBlock ? latestBlock : from + CHUNK_SIZE - 1n;

    const [payeeLogs, vaultLogs] = await Promise.all([
      client.getLogs({
        address: addrs.payeeRegistry,
        events: PAYEE_REGISTRY_ABI.filter((x) => x.type === "event"),
        fromBlock: from,
        toBlock: to,
      }),
      client.getLogs({
        address: addrs.errandVault,
        events: ERRAND_VAULT_ABI.filter((x) => x.type === "event"),
        fromBlock: from,
        toBlock: to,
      }),
    ]);

    for (const log of payeeLogs) {
      processed += 1;
      await applyPayeeLog(log);
    }
    for (const log of vaultLogs) {
      processed += 1;
      await applyVaultLog(log);
    }

    from = to + 1n;
  }

  if (db) {
    await db
      .insert(indexerState)
      .values({ key: "aevum_44005", lastBlock: Number(latestBlock) })
      .onConflictDoUpdate({
        target: indexerState.key,
        set: { lastBlock: Number(latestBlock), updatedAt: new Date() },
      });
  } else {
    getMemStore().lastBlock = Number(latestBlock);
  }

  return {
    synced: true,
    deployed: true,
    lastBlock: Number(latestBlock),
    latestBlock: Number(latestBlock),
    eventsProcessed: processed,
  };
}

async function applyPayeeLog(log: any) {
  const db = getDb();
  const mem = getMemStore();
  const eventName = log.eventName as string;
  const args = log.args ?? {};

  if (eventName === "PayeeRegistered") {
    const address = (args.payoutAddress as string).toLowerCase() as Address;
    const item: IndexedPayee = {
      address,
      legalName: args.legalName as string,
      category: Number(args.category),
      attestationHash: args.attestationHash as string,
      status: "Active",
      aliases: [],
      onChain: true,
    };
    if (db) {
      await db
        .insert(payees)
        .values({
          address,
          legalName: item.legalName,
          category: item.category,
          attestationHash: item.attestationHash,
          status: item.status,
          copAliases: [],
        })
        .onConflictDoUpdate({
          target: payees.address,
          set: {
            legalName: item.legalName,
            category: item.category,
            attestationHash: item.attestationHash,
            status: "Active",
            updatedAt: new Date(),
          },
        });
    } else {
      mem.payees.set(address, item);
    }
    await recordAudit({
      id: `log-${log.transactionHash}-${log.logIndex}`,
      actor: "PayeeRegistry",
      action: "PAYEE_REGISTERED",
      subject: address,
      payloadHash: item.attestationHash,
      metadata: { legalName: item.legalName, category: item.category },
    });
  } else if (eventName === "PayeeSuspended") {
    const address = (args.payoutAddress as string).toLowerCase();
    if (db) {
      await db
        .update(payees)
        .set({ status: "Suspended", updatedAt: new Date() })
        .where(eq(payees.address, address));
    } else {
      const existing = mem.payees.get(address);
      if (existing) existing.status = "Suspended";
    }
    await recordAudit({
      id: `log-${log.transactionHash}-${log.logIndex}`,
      actor: "PayeeRegistry",
      action: "PAYEE_SUSPENDED",
      subject: address,
      payloadHash: args.reason as string,
    });
  } else if (eventName === "PayeeReactivated") {
    const address = (args.payoutAddress as string).toLowerCase();
    if (db) {
      await db
        .update(payees)
        .set({ status: "Active", updatedAt: new Date() })
        .where(eq(payees.address, address));
    } else {
      const existing = mem.payees.get(address);
      if (existing) existing.status = "Active";
    }
  }
}

async function applyVaultLog(log: any) {
  const db = getDb();
  const mem = getMemStore();
  const eventName = log.eventName as string;
  const args = log.args ?? {};
  const txHash = log.transactionHash as string;
  const blockNumber = Number(log.blockNumber ?? 0);

  if (eventName === "ErrandCreated") {
    const id = Number(args.id);
    const amount = (args.amount as bigint).toString();
    const purposeHash = args.purpose as string;
    const item: IndexedErrand = {
      id,
      chainId: AEVUM_CHAIN_ID,
      sender: (args.sender as string).toLowerCase(),
      guardian: (args.guardian as string).toLowerCase(),
      purposeHash,
      purposeLabel: purposeLabelFromHash(purposeHash),
      payeeCategory: Number(args.payeeCategory),
      payees: (args.payees as string[]).map((p) => p.toLowerCase()),
      initialAmount: amount,
      balance: amount,
      pendingAmount: "0",
      perClaimCap: (args.perClaimCap as bigint).toString(),
      guardianThreshold: (args.guardianThreshold as bigint).toString(),
      expiry: Number(args.expiry),
      sealCommit: args.sealCommit as string,
      sealSpent: false,
      closed: false,
      copOverrideHash: args.copOverride as string,
      status: "open",
      txHash,
      blockNumber,
    };
    if (db) {
      await db
        .insert(errands)
        .values(item)
        .onConflictDoNothing({ target: errands.id });
    } else {
      mem.errands.set(id, item);
    }
    await recordAudit({
      id: `log-${txHash}-${log.logIndex}`,
      actor: item.sender,
      action: "ERRAND_CREATED",
      subject: `errand:${id}`,
      payloadHash: item.sealCommit,
      metadata: { amount, purpose: item.purposeLabel, txHash },
    });
  } else if (eventName === "ClaimSubmitted") {
    const claimId = Number(args.claimId);
    const errandId = Number(args.id);
    const amount = BigInt(args.amount as bigint);
    const payee = (args.payee as string).toLowerCase();
    const invoiceRefHash = args.invoiceRefHash as string;

    const errand = await getErrandById(errandId);
    const threshold = BigInt(errand?.guardianThreshold ?? "0");
    const isPending = amount > threshold;

    const claimRow: IndexedClaim = {
      claimId,
      errandId,
      payee,
      amount: amount.toString(),
      invoiceRefHash,
      status: isPending ? "Pending" : "Settled",
      txHash,
      blockNumber,
    };

    if (db) {
      await db
        .insert(claims)
        .values(claimRow)
        .onConflictDoNothing({ target: claims.claimId });
      if (errand) {
        const nextBal = BigInt(errand.balance) - amount;
        const nextPending = isPending
          ? BigInt(errand.pendingAmount) + amount
          : BigInt(errand.pendingAmount);
        const nextStatus = isPending
          ? "pending"
          : nextBal === 0n && nextPending === 0n
            ? "exhausted"
            : "open";
        await db
          .update(errands)
          .set({
            balance: nextBal.toString(),
            pendingAmount: nextPending.toString(),
            status: nextStatus,
            updatedAt: new Date(),
          })
          .where(eq(errands.id, errandId));
      }
    } else {
      mem.claims.set(claimId, claimRow);
      if (errand) {
        const nextBal = BigInt(errand.balance) - amount;
        const nextPending = isPending
          ? BigInt(errand.pendingAmount) + amount
          : BigInt(errand.pendingAmount);
        errand.balance = nextBal.toString();
        errand.pendingAmount = nextPending.toString();
        errand.status = isPending
          ? "pending"
          : nextBal === 0n && nextPending === 0n
            ? "exhausted"
            : "open";
      }
    }
  } else if (eventName === "ClaimSettled") {
    const claimId = Number(args.claimId);
    const existing = await getClaimById(claimId);
    if (existing && existing.status === "Pending") {
      const errand = await getErrandById(existing.errandId);
      const amt = BigInt(existing.amount);
      if (db) {
        await db
          .update(claims)
          .set({ status: "Settled", txHash, updatedAt: new Date() })
          .where(eq(claims.claimId, claimId));
        if (errand) {
          const nextPending = BigInt(errand.pendingAmount) - amt;
          const nextStatus =
            BigInt(errand.balance) === 0n && nextPending === 0n ? "exhausted" : "open";
          await db
            .update(errands)
            .set({
              pendingAmount: nextPending.toString(),
              status: nextStatus,
              updatedAt: new Date(),
            })
            .where(eq(errands.id, errand.id));
        }
      } else {
        existing.status = "Settled";
        existing.txHash = txHash;
        if (errand) {
          const nextPending = BigInt(errand.pendingAmount) - amt;
          errand.pendingAmount = nextPending.toString();
          errand.status =
            BigInt(errand.balance) === 0n && nextPending === 0n ? "exhausted" : "open";
        }
      }
    }
    await recordAudit({
      id: `log-${txHash}-${log.logIndex}`,
      actor: (args.payee as string).toLowerCase(),
      action: "CLAIM_SETTLED",
      subject: `claim:${claimId}`,
      payloadHash: txHash,
      metadata: { amount: (args.amount as bigint).toString(), txHash },
    });
  } else if (eventName === "ClaimRefused") {
    const claimId = Number(args.claimId);
    const reasonCode = args.reasonCode as string;
    const existing = await getClaimById(claimId);
    if (existing && existing.status === "Pending") {
      const errand = await getErrandById(existing.errandId);
      const amt = BigInt(existing.amount);
      if (db) {
        await db
          .update(claims)
          .set({ status: "Rejected", reasonCode, txHash, updatedAt: new Date() })
          .where(eq(claims.claimId, claimId));
        if (errand) {
          const nextBal = BigInt(errand.balance) + amt;
          const nextPending = BigInt(errand.pendingAmount) - amt;
          await db
            .update(errands)
            .set({
              balance: nextBal.toString(),
              pendingAmount: nextPending.toString(),
              status: nextPending > 0n ? "pending" : "open",
              updatedAt: new Date(),
            })
            .where(eq(errands.id, errand.id));
        }
      } else {
        existing.status = "Rejected";
        existing.reasonCode = reasonCode;
        existing.txHash = txHash;
        if (errand) {
          errand.balance = (BigInt(errand.balance) + amt).toString();
          errand.pendingAmount = (BigInt(errand.pendingAmount) - amt).toString();
          errand.status = BigInt(errand.pendingAmount) > 0n ? "pending" : "open";
        }
      }
    }
    await recordAudit({
      id: `log-${txHash}-${log.logIndex}`,
      actor: "Guardian",
      action: "CLAIM_REFUSED",
      subject: `claim:${claimId}`,
      payloadHash: reasonCode,
    });
  } else if (eventName === "ErrandSwept") {
    const id = Number(args.id);
    if (db) {
      await db
        .update(errands)
        .set({
          balance: "0",
          pendingAmount: "0",
          closed: true,
          status: "swept",
          updatedAt: new Date(),
        })
        .where(eq(errands.id, id));
    } else {
      const e = mem.errands.get(id);
      if (e) {
        e.balance = "0";
        e.pendingAmount = "0";
        e.closed = true;
        e.status = "swept";
      }
    }
    await recordAudit({
      id: `log-${txHash}-${log.logIndex}`,
      actor: "Keeper",
      action: "ERRAND_SWEPT",
      subject: `errand:${id}`,
      payloadHash: txHash,
      metadata: { returned: (args.amount as bigint).toString(), txHash },
    });
  } else if (eventName === "ErrandReclaimed") {
    const id = Number(args.id);
    if (db) {
      await db
        .update(errands)
        .set({
          balance: "0",
          pendingAmount: "0",
          sealSpent: true,
          closed: true,
          status: "reclaimed",
          updatedAt: new Date(),
        })
        .where(eq(errands.id, id));
    } else {
      const e = mem.errands.get(id);
      if (e) {
        e.balance = "0";
        e.pendingAmount = "0";
        e.sealSpent = true;
        e.closed = true;
        e.status = "reclaimed";
      }
    }
    await recordAudit({
      id: `log-${txHash}-${log.logIndex}`,
      actor: "Sender",
      action: "ERRAND_RECLAIMED_PQ",
      subject: `errand:${id}`,
      payloadHash: txHash,
      metadata: { returned: (args.amount as bigint).toString(), txHash },
    });
  }
}

export async function listErrands(): Promise<IndexedErrand[]> {
  const db = getDb();
  if (db) {
    await ensureDbSchema();
    const rows = await db.select().from(errands).orderBy(desc(errands.id));
    return rows;
  }
  return Array.from(getMemStore().errands.values()).sort((a, b) => b.id - a.id);
}

export async function getErrandById(id: number): Promise<IndexedErrand | null> {
  const db = getDb();
  if (db) {
    await ensureDbSchema();
    const rows = await db.select().from(errands).where(eq(errands.id, id));
    return rows[0] ?? null;
  }
  return getMemStore().errands.get(id) ?? null;
}

export async function listClaimsForErrand(errandId?: number): Promise<IndexedClaim[]> {
  const db = getDb();
  if (db) {
    await ensureDbSchema();
    const rows = errandId
      ? await db
          .select()
          .from(claims)
          .where(eq(claims.errandId, errandId))
          .orderBy(desc(claims.claimId))
      : await db.select().from(claims).orderBy(desc(claims.claimId));
    return rows as IndexedClaim[];
  }
  const all = Array.from(getMemStore().claims.values());
  return (errandId ? all.filter((c) => c.errandId === errandId) : all).sort(
    (a, b) => b.claimId - a.claimId
  );
}

export async function getClaimById(claimId: number): Promise<IndexedClaim | null> {
  const db = getDb();
  if (db) {
    await ensureDbSchema();
    const rows = await db.select().from(claims).where(eq(claims.claimId, claimId));
    return (rows[0] as IndexedClaim | undefined) ?? null;
  }
  return getMemStore().claims.get(claimId) ?? null;
}

export async function listPayees(): Promise<IndexedPayee[]> {
  const db = getDb();
  if (db) {
    await ensureDbSchema();
    const rows = await db.select().from(payees);
    if (rows.length > 0) {
      return rows.map((r) => ({
        address: r.address as Address,
        legalName: r.legalName,
        category: r.category,
        attestationHash: r.attestationHash,
        status: r.status as "Active" | "Suspended",
        aliases: r.copAliases ?? [],
        onChain: true,
      }));
    }
  } else {
    const memList = Array.from(getMemStore().payees.values());
    if (memList.length > 0) return memList;
  }
  return areContractsDeployed() ? [] : UNANCHORED_COP_REFERENCE;
}

export async function recordAudit(entry: Omit<AuditEntry, "ts">) {
  const db = getDb();
  if (db) {
    await ensureDbSchema();
    await db
      .insert(auditLog)
      .values({
        id: entry.id,
        actor: entry.actor,
        action: entry.action,
        subject: entry.subject,
        payloadHash: entry.payloadHash,
        metadata: entry.metadata ?? null,
      })
      .onConflictDoNothing({ target: auditLog.id });
    return;
  }
  const mem = getMemStore();
  if (!mem.audit.some((a) => a.id === entry.id)) {
    mem.audit.unshift({ ...entry, ts: new Date().toISOString() });
    if (mem.audit.length > 200) mem.audit.length = 200;
  }
}

export async function listAuditLogs(limit = 50): Promise<AuditEntry[]> {
  const db = getDb();
  if (db) {
    await ensureDbSchema();
    const rows = await db
      .select()
      .from(auditLog)
      .orderBy(desc(auditLog.ts))
      .limit(limit);
    return rows.map((r) => ({
      id: r.id,
      actor: r.actor,
      action: r.action,
      subject: r.subject,
      payloadHash: r.payloadHash,
      metadata: r.metadata,
      ts: r.ts.toISOString(),
    }));
  }
  return getMemStore().audit.slice(0, limit);
}

export async function getRelayerNonceRecord(nonceKey: string) {
  const db = getDb();
  if (db) {
    await ensureDbSchema();
    const rows = await db
      .select()
      .from(relayerNonces)
      .where(eq(relayerNonces.nonceKey, nonceKey));
    return rows[0] ?? null;
  }
  return getMemStore().nonces.get(nonceKey) ?? null;
}

export async function saveRelayerNonceRecord(
  nonceKey: string,
  txHash: string,
  status: string
) {
  const db = getDb();
  if (db) {
    await ensureDbSchema();
    await db
      .insert(relayerNonces)
      .values({ nonceKey, txHash, status })
      .onConflictDoNothing({ target: relayerNonces.nonceKey });
    return;
  }
  getMemStore().nonces.set(nonceKey, { txHash, status });
}

export async function saveAgentDraft(draft: {
  draftId: string;
  author: string;
  paramsJson: unknown;
  citations: string[];
  diffText: string;
}) {
  const db = getDb();
  if (db) {
    await ensureDbSchema();
    await db.insert(drafts).values(draft).onConflictDoNothing({ target: drafts.draftId });
    return;
  }
  getMemStore().drafts.set(draft.draftId, {
    ...draft,
    createdAt: new Date().toISOString(),
  });
}

export async function getLedgerStats() {
  const [allErrands, allClaims, allPayees, logs] = await Promise.all([
    listErrands(),
    listClaimsForErrand(),
    listPayees(),
    listAuditLogs(100),
  ]);

  let totalSealedVolume = 0n;
  let totalDeliveredToPurpose = 0n;
  let totalReturned = 0n;
  let totalOpenOrPending = 0n;

  for (const e of allErrands) {
    const initial = BigInt(e.initialAmount);
    const bal = BigInt(e.balance);
    const pend = BigInt(e.pendingAmount);
    totalSealedVolume += initial;
    if (e.closed) {
      // Initial minus settled claims = returned
      const settledForErrand = allClaims
        .filter((c) => c.errandId === e.id && c.status === "Settled")
        .reduce((acc, c) => acc + BigInt(c.amount), 0n);
      totalReturned += initial - settledForErrand;
    } else {
      totalOpenOrPending += bal + pend;
    }
  }

  for (const c of allClaims) {
    if (c.status === "Settled") {
      totalDeliveredToPurpose += BigInt(c.amount);
    }
  }

  const claimsRefusedOnChain = allClaims.filter((c) => c.status === "Rejected").length;
  const attemptsRefusedOffChain = logs.filter(
    (l) => l.action === "CLAIM_ATTEMPT_REFUSED" || l.action === "COP_REFUSED"
  ).length;

  return {
    deployed: areContractsDeployed(),
    hasDatabase: hasDatabase(),
    errandsSealed: allErrands.length,
    activePayees: allPayees.filter((p) => p.status === "Active" && p.onChain).length,
    totalSealedVolume: totalSealedVolume.toString(),
    deliveredToPurpose: totalDeliveredToPurpose.toString(),
    fundsReturned: totalReturned.toString(),
    openBalance: totalOpenOrPending.toString(),
    claimsRefused: claimsRefusedOnChain + attemptsRefusedOffChain,
    claimsRefusedOnChain,
    attemptsRefusedOffChain,
  };
}
