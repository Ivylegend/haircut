import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ApiError } from "../lib/errors.js";

/** Validation results are produced offline by scripts/validate.mts and committed to data/. */
export async function loadValidation(): Promise<unknown> {
  try {
    const raw = await readFile(join(process.cwd(), "data", "validation.json"), "utf8");
    return JSON.parse(raw) as unknown;
  } catch {
    throw new ApiError(404, "not_found", "No validation run has been published yet.");
  }
}
