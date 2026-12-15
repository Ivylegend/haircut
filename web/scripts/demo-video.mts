/**
 * Records the demo video from the live app: 1920x1080, captions and a pointer drawn over the page.
 *   npx tsx web/scripts/demo-video.mts [baseUrl] [outFile]
 * Frames come from Chrome's screencast (JPEG, quality 95) and are encoded with ffmpeg (H.264, CRF 16, 30 fps), with the
 * soundtrack from demo-music.mts mixed in at -16 LUFS.
 * Needs Google Chrome and ffmpeg on the PATH.
 *
 * Optional inserts after the "Record it on Solana" scene, for a real signature that a headless browser cannot make:
 *   CLIP=path/to/screen-recording.mov   a recording of signing in a wallet (CLIP_TRIM=start:end in seconds, CLIP_SPEED=1.5)
 *   STILL=path/to/solscan.png           the confirmed transaction, held for STILL_SECONDS (default 5)
 */
import { execFileSync } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium, type Page } from "@playwright/test";

const base = (process.argv[2] ?? "https://haircut-liart.vercel.app").replace(/\/$/, "");
const outFile = resolve(process.argv[3] ?? join(import.meta.dirname, "..", "..", "demo", "haircut-demo.mp4"));
const work = join(import.meta.dirname, "..", "..", "demo", ".frames");

