// Checks the built page the way a visitor uses it: every image, anchor and local link resolves, the
// lightbox, copy, the demo guard and "See it in the demo" work, a deep link into the demo loads
// through 404.html, every demo page and row opens filled, and no page logs an error. TIMES=1 adds times.   node site/scripts/build.ts && node site/scripts/check.ts
import { chromium } from "playwright-core";
import { serve } from "./serve.ts";

const PORT = 3432;
const root = `http://localhost:${PORT}/job-hunt-kit/`;
const server = serve(PORT);
const browser = await chromium.launch({ channel: "chrome", args: ["--use-mock-keychain", "--password-store=basic"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ["clipboard-read", "clipboard-write"] });
const fails: string[] = [];
const t0 = Date.now();
const check = (ok: unknown, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`, process.env.TIMES ? `[${((Date.now() - t0) / 1000).toFixed(0)} s]` : "");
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

// The demo, clicked like a visitor: every rail page, every row on each page, and every link on the
// Pipeline. Each must land on the right path and fill its pane. A blank pane or a doubled base path
// is a failure.
const demo = await ctx.newPage();
demo.setDefaultTimeout(5000);
await demo.goto(`${root}demo/`);
await demo.waitForSelector(".rail");
const misses: string[] = [];
demo.on("response", (r) => r.url().includes("/api/") && r.status() >= 400 && misses.push(`${r.status()} ${r.url()}`));
// Calls the shim answers with an error never reach the network, so count them in the page.
await demo.evaluate(() => {
  const real = window.fetch;
  (window as any).misses = [];
  window.fetch = async (i, o) => {
    const r = await real(i, o);
    if (r.status >= 400) (window as any).misses.push(`${r.status} ${String(i)}`);
    return r;
  };
});
const bad = /File not found|Not in the demo|Something went wrong|Loading…/;
async function state() {
  await demo.waitForTimeout(500);
  return demo.evaluate((bad) => {
    const rail = document.querySelector(".rail") as HTMLElement | null;
    const pane = document.querySelector(".detail-pane, .inspector") as HTMLElement | null;
    const body = document.body.innerText;
    return {
      path: location.pathname,
      page: body.length - (rail?.innerText.length ?? 0),
      pane: pane?.innerText.length ?? -1,
      bad: new RegExp(bad).exec(body)?.[0],
    };
  }, bad.source);
}
const base = "/job-hunt-kit/demo";
const doubled = (p: string) => p.indexOf(base) !== p.lastIndexOf(base);
const rail = async (name: string) => {
  await demo.locator("a.nav-item", { hasText: name }).first().click();
  await demo.waitForTimeout(700);
};
const pages = { Pipeline: "", Postings: "/postings", Companies: "/companies", Claims: "/claims", Resumes: "/resumes", Research: "/research", Audits: "/audits" };
for (const [name, path] of Object.entries(pages)) {
  await rail(name);
  const s = await state();
  check(s.path.replace(/\/$/, "") === base + path && s.page > 400 && !s.bad, `demo ${name}: ${s.path}, ${s.page} chars${s.bad ? `, "${s.bad}"` : ""}`);
}
// Every row on each list page opens a filled detail pane.
async function rows(name: string, sel: string, prep?: () => Promise<void>) {
  await rail(name);
  if (prep) await prep();
  const n = await demo.locator(sel).count();
  const empty: string[] = [];
  for (let i = 0; i < n; i++) {
    const row = demo.locator(sel).nth(i);
    const label = ((await row.innerText()).split("\n")[0] || `row ${i + 1}`).slice(0, 40);
    await row.scrollIntoViewIfNeeded();
    await row.click({ timeout: 4000 }).catch(() => empty.push(`${label} (no click)`));
    const s = await state();
    if (doubled(s.path) || s.pane < 150 || s.bad) empty.push(`${label} (${s.pane} chars${s.bad ? `, "${s.bad}"` : ""})`);
  }
  check(n > 2 && !empty.length, `demo ${name}: ${n - empty.length} of ${n} rows open a filled pane ${empty.join("; ")}`);
}
await rows("Postings", "tbody tr", () => demo.locator("button.tab", { hasText: /^All/ }).click());
await rows("Companies", "button.cos-row");
await rows("Claims", "li.cr button.row-btn, li.cr .cr-main");
await rows("Resumes", "button.row-btn");
// Research runs and Pipeline links each change page; check each from a fresh start.
async function links(name: string, sel: string) {
  await rail(name);
  const hrefs = await demo.locator(sel).evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")!))]);
  const broken: string[] = [];
  for (const href of hrefs) {
    await rail(name);
    await demo.locator(`${sel}[href="${href}"]`).first().click({ timeout: 4000 }).catch(() => broken.push(`${href} (no click)`));
    const s = await state();
    if (doubled(s.path) || s.page < 300 || s.bad) broken.push(`${href} → ${s.path} (${s.page} chars${s.bad ? `, "${s.bad}"` : ""})`);
  }
  check(hrefs.length && !broken.length, `demo ${name}: ${hrefs.length - broken.length} of ${hrefs.length} links open a filled page ${broken.join("; ")}`);
}
await links("Research", "a.ri-row");
await links("Pipeline", `.main a[href^="${base}/"]:not([target])`);
// Inside the discovery run: each company and posting opens the preview pane.
await rail("Research");
await demo.locator("a.ri-row", { hasText: "Senior product and full-stack" }).click();
await demo.waitForTimeout(700);
const previews: string[] = [];
const runRows = demo.locator("button.group-head, .rn-results li");
const nRun = await runRows.count();
for (let i = 0; i < nRun; i++) {
  await runRows.nth(i).scrollIntoViewIfNeeded();
  await runRows.nth(i).click({ timeout: 4000 }).catch(() => previews.push(`row ${i + 1} (no click)`));
  const s = await state();
  const empty = await demo.getByText("to preview it here").count();
  if (empty || s.bad) previews.push(`row ${i + 1}${s.bad ? ` "${s.bad}"` : " shows no preview"}`);
}
check(nRun > 5 && !previews.length, `demo research run: ${nRun - previews.length} of ${nRun} rows open a preview ${previews.join("; ")}`);
// Every tab, filter and section button on each page leaves a filled page.
const blanked: string[] = [];
let pressed = 0;
for (const name of Object.keys(pages)) {
  await rail(name);
  const n = await demo.locator(".main button.tab, .main button.ch-link, .main button.seg").count();
  for (let i = 0; i < n; i++) {
    const b = demo.locator(".main button.tab, .main button.ch-link, .main button.seg").nth(i);
    if (!(await b.isVisible())) continue;
    const label = (await b.innerText()).replace(/\s+/g, " ").trim();
    await b.click({ timeout: 4000 }).catch(() => blanked.push(`${name} › ${label} (no click)`));
    pressed++;
    const s = await state();
    if (s.page < 400 || s.bad || !s.path.startsWith(base)) blanked.push(`${name} › ${label} (${s.page} chars${s.bad ? `, "${s.bad}"` : ""})`);
  }
}
check(pressed > 30 && !blanked.length, `demo: ${pressed} tabs and section buttons leave a filled page ${blanked.join("; ")}`);
const shimMisses = await demo.evaluate(() => (window as any).misses as string[]);
check(!shimMisses.length && !misses.length, `demo API calls all answered ${[...shimMisses, ...misses].join(" | ")}`);

check(!errors.length, `no console errors or failed requests ${errors.join(" | ")}`);
await browser.close();
server.close();
if (fails.length) {
  console.log(`\n${fails.length} failed`);
  process.exit(1);
}
