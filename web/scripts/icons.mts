/**
 * Renders app/icon.svg to the PNG icons Next.js serves (favicon fallback and Apple touch icon).
 *   npx tsx web/scripts/icons.mts
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const app = join(import.meta.dirname, "..", "app");
const svg = await readFile(join(app, "icon.svg"), "utf8");
const browser = await chromium.launch({ channel: "chrome", headless: true });
for (const [file, size, pad] of [["icon.png", 32, 0], ["apple-icon.png", 180, 0]] as const) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${size - pad * 2}px;height:${size - pad * 2}px;margin:${pad}px}</style>${svg}`);
  await page.screenshot({ path: join(app, file), omitBackground: true });
  await page.close();
  console.log("saved", file);
}
await browser.close();
