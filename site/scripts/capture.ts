// Captures the page's screenshots from the live demo (the real app on the fictional example/ folder),
// then og.png and the touch icon from the built page. Uses your installed Google Chrome.
//   node site/scripts/build.ts && node site/scripts/capture.ts && node site/scripts/build.ts
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright-core";
import { serve } from "./serve.ts";

const site = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 3431;
const root = `http://localhost:${PORT}/job-hunt-kit/`;
const POSTING = "postings/brightpath-learning/senior-frontend-engineer-learner-experience.md";
const RESUME = "resumes/2026-12-15-brightpath-learning-senior-frontend-engineer-learner.md";

const server = serve(PORT);
const browser = await chromium.launch({ channel: "chrome", args: ["--use-mock-keychain", "--password-store=basic"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: "light" });
const page = await ctx.newPage();
const conv = await ctx.newPage();

// PNG from Playwright, WebP through a canvas in Chrome, so a reshoot needs no image tools.
async function save(name: string, png: Buffer) {
  const webp = await conv.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    c.getContext("2d")!.drawImage(img, 0, 0);
    return c.toDataURL("image/webp", 0.88).split(",")[1];
  }, png.toString("base64"));
  writeFileSync(join(site, "images", `${name}.webp`), Buffer.from(webp, "base64"));
  console.log(`images/${name}.webp`);
}

// The demo is a single-page app: load its shell once, then move the router.
async function go(p: Page, route: string) {
  if (!p.url().startsWith(`${root}demo/`)) {
    await p.goto(`${root}demo/`);
    await p.waitForSelector(".rail");
  }
  await p.evaluate((r) => {
    history.pushState(null, "", r);
    dispatchEvent(new PopStateEvent("popstate"));
  }, `/job-hunt-kit/demo${route}`);
  await p.waitForLoadState("networkidle");
  await p.waitForTimeout(600);
}
const clip = async (p: Page, sel: string, pad = 0) => {
  const b = (await p.locator(sel).first().boundingBox())!;
  return { x: Math.max(0, b.x - pad), y: Math.max(0, b.y - pad), width: b.width + 2 * pad, height: Math.min(b.height + 2 * pad, 900 - b.y + pad) };
};

await go(page, "/");
await save("pipeline", await page.screenshot());
await go(page, "/claims?ctx=acme&focus=ACME-01");
// Steps show tight crops: the panes the step is about, at a size that stays readable.
const from = async (sel: string, height: number) => {
  const b = (await page.locator(sel).first().boundingBox())!;
  return { x: b.x, y: 0, width: 1440 - b.x, height };
};
await save("claims", await page.screenshot({ clip: await from(".claims-list", 470) }));
await go(page, `/postings?status=all&fit=all&sel=${encodeURIComponent(POSTING)}`);
await save("postings", await page.screenshot({ clip: await from(".desk-list", 560) }));
await save("fit", await page.screenshot({ clip: await clip(page, ".detail-pane") }));
await page.getByRole("button", { name: "Apply with an agent" }).click();
await page.waitForSelector(".ask-pop");
await page.waitForTimeout(300);
await save("apply", await page.screenshot({ clip: await clip(page, ".detail-pane") }));
await page.keyboard.press("Escape");
await go(page, `/resumes?sel=${encodeURIComponent(RESUME)}`);
await save("resume", await page.screenshot({ clip: await from(".detail-pane", 560) }));

// og.png: the built page's own first view. The touch icon: the favicon at 180 px.
const og = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1, colorScheme: "light" });
await og.goto(root);
await og.waitForTimeout(2500);
writeFileSync(join(site, "og.png"), await og.screenshot());
const icon = await browser.newPage({ viewport: { width: 180, height: 180 } });
await icon.setContent(`<style>html,body{margin:0}</style><img src="${root}favicon.svg" width="180" height="180">`);
await icon.waitForTimeout(300);
writeFileSync(join(site, "images/apple-touch-icon.png"), await icon.screenshot());

await browser.close();
server.close();