const POPCAT = "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Overlay: caption bar, full-screen title card and a pointer. Lives in a shadow root on <html> and survives client navigation. */
const overlay = () => {
  const KEY = "__demo_state";
  const css = `
    :host { all: initial; }
    .cap { position: fixed; left: 48px; bottom: 44px; max-width: 760px; background: #15140f; color: #f7f5f0;
      padding: 18px 26px 20px 24px; border-left: 4px solid #c8402a; font-family: var(--font-sans), system-ui, sans-serif;
      opacity: 0; transform: translateY(10px); transition: opacity .35s cubic-bezier(.2,.7,.2,1), transform .35s cubic-bezier(.2,.7,.2,1); }
    .cap.on { opacity: 1; transform: none; }
    .cap b { display: block; font-size: 24px; line-height: 1.25; font-weight: 500; letter-spacing: -0.005em; }
    .cap span { display: block; margin-top: 6px; font-size: 16px; line-height: 1.4; color: #c9c3b5; }
    .card { position: fixed; inset: 0; background: #f7f5f0; color: #15140f; display: flex; flex-direction: column;
      justify-content: center; padding: 0 140px; opacity: 0; transition: opacity .5s ease; pointer-events: none; }
    .card.on { opacity: 1; }
    .card h1 { font-family: var(--font-serif), Georgia, serif; font-weight: 400; font-size: 132px; line-height: 1; margin: 0; letter-spacing: -0.02em; }
    .card p { font-family: var(--font-sans), system-ui, sans-serif; font-size: 30px; line-height: 1.35; margin: 28px 0 0; max-width: 900px; color: #4f4b41; }
    .card .rule { width: 120px; height: 4px; background: #c8402a; margin-top: 40px; }
    .card ul { list-style: none; margin: 36px 0 0; padding: 0; font-family: var(--font-mono), ui-monospace, monospace; font-size: 22px; line-height: 1.8; color: #15140f; }
    .ptr { position: fixed; left: 0; top: 0; width: 26px; height: 26px; transform: translate(-100px,-100px);
      transition: transform var(--d, 700ms) cubic-bezier(.45,0,.2,1); filter: drop-shadow(0 1px 1px rgba(0,0,0,.25)); }
    .ring { position: fixed; width: 36px; height: 36px; margin: -18px 0 0 -18px; border: 2px solid #c8402a; border-radius: 50%;
      opacity: 0; transform: scale(.4); }
    .ring.go { animation: ring .5s ease-out; }
    @keyframes ring { 0% { opacity: .9; transform: scale(.4); } 100% { opacity: 0; transform: scale(1.4); } }
  `;
  const mount = () => {
    if (document.getElementById("__demo")) return;
    const host = document.createElement("div");
    host.id = "__demo";
    host.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:none";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${css}</style>
      <div class="cap"><b></b><span></span></div>
      <div class="card"><h1></h1><p></p><div class="rule"></div><ul></ul></div>
      <div class="ring"></div>
      <svg class="ptr" viewBox="0 0 26 26"><path d="M4 2.5 21 12.2l-7.6 1.6-3.9 7.1z" fill="#15140f" stroke="#f7f5f0" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    document.documentElement.appendChild(host);
    const $ = (s: string) => root.querySelector(s) as HTMLElement;
    const save = (patch: Record<string, unknown>) => {
      const s = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
      sessionStorage.setItem(KEY, JSON.stringify({ ...s, ...patch }));
    };
    const api = {
      caption(title: string | null, sub = "") {
        const cap = $(".cap");
        if (!title) cap.classList.remove("on");
        else {
          ($(".cap b") as HTMLElement).textContent = title;
          ($(".cap span") as HTMLElement).textContent = sub;
          ($(".cap span") as HTMLElement).style.display = sub ? "block" : "none";
          cap.classList.add("on");
        }
        save({ caption: title ? [title, sub] : null });
      },
      card(title: string | null, sub = "", lines: string[] = []) {
        const card = $(".card");
        if (!title) card.classList.remove("on");
        else {
          $(".card h1").textContent = title;
          $(".card p").textContent = sub;
          $(".card ul").innerHTML = lines.map((l) => `<li>${l}</li>`).join("");
          card.classList.add("on");
        }
        save({ card: title ? [title, sub, lines] : null });
      },
      pointer(x: number, y: number, ms = 700) {
        const p = $(".ptr");
        p.style.setProperty("--d", `${ms}ms`);
        p.style.transform = `translate(${x - 4}px, ${y - 2}px)`;
        save({ pointer: [x, y] });
      },
      ring(x: number, y: number) {
        const r = $(".ring");
        r.style.left = `${x}px`;
        r.style.top = `${y}px`;
        r.classList.remove("go");
        void r.offsetWidth;
        r.classList.add("go");
      },
      scrollTo(y: number, ms = 1200) {
        const from = window.scrollY;
        const to = Math.max(0, Math.min(y, document.documentElement.scrollHeight - innerHeight));
        const t0 = performance.now();
        return new Promise<void>((done) => {
          const step = (t: number) => {
            const k = Math.min(1, (t - t0) / ms);
            const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
            window.scrollTo(0, from + (to - from) * e);
            if (k < 1) requestAnimationFrame(step);
            else done();
          };
          requestAnimationFrame(step);
        });
      },
    };
    (window as unknown as { __demo: typeof api }).__demo = api;
    // Restore state after a full page load, with transitions off for the first paint.
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? "{}");
    root.querySelectorAll<HTMLElement>(".cap,.card,.ptr").forEach((el) => (el.style.transition = "none"));
    if (s.card) api.card(...(s.card as [string, string, string[]]));
    if (s.caption) api.caption(...(s.caption as [string, string]));
    if (s.pointer) api.pointer(s.pointer[0], s.pointer[1], 0);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => root.querySelectorAll<HTMLElement>(".cap,.card,.ptr").forEach((el) => (el.style.transition = ""))),
    );
  };
  const start = () => {
    mount();
    new MutationObserver(() => mount()).observe(document.documentElement, { childList: true });
  };
  if (document.documentElement) start();
  else document.addEventListener("DOMContentLoaded", start);
};

type Demo = {
  caption(t: string | null, s?: string): void;
  card(t: string | null, s?: string, l?: string[]): void;
  pointer(x: number, y: number, ms?: number): void;
  ring(x: number, y: number): void;
  scrollTo(y: number, ms?: number): Promise<void>;
};
const demo = <K extends keyof Demo>(page: Page, fn: K, ...args: Parameters<Demo[K]>) =>
  page.evaluate(([fn, args]) => (window as unknown as { __demo: Record<string, (...a: unknown[]) => unknown> }).__demo[fn](...args), [
    fn,
    args,
  ] as const);

