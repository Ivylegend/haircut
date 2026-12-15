import "server-only";

/** Solana mainnet's CAIP-2 id, which Actions clients use to pick the chain. */
export const SOLANA_MAINNET = "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp";

/** Headers every Solana Actions response carries: open CORS, as the spec requires, plus the version and chain. */
export const ACTIONS_HEADERS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET,POST,PUT,OPTIONS",
  "access-control-allow-headers":
    "Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids",
  "access-control-expose-headers": "X-Action-Version, X-Blockchain-Ids",
  "x-action-version": "2.4",
  "x-blockchain-ids": SOLANA_MAINNET,
  "content-type": "application/json",
};

export function actionJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: ACTIONS_HEADERS });
}

/** Errors in the Actions format: a message the Blink client shows. */
export function actionError(message: string, status = 400): Response {
  return actionJson({ message }, status);
}

export function actionOptions(): Response {
  return new Response(null, { status: 204, headers: ACTIONS_HEADERS });
}

/** Public mainnet RPC by default; set SOLANA_RPC_URL on the server for a private endpoint. Only used for a blockhash. */
export const SOLANA_RPC_URL = process.env.SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";

export const MEMO_PROGRAM_ID = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
