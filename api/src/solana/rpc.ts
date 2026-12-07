import { address, createSolanaRpc, isAddress, type Address } from "@solana/kit";
import { z } from "zod";
import { ApiError } from "../lib/errors.js";

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export function isSolanaAddress(s: string): boolean {
  return isAddress(s);
}

const MintInfo = z.object({
  decimals: z.number(),
  supply: z.string(),
  mintAuthority: z.string().nullable().optional(),
  freezeAuthority: z.string().nullable().optional(),
  isInitialized: z.boolean().optional(),
});

const ParsedMint = z.object({
  program: z.string(),
  parsed: z.object({ type: z.literal("mint"), info: MintInfo }),
});

const ParsedTokenAccount = z.object({
  program: z.string(),
  parsed: z.object({
    type: z.literal("account"),
    info: z.object({
      mint: z.string(),
      tokenAmount: z.object({ amount: z.string(), decimals: z.number(), uiAmountString: z.string().optional() }),
    }),
  }),
});

export interface MintReading {
  mint: string;
  program: "spl-token" | "spl-token-2022" | string;
  decimals: number;
  /** Raw supply in base units, as a decimal string. */
  supplyRaw: string;
  supply: number;
  mintAuthority: string | null;
  freezeAuthority: string | null;
}

export interface Holding {
  mint: string;
  amount: number;
  decimals: number;
}

export interface LargestAccounts {
  /** Share of supply in the 10 largest token accounts, 0..1. */
  top10Share: number;
  accounts: number;
}

/**
 * Solana reads used by Haircut. All are read-only JSON-RPC calls through @solana/kit, the
 * Solana Foundation's current JavaScript SDK.
 */
export class SolanaReader {
  private readonly rpc;

  constructor(url: string) {
    this.rpc = createSolanaRpc(url);
  }

  async getMint(mint: string): Promise<MintReading | null> {
    const res = await this.call(() =>
      this.rpc.getAccountInfo(address(mint), { encoding: "jsonParsed", commitment: "confirmed" }).send({ abortSignal: AbortSignal.timeout(6000) }),
    );
    const value = res.value;
    if (!value) return null;
    const parsed = ParsedMint.safeParse(value.data);
    if (!parsed.success) return null; // the address exists but is not a token mint
    const info = parsed.data.parsed.info;
    return {
      mint,
      program: parsed.data.program,
      decimals: info.decimals,
      supplyRaw: info.supply,
      supply: Number(info.supply) / 10 ** info.decimals,
      mintAuthority: info.mintAuthority ?? null,
      freezeAuthority: info.freezeAuthority ?? null,
    };
  }

  /** Concentration from the largest token ACCOUNTS (not owners). Pool vaults count as holders. */
  async getLargestAccounts(mint: string, supplyRaw: string): Promise<LargestAccounts> {
    const res = await this.call(
      () => this.rpc.getTokenLargestAccounts(address(mint), { commitment: "confirmed" }).send({ abortSignal: AbortSignal.timeout(5000) }),
      1,
    );
    const supply = BigInt(supplyRaw);
    const top = res.value.slice(0, 10).reduce((acc, a) => acc + BigInt(a.amount), 0n);
    return { top10Share: supply > 0n ? Number((top * 1_000_000n) / supply) / 1_000_000 : 0, accounts: res.value.length };
  }

  async getSolBalance(owner: string): Promise<number> {
    const res = await this.call(() => this.rpc.getBalance(address(owner), { commitment: "confirmed" }).send({ abortSignal: AbortSignal.timeout(6000) }));
    return Number(res.value) / 1e9;
  }

  /** Every non-zero SPL and Token-2022 balance held by a wallet. */
  async getHoldings(owner: string): Promise<Holding[]> {
    const out: Holding[] = [];
    for (const programId of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
      const res = await this.call(() =>
        this.rpc
          .getTokenAccountsByOwner(address(owner), { programId: programId as Address }, { encoding: "jsonParsed", commitment: "confirmed" })
          .send({ abortSignal: AbortSignal.timeout(10_000) }),
      );
      for (const acc of res.value) {
        const parsed = ParsedTokenAccount.safeParse(acc.account.data);
        if (!parsed.success) continue;
        const { mint, tokenAmount } = parsed.data.parsed.info;
        const amount = Number(tokenAmount.amount) / 10 ** tokenAmount.decimals;
        if (amount > 0) out.push({ mint, amount, decimals: tokenAmount.decimals });
      }
    }
    // Merge multiple accounts of the same mint.
    const merged = new Map<string, Holding>();
    for (const h of out) {
      const prev = merged.get(h.mint);
      merged.set(h.mint, prev ? { ...prev, amount: prev.amount + h.amount } : h);
    }
    return [...merged.values()];
  }

  private async call<T>(fn: () => Promise<T>, attempts = 2): Promise<T> {
    let last: unknown;
    for (let attempt = 0; attempt < attempts; attempt++) {
      try {
        return await fn();
      } catch (err) {
        last = err;
        if (attempt < attempts - 1) await new Promise((r) => setTimeout(r, 300 * 2 ** attempt));
      }
    }
    throw new ApiError(503, "rpc_unavailable", "The Solana RPC endpoint did not respond. Onchain checks are unavailable.", {
      cause: last instanceof Error ? last.message.slice(0, 200) : undefined,
    });
  }
}
