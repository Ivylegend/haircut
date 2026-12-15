import { actionJson, actionOptions } from "@/lib/actions";

/** Maps token pages to their Solana Action, so a Blink client can unfurl a shared /t/{mint} link. */
export function GET() {
  return actionJson({
    rules: [
      { pathPattern: "/t/*", apiPath: "/api/actions/t/*" },
      { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
    ],
  });
}

export const OPTIONS = actionOptions;
