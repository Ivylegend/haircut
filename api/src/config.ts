import { z } from "zod";

const EnvSchema = z.object({
  COINGECKO_API_KEY: z.string().min(10, "COINGECKO_API_KEY is required (see api/.env.example)"),
  COINGECKO_BASE_URL: z.string().url().default("https://pro-api.coingecko.com/api/v3"),
  SOLANA_RPC_URL: z.string().url().default("https://api.mainnet-beta.solana.com"),
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default("0.0.0.0"),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  /** Upstream CoinGecko budget per minute. The Analyst plan allows 500; stay well under it. */
  CG_MAX_RPM: z.coerce.number().int().positive().max(450).default(250),
  /** Public API: requests per minute per IP. */
  PUBLIC_RPM: z.coerce.number().int().positive().default(60),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    // Report which variables are wrong, never their values.
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${issues}`);
  }
  return parsed.data;
}

export function corsOrigins(config: Config): string[] {
  return config.CORS_ORIGINS.split(",").map((s) => s.trim()).filter(Boolean);
}