async function caption(page: Page, title: string | null, sub = "") {
  await demo(page, "caption", title, sub);
}

/** Moves the drawn pointer to the element's centre, then clicks it for real. */
async function clickOn(page: Page, selector: string, opts: { ms?: number; pause?: number } = {}) {
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  const box = (await el.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await demo(page, "pointer", x, y, opts.ms ?? 700);
  await sleep((opts.ms ?? 700) + 150);
  await demo(page, "ring", x, y);
  await page.mouse.click(x, y);
  await sleep(opts.pause ?? 400);
}

async function pointAt(page: Page, selector: string, ms = 700) {
  const box = (await page.locator(selector).first().boundingBox())!;
  await demo(page, "pointer", box.x + Math.min(box.width / 2, 120), box.y + box.height / 2, ms);
  await sleep(ms);
}

async function scrollToEl(page: Page, selector: string, offset = 90, ms = 1300) {
  const y = await page.locator(selector).first().evaluate((el, off) => el.getBoundingClientRect().top + window.scrollY - off, offset);
  await demo(page, "scrollTo", y, ms);
  await sleep(150);
}

// ---------------------------------------------------------------------------------------------------------------

await rm(work, { recursive: true, force: true });
await mkdir(work, { recursive: true });
await mkdir(join(outFile, ".."), { recursive: true });

const browser = await chromium.launch({ channel: "chrome", headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 4 / 3, reducedMotion: "no-preference" });
// tsx (esbuild) wraps named functions in __name(); give the page a no-op so the overlay can run there.
await context.addInitScript({ content: "window.__name = (f) => f;" });
await context.addInitScript(overlay);
const page = await context.newPage();

// Warm the caches so nothing loads on camera.
for (const p of ["/", "/watchlist?size=50000", `/t/${POPCAT}?size=50000`, "/validation", "/methodology", "/docs/api", "/wallet"]) {
  await page.goto(base + p, { waitUntil: "networkidle", timeout: 120_000 });
}
await page.goto(base + "/", { waitUntil: "networkidle" });
await page.evaluate(() => sessionStorage.clear());

const cdp = await context.newCDPSession(page);
const frames: { file: string; t: number }[] = [];
const writes: Promise<void>[] = [];
cdp.on("Page.screencastFrame", async (f) => {
  const file = join(work, `${String(frames.length).padStart(6, "0")}.jpg`);
  frames.push({ file, t: f.metadata.timestamp ?? Date.now() / 1000 });
  writes.push(writeFile(file, Buffer.from(f.data, "base64")));
  await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }).catch(() => {});
});

// Title card over the home page, then start recording.
await page.goto(base + "/", { waitUntil: "networkidle" });
await demo(page, "card", "Haircut", "What a long-tail Solana token is really worth as collateral.", []);
await sleep(600);
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 95, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
const t0 = Date.now();
await sleep(3800);

// 1. The problem.
await demo(page, "card", null);
await sleep(700);
await caption(page, "A quoted price is not what a lender gets back", "When a loan is liquidated, the collateral has to be sold into thin pools.");
await sleep(4200);

// 2. Worked example.
await scrollToEl(page, "#example-title", 40, 1600);
await caption(page, "$50,000 of BONK, priced live", "Slippage across every usable pool, a volatility buffer, concentration and a liquidator margin.");
await sleep(4200);
await demo(page, "scrollTo", await page.evaluate(() => window.scrollY + 380), 1400);
await caption(page, "Each line is a formula from the methodology", "The result is the amount a lender should actually lend.");
await sleep(3800);

