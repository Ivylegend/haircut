import { assessmentMemo, formatPct, formatUsd } from "@haircut/model";
import { Connection, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { actionError, actionJson, actionOptions, MEMO_PROGRAM_ID, SOLANA_RPC_URL } from "@/lib/actions";
import { api } from "@/lib/api";
import { parseSize } from "@/lib/site";

/**
 * Solana Action for one token: GET describes the assessment for a Blink; POST returns a transaction that records it
 * onchain as a Memo signed by the user's wallet. The memo is the only instruction and moves no funds, so the cost
 * is the network fee.
 */

type Ctx = RouteContext<"/api/actions/t/[mint]">;

async function load(req: Request, ctx: Ctx) {
  const { mint: raw } = await ctx.params;
  const mint = decodeURIComponent(raw);
  const url = new URL(req.url);
  const size = parseSize(url.searchParams.get("size"));
  const res = await api.risk(mint, size);
  return { mint, size, url, res };
}

export async function GET(req: Request, ctx: Ctx) {
  const { mint, size, url, res } = await load(req, ctx);
  const origin = url.origin;
  const icon = `${origin}/t/${mint}/og?size=${Math.round(size)}`;
  if (!res.ok) {
    return actionJson({
      type: "action",
      icon,
      title: "Haircut",
      description: res.message,
      label: "Unavailable",
      disabled: true,
      error: { message: res.message },
    });
  }
  const r = res.data;
  const symbol = r.token.symbol ?? `${mint.slice(0, 4)}…`;
  const a = r.assessment;
  const report = `${origin}/t/${mint}?size=${Math.round(size)}`;
  if (!a) {
    return actionJson({
      type: "action",
      icon,
      title: `${symbol} as collateral`,
      description: `No lendable value at ${formatUsd(size)}: ${r.insufficient?.message ?? "not enough data."}`,
      label: "Nothing to record",
      disabled: true,
      links: { actions: [{ type: "external-link", label: "Open the full report", href: report }] },
    });
  }
  return actionJson({
    type: "action",
    icon,
    title: `${symbol}: ${formatUsd(a.lendableValueUsd)} lendable of ${formatUsd(a.quotedValueUsd)} quoted`,
    description:
      `Selling ${formatUsd(size)} of ${symbol} now would realise ${formatUsd(a.realizableValueUsd)}. After slippage, volatility, ` +
      `concentration and authority checks, Haircut removes ${formatPct(a.totalHaircut)} and would lend at most ${formatPct(a.maxLtv, 0)} ` +
      `(tier ${a.tier}, ${a.confidence} confidence). Record this assessment on Solana as a memo signed by your wallet. ` +
      `Computed by Haircut from CoinGecko onchain data.`,
    label: "Record on Solana",
    links: {
      actions: [
        { type: "transaction", label: `Record at ${formatUsd(size, { compact: true })}`, href: `/api/actions/t/${mint}?size=${Math.round(size)}` },
        {
          type: "transaction",
          label: "Record at another size",
          href: `/api/actions/t/${mint}?size={size}`,
          parameters: [{ type: "number", name: "size", label: "Position size in USD", required: true, min: 1, max: 1_000_000_000 }],
        },
        { type: "external-link", label: "Open the full report", href: report },
      ],
    },
  });
}

export async function POST(req: Request, ctx: Ctx) {
  let account: PublicKey;
  try {
    const body = (await req.json()) as { account?: unknown };
    account = new PublicKey(String(body.account ?? ""));
  } catch {
    return actionError("The request needs an account: the base58 public key of the wallet that will sign.");
  }
  const { mint, size, res } = await load(req, ctx);
  if (!res.ok) return actionError(res.message, res.status >= 400 && res.status < 500 ? res.status : 502);
  const r = res.data;
  if (!r.assessment) return actionError(r.insufficient?.message ?? "No lendable value to record for this token.");

  const memo = assessmentMemo({ mint, symbol: r.token.symbol, generatedAt: r.generatedAt }, r.assessment);
  let blockhash: { blockhash: string; lastValidBlockHeight: number };
  try {
    blockhash = await new Connection(SOLANA_RPC_URL, "confirmed").getLatestBlockhash();
  } catch {
    return actionError("The Solana RPC did not return a recent blockhash. Try again in a moment.", 503);
  }
  const tx = new Transaction({ feePayer: account, ...blockhash }).add(
    new TransactionInstruction({
      programId: new PublicKey(MEMO_PROGRAM_ID),
      keys: [{ pubkey: account, isSigner: true, isWritable: false }],
      data: Buffer.from(memo, "utf8"),
    }),
  );
  const transaction = tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString("base64");
  const symbol = r.token.symbol ?? "this token";
  return actionJson({
    type: "transaction",
    transaction,
    message: `Records ${formatUsd(size)} of ${symbol} at ${formatUsd(r.assessment.lendableValueUsd)} lendable (tier ${r.assessment.tier}) once you sign. Network fee only; no funds move.`,
  });
}

export const OPTIONS = actionOptions;
