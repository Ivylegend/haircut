import { SOLANA_RPC_URL } from "@/lib/actions";

/**
 * Same-origin relay to Solana RPC for the "Record on Solana" button. Browsers are often refused by the public
 * endpoint (403), so the wallet adapter's connection points here. Only the methods that flow needs are forwarded,
 * one request at a time, and nothing here holds a key or signs anything: transactions arrive already signed.
 */
const ALLOWED = new Set(["sendTransaction", "getLatestBlockhash", "getSignatureStatuses", "getBlockHeight", "getHealth"]);
const MAX_BYTES = 16_384;

const rpcError = (id: unknown, message: string, status = 400) =>
  Response.json({ jsonrpc: "2.0", id: id ?? null, error: { code: -32600, message } }, { status });

export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > MAX_BYTES) return rpcError(null, "Request too large.", 413);
  let body: { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    return rpcError(null, "Invalid JSON.");
  }
  if (Array.isArray(body) || typeof body !== "object" || body === null) return rpcError(null, "Send one JSON-RPC request.");
  if (typeof body.method !== "string" || !ALLOWED.has(body.method)) return rpcError(body.id, "Method not allowed by this relay.", 403);
  try {
    const res = await fetch(SOLANA_RPC_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: body.id ?? 1, method: body.method, params: body.params ?? [] }),
      signal: AbortSignal.timeout(20_000),
    });
    return new Response(await res.text(), { status: res.status, headers: { "content-type": "application/json" } });
  } catch {
    return rpcError(body.id, "The Solana RPC did not respond.", 502);
  }
}
