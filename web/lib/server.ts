import "server-only";
import { connection } from "next/server";
import { api } from "./api";

/** Server-side API access. Waits for a request so market data is never baked in at build time. */
export const serverApi = new Proxy(api, {
  get(target, prop: keyof typeof api) {
    const fn = target[prop];
    return async (...args: unknown[]) => {
      await connection();
      return (fn as (...a: unknown[]) => unknown)(...args);
    };
  },
}) as typeof api;
