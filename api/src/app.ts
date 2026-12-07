import Fastify, { type FastifyInstance } from "fastify";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import { corsOrigins, type Config } from "./config.js";
import { ApiError } from "./lib/errors.js";
import { openApiDocument } from "./routes/openapi.js";
import { v1Routes } from "./routes/v1.js";
import type { Services } from "./services.js";

export const API_VERSION = "1.0.0";

export interface AppOptions {
  config: Config;
  services: Services;
  logger?: boolean;
}

export async function buildApp({ config, services, logger = true }: AppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: logger
      ? {
          level: config.LOG_LEVEL,
          // Never log headers or query strings that could carry secrets.
          serializers: { req: (req) => ({ method: req.method, url: req.url.split("?")[0] }) },
        }
      : false,
    trustProxy: true,
  });

  const allowed = new Set(corsOrigins(config));
  await app.register(cors, {
    origin: (origin, cb) => {
      // Non-browser clients (curl, servers) send no Origin header.
      if (!origin || allowed.has(origin)) return cb(null, true);
      cb(null, false);
    },
    methods: ["GET", "POST", "OPTIONS"],
  });

  await app.register(rateLimit, {
    max: config.PUBLIC_RPM,
    timeWindow: "1 minute",
    allowList: (req) => req.url === "/health",
    errorResponseBuilder: (_req, ctx) => ({
      statusCode: 429,
      error: "rate_limited",
      message: `Too many requests. Limit is ${ctx.max} per minute per IP; retry in ${Math.ceil(ctx.ttl / 1000)}s.`,
    }),
  });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof ApiError) {
      return reply.status(err.status).send({ error: err.code, message: err.message, details: err.details });
    }
    const e = err as { statusCode?: number; message?: string };
    const status = e.statusCode ?? 500;
    if (status === 429) return reply.status(429).send(err);
    if (status >= 400 && status < 500) {
      return reply.status(status).send({ error: "bad_request", message: e.message ?? "Bad request." });
    }
    app.log.error({ err }, "unhandled error");
    return reply.status(500).send({ error: "internal", message: "Unexpected server error." });
  });

  app.get("/health", async () => ({
    status: "ok",
    version: API_VERSION,
    time: new Date().toISOString(),
    upstreamCallsLastMinute: services.limiter.used,
    cacheEntries: services.cache.size,
  }));
  app.get("/openapi.json", async () => openApiDocument());
  app.get("/", async () => ({ name: "Haircut API", version: API_VERSION, docs: "/openapi.json", health: "/health" }));
  await app.register(v1Routes, { services });

  return app;
}
