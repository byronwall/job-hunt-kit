// Render a resume Markdown file to HTML and a Letter PDF in tmp/, print the page count, and check
// the layout every resume needs:
// - Fill the page: the body must use at least FILL_MIN of the page height.
// - No dangling lines: a bullet or paragraph that wraps must fill at least SHORT_MAX of its last line.
//   Fix one by cutting it to one line, adding real content until the last line is at least half full,
//   or splitting it into two full bullets.
// Exit code: 1 when the page count is not 1, 2 when a layout check fails.
// Run from the data folder with permission for Chrome to launch (it uses the installed Google Chrome):
// node <kit>/scripts/resume-pdf.ts resumes/<file>.md [--keep-cites]
// Codex: request permission for each invocation with sandbox_permissions: "require_escalated".
// Output files in tmp/ use the input basename and are overwritten.
// The Markdown-to-HTML step lives in src/lib/resume-html.ts, shared with the app's /api/resume-pdf.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { launchChrome, PAGE_VIEWPORT, resumeHtml } from "../src/lib/resume-html.ts";

const src = process.argv[2];
if (!src) throw Error("usage: node scripts/resume-pdf.ts <resume.md> [--keep-cites]");
const keep = process.argv.includes("--keep-cites");
const name = basename(src, ".md");

mkdirSync("tmp", { recursive: true });
const htmlPath = resolve(`tmp/${name}.html`);
const pdfPath = resolve(`tmp/${name}.pdf`);
writeFileSync(htmlPath, resumeHtml(readFileSync(src, "utf8"), name, keep));

const browser = await launchChrome();
const page = await browser.newPage({ viewport: PAGE_VIEWPORT });
await page.goto(`file://${htmlPath}`);
await page.emulateMedia({ media: "print" });
const used = await page.evaluate(() => document.body.scrollHeight);
const FILL_MIN = 0.93;
const SHORT_MAX = 0.3; // under 30%: one to three words, the dangling words a reader notices
// Each wrapped bullet or paragraph: its line count, how full its last line is, and the words on it.
const wraps = await page.evaluate(() => {
  const out: { text: string; lines: number; fill: number; words: string[] }[] = [];
  for (const el of document.querySelectorAll("li, body > p:not(h1 + p), h3 + p")) {
    const words: { top: number; right: number; w: string }[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const t = n.textContent ?? "";
      for (const m of t.matchAll(/\S+/g)) {
        const r = document.createRange();
        r.setStart(n, m.index!);
        r.setEnd(n, m.index! + m[0].length);
        const b = r.getBoundingClientRect();
        if (b.width) words.push({ top: Math.round(b.top), right: b.right, w: m[0] });
      }
    }
    const tops = [...new Set(words.map((x) => x.top))].sort((a, b) => a - b);
    if (tops.length < 2) continue;
    const box = el.getBoundingClientRect();
    const left = Math.min(...words.filter((x) => x.top === tops[0]).map(() => box.left + parseFloat(getComputedStyle(el).paddingLeft || "0")));
    const last = words.filter((x) => x.top === tops[tops.length - 1]);
    const fill = (Math.max(...last.map((x) => x.right)) - left) / (box.right - left);
    out.push({ text: (el.textContent ?? "").trim(), lines: tops.length, fill, words: last.map((x) => x.w) });
  }
  return out;
});
await page.screenshot({ path: resolve(`tmp/${name}.png`), fullPage: true });
await page.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true });
await browser.close();

const pages = readFileSync(pdfPath, "latin1").match(/\/Type\s*\/Page[^s]/g)?.length ?? 0;
console.log(`${pdfPath}\npages: ${pages}, height used: ${used}px of 970px (${Math.round((used / 970) * 100)}%)`);
const issues: string[] = [];
if (pages === 1 && used / 970 < FILL_MIN) issues.push(`FILL     page is ${Math.floor((used / 970) * 100)}% full; add claim-backed content until it is at least ${FILL_MIN * 100}% (about ${Math.round(970 * FILL_MIN - used)}px, ${Math.ceil((970 * FILL_MIN - used) / 17)} lines)`);
for (const w of wraps)
  if (w.fill < SHORT_MAX)
    issues.push(`DANGLING ${w.lines} lines, last line ${Math.round(w.fill * 100)}% full ("${w.words.join(" ")}"): ${w.text.slice(0, 90)}…`);
for (const i of issues) console.log(i);
console.log(pages !== 1 ? `layout: page count must be 1 (got ${pages})` : issues.length ? `layout: ${issues.length} to fix (cut to one line, add real content until the last line is at least half full, or split into two full bullets; fill the page)` : "layout: ok");
if (pages !== 1) process.exitCode = 1;
else if (issues.length) process.exitCode = 2;
