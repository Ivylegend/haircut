/**
 * Captures the README screenshots into docs/screenshots/ from a running app (npm run dev at the repo root).
 *   npx tsx web/scripts/screenshots.mts [baseUrl]
 * Uses the locally installed Google Chrome, so no Playwright browser download is needed.
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const base = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const out = join(import.meta.dirname, "..", "..", "docs", "screenshots");
await mkdir(out, { recursive: true });

const shots: { file: string; path: string; waitFor: string; scrollTo?: string }[] = [
  { file: "1-token-page.png", path: "/t/7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr?size=50000", waitFor: "text=Lendable" },
  { file: "2-home-worked-example.png", path: "/", waitFor: "text=Room for the liquidator", scrollTo: "#example-title" },
  { file: "3-crash-simulator.png", path: "/t/7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr?size=50000", waitFor: "text=If the price crashes", scrollTo: "#stress-h" },
  { file: "4-validation.png", path: "/validation", waitFor: "text=Volatility buffer, day by day" },
];

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
for (const s of shots) {
  await page.goto(base + s.path, { waitUntil: "networkidle", timeout: 120_000 });
  await page.waitForSelector(s.waitFor, { timeout: 120_000 });
  if (s.scrollTo) await page.locator(s.scrollTo).evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 48));
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(out, s.file) });
  console.log("saved", s.file);
}
await browser.close();