// 3. Search any token.
await demo(page, "scrollTo", 0, 1200);
await caption(page, "Search any Solana token", "Powered by CoinGecko onchain search.");
const searchResp = page.waitForResponse((r) => r.url().includes("/v1/search?q=popcat"), { timeout: 30_000 });
await clickOn(page, 'input[type="search"]', { ms: 800 });
await page.keyboard.type("popcat", { delay: 120 });
// Pick the genuine POPCAT mint: copycats share the name and can rank above it.
const found = (await (await searchResp).json()) as { results?: { mint: string }[] };
const best = Math.max(0, (found.results ?? []).findIndex((r) => r.mint === POPCAT));
await page.locator('[role="option"]').first().waitFor({ timeout: 30_000 });
await caption(page, null); // keep the result list clear
await sleep(1400);
await clickOn(page, `[role="option"] >> nth=${best}`, { ms: 600, pause: 200 });
await page.waitForURL(/\/t\//, { timeout: 60_000 });
await page.getByText("Lendable", { exact: true }).first().waitFor({ timeout: 60_000 });
await sleep(400);

// 4. Token page.
await caption(page, "Quoted value against lendable value", "POPCAT: what a position would fetch if sold now, and what to lend against it.");
await sleep(4200);
await caption(page, "Size matters", "Bigger positions sell deeper into the pools, so the haircut grows.");
await clickOn(page, 'button:has-text("$250K")', { ms: 800, pause: 1400 });
await clickOn(page, 'button:has-text("$1M")', { ms: 600, pause: 2200 });
await clickOn(page, 'button:has-text("$10K")', { ms: 700, pause: 1800 });
await clickOn(page, 'button:has-text("$50K")', { ms: 500, pause: 600 });

await caption(page, "The proceeds curve", "The solid line is what a sale returns; the dashed line is the most you could borrow.");
await scrollToEl(page, "#curve-h", 80, 1500);
await sleep(3800);
await caption(page, "Every factor shows its share", "Slippage, volatility, concentration, authorities and price dispersion.");
await scrollToEl(page, "#factors-h", 80, 1300);
await sleep(3800);

// 4b. Crash simulator.
await caption(page, "Stress-test the loan", "Crash the price and pull liquidity. Compare Haircut's terms with a flat 75% loan on the quoted price.");
await scrollToEl(page, "#stress-h", 70, 1400);
await sleep(2600);
await clickOn(page, 'button:has-text("Collapse")', { ms: 800, pause: 2600 });
await clickOn(page, 'button:has-text("Crash")', { ms: 600, pause: 3000 });

// 4c. Record on Solana.
await caption(page, "Record it on Solana", "Sign a memo with your wallet: the assessment, timestamped onchain. Also a Solana Action for any Blink client.");
await scrollToEl(page, "#record-h", 160, 1200);
await sleep(4200);

// Inserts (CLIP, STILL) are spliced in here, at this point in the frame timeline.
const insertAtT = Date.now() / 1000; // screencast frame timestamps are epoch seconds too

// 4d. Solana reads and sharing.
await caption(page, "Read live from Solana", "Mint and freeze authority come from Solana RPC; data age and sources are always shown.");
await demo(page, "scrollTo", 0, 1300);
await pointAt(page, 'h2:has-text("Read from Solana")', 900);
await sleep(3200);
await caption(page, "Share any assessment", "Every token link unfurls as a card with its own figures.");
await pointAt(page, 'button:has-text("Share on X")', 800);
await sleep(2800);

// 5. Watchlist.
await caption(page, "The watchlist", "Long-tail tokens and tokenized stocks, ranked by haircut.");
await clickOn(page, 'header a[href="/watchlist"]', { ms: 800, pause: 300 });
await page.waitForURL(/\/watchlist/);
await page.getByText("Pool depth").first().waitFor({ timeout: 60_000 });
await sleep(3200);
await demo(page, "scrollTo", 520, 1800);
await sleep(1800);

// 6. Wallet.
await demo(page, "scrollTo", 0, 800);
await caption(page, "Your wallet's real borrowing power", "Connect read-only, with no signature, or paste any address.");
await clickOn(page, 'header a[href="/wallet"]', { ms: 800, pause: 300 });
await page.waitForURL(/\/wallet/);
await sleep(3800);

// 7. API.
await caption(page, "A risk feed for protocols", "The same numbers as JSON, with sources, timestamps and the exact model input.");
await clickOn(page, 'header a[href="/docs/api"]', { ms: 800, pause: 300 });
await page.waitForURL(/\/docs\/api/);
await sleep(2400);
await demo(page, "scrollTo", 420, 1600);
await sleep(2400);

// 8. Validation.
await demo(page, "scrollTo", 0, 700);
await caption(page, "Back-tested on 229 crashes", "Loans opened at the model's max LTV: 3 of 227 lost the lender money.");
await clickOn(page, 'header a[href="/validation"]', { ms: 800, pause: 300 });
await page.waitForURL(/\/validation/);
await sleep(3600);
await caption(page, "Weak spots are published too", "The one-day volatility buffer is exceeded on 1.75% of days, against 1% expected.");
await scrollToEl(page, "#var-h", 80, 1500);
await sleep(4200);

// 9. Methodology.
await demo(page, "scrollTo", 0, 700);
await caption(page, "Every formula, default and limit is documented", "Haircuts, tiers and LTVs are computed by Haircut, not provided by CoinGecko.");
await clickOn(page, 'header a[href="/methodology"]', { ms: 800, pause: 300 });
await page.waitForURL(/\/methodology/);
await sleep(3800);

// 9b. Dark theme.
await caption(page, "Light or dark", "The whole app has a dark theme; the header toggle remembers your choice.");
await clickOn(page, 'button[aria-label="Switch between light and dark theme"]', { ms: 700, pause: 2600 });

// Outro.
await caption(page, null);
await demo(page, "pointer", -100, -100, 0);
await demo(page, "card", "Haircut", "Know what collateral is really worth.", [
  "haircut-liart.vercel.app",
  "github.com/Ivylegend/haircut",
  "Data provided by CoinGecko",
]);
await sleep(5000);

await cdp.send("Page.stopScreencast");

/** A caption alone on a transparent 1920x1080 frame, in the same style as the recorded ones, for the inserts. */
async function captionPng(file: string, title: string, sub: string) {
  await page.evaluate(() => {
    document.body.style.visibility = "hidden";
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
  });
  await demo(page, "card", null);
  await demo(page, "pointer", -100, -100, 0);
  await caption(page, title, sub);
  await sleep(600);
  await page.screenshot({ path: file, omitBackground: true });
}
const CLIP = process.env.CLIP ? resolve(process.env.CLIP) : null;
const STILL = process.env.STILL ? resolve(process.env.STILL) : null;
const capClip = join(work, "cap-clip.png");
const capStill = join(work, "cap-still.png");
if (CLIP) await captionPng(capClip, "Signed with a real wallet", "Connect, press Sign and record, and approve the memo in the wallet. No funds move.");
if (STILL) await captionPng(capStill, "Recorded on Solana mainnet", "Solscan: success, finalized. Instruction 3 is the assessment memo; the wallet added its own fee and safety checks.");
const seconds = (Date.now() - t0) / 1000;
await sleep(500);
await browser.close();
await Promise.all(writes);

// Encode: each frame is held until the next one arrived.
const lines = ["ffconcat version 1.0"];
for (let i = 0; i < frames.length; i++) {
  const d = i + 1 < frames.length ? frames[i + 1].t - frames[i].t : 1;
  lines.push(`file '${frames[i].file}'`, `duration ${Math.max(d, 0.001).toFixed(4)}`);
}
lines.push(`file '${frames.at(-1)!.file}'`);
const list = join(work, "list.ffconcat");
await writeFile(list, lines.join("\n"));

const ff = (args: string[]) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });
const duration = (f: string) =>
  Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString().trim());
