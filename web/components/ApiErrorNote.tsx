import type { ApiFailure } from "@/lib/api";
import { StateNote } from "./StateNote";

/** Maps API error codes to a designed message that says what happened and what to do. */
export function ApiErrorNote({ failure, subject }: { failure: ApiFailure; subject: string }) {
  switch (failure.error) {
    case "not_found":
      return (
        <StateNote title="No token at this address" tone="risk" role="alert">
          <p>{failure.message} Check the mint address, or search by name or symbol.</p>
        </StateNote>
      );
    case "invalid_input":
      return (
        <StateNote title="That address is not valid" tone="risk" role="alert">
          <p>{failure.message}</p>
        </StateNote>
      );
    case "rate_limited":
      return (
        <StateNote title="Too many requests" tone="risk" role="alert">
          <p>{failure.message} The public API allows a fixed number of requests per minute from each address.</p>
        </StateNote>
      );
    case "upstream_rate_limited":
      return (
        <StateNote title="Market data is busy" tone="risk" role="alert">
          <p>{failure.message} Haircut holds back rather than exceed CoinGecko&rsquo;s rate limit. Reload in a minute.</p>
        </StateNote>
      );
    case "rpc_unavailable":
      return (
        <StateNote title="Solana RPC unavailable" tone="risk" role="alert">
          <p>{failure.message} Reload in a minute.</p>
        </StateNote>
      );
    case "network":
      return (
        <StateNote title="The Haircut API is unreachable" tone="risk" role="alert">
          <p>{failure.message}</p>
        </StateNote>
      );
    default:
      return (
        <StateNote title={`Could not load ${subject}`} tone="risk" role="alert">
          <p>{failure.message}</p>
        </StateNote>
      );
  }
}
