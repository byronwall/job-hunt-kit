// Checks the built page the way a visitor uses it: every image, anchor and local link resolves, the
// lightbox, copy, the demo guard and "See it in the demo" work, a deep link into the demo loads
// through 404.html, and no page logs an error.   node site/scripts/build.ts && node site/scripts/check.ts
import { chromium } from "playwright-core";
import { serve } from "./serve.ts";

const PORT = 3432;
const root = `http://localhost:${PORT}/job-hunt-kit/`;
const server = serve(PORT);
const browser = await chromium.launch({ channel: "chrome", args: ["--use-mock-keychain", "--password-store=basic"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
const fails: string[] = [];
const check = (ok: unknown, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) fails.push(what);
};
const errors: string[] = [];
ctx.on("page", (p) => p.on("pageerror", (e) => errors.push(e.message)));
// The 404.html fallback logs its own 404 status; that one is expected.
ctx.on("console", (m) => m.type() === "error" && !m.location().url.includes("/demo/research/") && errors.push(`${m.text()} (${m.location().url})`));
ctx.on("requestfailed", (r) => errors.push(`failed: ${r.url()}`));
ctx.on("response", (r) => r.status() >= 400 && !r.url().includes("/demo/") && errors.push(`${r.status()}: ${r.url()}`));

const page = await ctx.newPage();
await page.goto(root, { waitUntil: "networkidle" });
for (const id of ["demo", "why", "how", "worth", "start", "skills", "built"]) check(await page.locator(`#${id}`).count(), `section #${id}`);

// Images: scroll through, so lazy images load, then check each decoded.
for (let y = 0; y < (await page.evaluate(() => document.body.scrollHeight)); y += 700) await page.evaluate((y) => scrollTo(0, y), y);
await page.waitForTimeout(800);
const broken = await page.evaluate(() => [...document.images].filter((i) => !i.closest("dialog") && getComputedStyle(i).display !== "none" && !(i.complete && i.naturalWidth)).map((i) => i.src));
check(!broken.length, `all images load ${broken.join(" ")}`);

// Anchors and local links.
const anchors = await page.evaluate(() => [...document.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute("href")!).filter((h) => h.length > 1 && !document.querySelector(h)));
check(!anchors.length, `anchors resolve ${anchors.join(" ")}`);
const locals = await page.evaluate(() => [...new Set([...document.querySelectorAll("a[href]")].map((a) => (a as HTMLAnchorElement).href).filter((h) => h.startsWith(location.origin) && !h.includes("#")))]);
for (const href of locals) {
  const r = await page.request.get(href);
  check(r.ok(), `link ${href.replace(root, "")} → ${r.status()}`);
}

// Copy keeps its width and copies the setup prompt.
const copy = page.locator("[data-copy='#setup-prompt']");
const w0 = (await copy.boundingBox())!.width;
await copy.click();
await page.waitForFunction(() => document.querySelector("[data-copy='#setup-prompt']")!.textContent === "Copied", null, { timeout: 2000 }).catch(() => null);
check((await copy.textContent()) === "Copied" && Math.abs((await copy.boundingBox())!.width - w0) < 0.5, "copy button confirms without a width change");
check((await page.evaluate(() => navigator.clipboard.readText())).startsWith("Set up the job-hunt kit"), "clipboard holds the setup prompt");

// Lightbox: fitted on open, zoom at a point, arrows step, Esc closes and focus returns.
await page.evaluate(() => scrollTo(0, 0));
const shot = page.locator("[data-shot]").first();
await shot.scrollIntoViewIfNeeded();
await shot.click();
const lb = page.locator(".lightbox");
check(await lb.evaluate((d: HTMLDialogElement) => d.open), "lightbox opens");
await page.waitForTimeout(300);
const fit = await page.evaluate(() => {
  const r = document.querySelector(".lb-stage img")!.getBoundingClientRect();
  return r.width <= innerWidth && r.height <= innerHeight && r.width > 600;
});
check(fit, "lightbox image fits the window");
check(await page.evaluate(() => document.activeElement?.classList.contains("lb-close")), "focus moves to Close");
const before = await page.evaluate(() => document.querySelector(".lb-stage img")!.getBoundingClientRect().width);
await page.mouse.click(720, 480);
await page.waitForTimeout(100);
const after = await page.evaluate(() => document.querySelector(".lb-stage img")!.getBoundingClientRect().width);
check(after > before * 1.4, `click zooms in (${Math.round(before)} → ${Math.round(after)} px)`);
const t1 = await page.locator(".lb-title").textContent();
await page.keyboard.press("ArrowRight");
check((await page.locator(".lb-title").textContent()) !== t1, "arrow key steps to the next screenshot");
await page.keyboard.press("Escape");
check(!(await lb.evaluate((d: HTMLDialogElement) => d.open)), "Esc closes the lightbox");

// Demo guard and "See it in the demo".
await page.evaluate(() => scrollTo(0, 0));
check(await page.locator(".demo-guard").isVisible(), "demo guard shows before a click");
await page.locator(".demo-guard").click();
check(!(await page.locator(".demo-guard").isVisible()), "a click lets the visitor use the demo");
await page.locator("#step-setup .try").click();
await page.waitForTimeout(1200);
const frameUrl = page.frames().find((f) => f.url().includes("/demo"))!.url();
check(frameUrl.endsWith("/demo/claims"), `"See the claims" moves the demo (${frameUrl.replace(root, "")})`);
const frame = page.frameLocator(".demo iframe");
check(await frame.getByText("All claims").count(), "the demo shows the Claims page");

// A deep link into the demo loads through 404.html.
const deep = await ctx.newPage();
await deep.goto(`${root}demo/research/2026-11-20-product-engineer-search`);
await deep.waitForSelector(".rail", { timeout: 8000 }).catch(() => null);
check(await deep.locator(".rail").count(), "a deep link (demo/research/<run>) loads the demo through 404.html");

check(!errors.length, `no console errors or failed requests ${errors.join(" | ")}`);
await browser.close();
server.close();
if (fails.length) {
  console.log(`\n${fails.length} failed`);
  process.exit(1);
}