const NORM = "fps=30,format=yuv420p,setsar=1";
const X264 = ["-c:v", "libx264", "-preset", "slow", "-crf", "16", "-profile:v", "high", "-pix_fmt", "yuv420p", "-color_range", "tv"];
/** Fits a picture inside 1760x990 on the page colour, so a screen recording reads as an inset. */
const INSET = "scale=1760:990:force_original_aspect_ratio=decrease:flags=lanczos,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0xefebe2";

// 1. The recorded browser session, silent.
const main = join(work, "main.mp4");
ff([
  "-f", "concat", "-safe", "0", "-i", list,
  "-vf", `scale=1920:1080:force_original_aspect_ratio=decrease:flags=lanczos:in_range=full:out_range=limited,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=0xf7f5f0,${NORM}`,
  ...X264, main,
]);

// 2. Inserts, each 1920x1080 at 30 fps with its caption burned in.
const inserts: string[] = [];
if (CLIP) {
  const [from, to] = (process.env.CLIP_TRIM ?? "").split(":").map(Number);
  const speed = Number(process.env.CLIP_SPEED ?? 1) || 1;
  const out = join(work, "clip.mp4");
  ff([
    ...(Number.isFinite(from) && from! > 0 ? ["-ss", String(from)] : []),
    ...(Number.isFinite(to) && to! > 0 ? ["-to", String(to)] : []),
    "-i", CLIP, "-i", capClip,
    "-filter_complex", `[0:v]setpts=PTS/${speed},${INSET},${NORM}[v];[v][1:v]overlay=0:0,${NORM}[o]`,
    "-map", "[o]", "-an", ...X264, out,
  ]);
  inserts.push(out);
}
if (STILL) {
  const out = join(work, "still.mp4");
  const secs = Number(process.env.STILL_SECONDS ?? 5) || 5;
  ff([
    "-loop", "1", "-framerate", "30", "-t", String(secs), "-i", STILL, "-i", capStill,
    "-filter_complex", `[0:v]${INSET},${NORM}[v];[v][1:v]overlay=0:0,${NORM}[o]`,
    "-map", "[o]", "-an", ...X264, out,
  ]);
  inserts.push(out);
}

