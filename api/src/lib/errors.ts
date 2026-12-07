export type ErrorCode =
  | "invalid_input"
  | "not_found"
  | "upstream_unavailable"
  | "upstream_rate_limited"
  | "rpc_unavailable"
  | "rate_limited"
  | "internal";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: ErrorCode,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
