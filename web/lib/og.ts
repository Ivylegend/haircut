import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** Share-card palette: the same tokens as globals.css. */
export const OG = {
  width: 1200,
  height: 630,
  paper: "#f7f5f0",
  paperSunk: "#efebe2",
  ink: "#15140f",
  ink2: "#4f4b41",
  ink3: "#6e695c",
  rule: "#d6d0c2",
  signal: "#b8381f",
  signalFill: "#c8402a",
  signalWash: "#f4e1da",
};

const FONT_DIR = join(process.cwd(), "assets", "fonts");
let fonts: Promise<{ name: string; data: Buffer; weight: 400 | 500; style: "normal" }[]> | null = null;

/** The site's three typefaces as WOFF, loaded once per server instance (see assets/fonts/LICENSE.txt). */
export function ogFonts() {
  fonts ??= Promise.all([
    readFile(join(FONT_DIR, "instrument-serif-latin-400-normal.woff")).then((data) => ({ name: "Serif", data, weight: 400 as const, style: "normal" as const })),
    readFile(join(FONT_DIR, "inter-tight-latin-400-normal.woff")).then((data) => ({ name: "Sans", data, weight: 400 as const, style: "normal" as const })),
    readFile(join(FONT_DIR, "inter-tight-latin-500-normal.woff")).then((data) => ({ name: "Sans", data, weight: 500 as const, style: "normal" as const })),
    readFile(join(FONT_DIR, "ibm-plex-mono-latin-400-normal.woff")).then((data) => ({ name: "Mono", data, weight: 400 as const, style: "normal" as const })),
  ]);
  return fonts;
}

/** Fetches a remote logo as a data URL so a slow or broken image host cannot fail the card. */
export async function logoDataUrl(url: string | null): Promise<string | null> {
  if (!url || !/^https:\/\//.test(url)) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(2500) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !/^image\/(png|jpe?g|gif|webp)/.test(type)) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > 600_000) return null;
    return `data:${type.split(";")[0]};base64,${buf.toString("base64")}`;
  } catch {
    return null;
  }
}

let coin: Promise<string> | null = null;
/** The favicon (app/icon.svg) as a data URL, so the cards carry the same mark. */
export function coinDataUrl() {
  coin ??= readFile(join(process.cwd(), "app", "icon.svg")).then((b) => `data:image/svg+xml;base64,${b.toString("base64")}`);
  return coin;
}

export const CACHE_HEADERS = { "cache-control": "public, max-age=300, s-maxage=600, stale-while-revalidate=3600" };