// 3. Splice the inserts in after the "Record it on Solana" scene.
let video = main;
if (inserts.length) {
  const cut = Math.max(0, insertAtT - frames[0].t);
  video = join(work, "spliced.mp4");
  const ins = inserts.flatMap((f) => ["-i", f]);
  const labels = inserts.map((_, i) => `[${i + 1}:v]`).join("");
  ff([
    "-i", main, ...ins,
    "-filter_complex",
    `[0:v]trim=0:${cut.toFixed(3)},setpts=PTS-STARTPTS[a];[0:v]trim=${cut.toFixed(3)},setpts=PTS-STARTPTS[b];[a]${labels}[b]concat=n=${inserts.length + 2}:v=1:a=0[v]`,
    "-map", "[v]", ...X264, video,
  ]);
}

// 4. Soundtrack composed to the final length, faded and brought to about -16 LUFS with a fixed gain and a limiter.
const length = duration(video);
const music = join(work, "music.wav");
execFileSync("npx", ["tsx", join(import.meta.dirname, "demo-music.mts"), length.toFixed(2), music], { stdio: "inherit" });
ff([
  "-i", video, "-i", music,
  "-map", "0:v", "-map", "1:a", "-c:v", "copy",
  "-af", `highpass=f=30,afade=t=in:d=1.2,afade=t=out:st=${(length - 3.5).toFixed(2)}:d=3.5,volume=-2.2dB,alimiter=limit=0.84:level=false`,
  "-c:a", "aac", "-b:a", "192k", "-shortest",
  "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
  "-movflags", "+faststart", outFile,
]);
console.log(`recorded ${frames.length} frames over ${seconds.toFixed(1)} s, ${inserts.length} insert(s), ${length.toFixed(1)} s in all -> ${outFile}`);
