// Render a resume Markdown file to HTML and a Letter PDF in tmp/, print the page count, and check
// the layout every resume needs:
// - Fill the page: the body must use at least FILL_MIN of the page height.
//   With `pages: 2` in the front matter, page 1 must be at least FIRST_MIN full, and page 2 50-60%, with Skills last.
// - No dangling lines: a bullet or paragraph that wraps must fill at least SHORT_MAX of its last line.
//   Fix one by cutting it to one line, adding real content until the last line is at least half full,
//   or splitting it into two full bullets.
// - Right length: when the resume's posting has a drawn length (data/resume-length.csv), `pages` must match it.
// Exit code: 1 when the page count is wrong, 2 when a layout check fails.
// Run from the data folder with permission for Chrome to launch (it uses the installed Google Chrome):
// node <kit>/scripts/resume-pdf.ts resumes/<file>.md [--keep-cites]
// Codex: request permission for each invocation with sandbox_permissions: "require_escalated".
// Output files in tmp/ use the input basename and are overwritten.
// The Markdown-to-HTML step lives in src/lib/resume-html.ts, shared with the app's /api/resume-pdf.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { launchChrome, PAGE_VIEWPORT, resumeHtml } from "../src/lib/resume-html.ts";
import { lengthMismatch, loadDraws, pdfPages, resumePages } from "../src/lib/resume-length.ts";
import { splitFrontMatter } from "../src/lib/store.ts";

const src = process.argv[2];
if (!src) throw Error("usage: node scripts/resume-pdf.ts <resume.md> [--keep-cites]");
const keep = process.argv.includes("--keep-cites");
const name = basename(src, ".md");
const md = readFileSync(src, "utf8");
const want = resumePages(md);

mkdirSync("tmp", { recursive: true });
const htmlPath = resolve(`tmp/${name}.html`);
const pdfPath = resolve(`tmp/${name}.pdf`);
writeFileSync(htmlPath, resumeHtml(md, name, keep));

const browser = await launchChrome();
const page = await browser.newPage({ viewport: PAGE_VIEWPORT });
await page.goto(`file://${htmlPath}`);
await page.emulateMedia({ media: "print" });
const used = await page.evaluate(() => document.body.scrollHeight);
const FILL_MIN = 0.93;
const FIRST_MIN = 0.87; // page 1 of a two-page resume: it may end early, because a short role moves to page 2 whole
const SECOND_MIN = 0.5; // page 2 of a two-page resume: about half full, so it does not feel crowded
const SECOND_MAX = 0.6;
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
await page.pdf({ path: pdfPath, preferCSSPageSize: true, printBackground: true });
// Two pages: lay the body out in page-size columns, so Chrome's own break rules decide what lands on each page.
// The PNG then shows the pages side by side.
const PAGE_W = 710.4;
const PAGE_H = 969.6;
let fills: number[] = [];
if (want === 2) {
  await page.setViewportSize({ width: 1500, height: 970 });
  await page.addStyleTag({ content: `body { width: ${PAGE_W}px; height: ${PAGE_H}px; columns: ${PAGE_W}px; column-gap: 40px; column-fill: auto; }` });
  fills = await page.evaluate((step) => {
    const out: number[] = [];
    for (const el of document.querySelectorAll("body > *, li"))
      for (const r of el.getClientRects()) {
        const i = Math.floor((r.left + 1) / step);
        out[i] = Math.max(out[i] ?? 0, r.bottom);
      }
    return out;
  }, PAGE_W + 40);
  fills = fills.map((bottom) => bottom / PAGE_H);
}
await page.screenshot({ path: resolve(`tmp/${name}.png`), fullPage: true });
await browser.close();

const pages = pdfPages(pdfPath);
const pct = (x: number) => `${Math.floor(x * 100)}%`;
console.log(`${pdfPath}\npages: ${pages}, ${want === 2 ? `page 1 ${pct(fills[0])} full, page 2 ${pct(fills[1] ?? 0)} full` : `height used: ${used}px of 970px (${Math.round((used / 970) * 100)}%)`}`);
const issues: string[] = [];
if (want === 1 && pages === 1 && used / 970 < FILL_MIN) issues.push(`FILL     page is ${Math.floor((used / 970) * 100)}% full; add claim-backed content until it is at least ${FILL_MIN * 100}% (about ${Math.round(970 * FILL_MIN - used)}px, ${Math.ceil((970 * FILL_MIN - used) / 17)} lines)`);
if (want === 2 && pages === 2) {
  const lines = (x: number) => Math.ceil((x * PAGE_H) / 17);
  if (fills[0] < FIRST_MIN) issues.push(`FILL     page 1 is ${pct(fills[0])} full; reorder or resize the bullets around the break until it is at least ${FIRST_MIN * 100}%`);
  if (fills[1] < SECOND_MIN) issues.push(`FILL     page 2 is ${pct(fills[1])} full; add about ${lines(SECOND_MIN - fills[1])} claim-backed lines (at least ${SECOND_MIN * 100}%)`);
  if (fills[1] > SECOND_MAX) issues.push(`FILL     page 2 is ${pct(fills[1])} full; cut about ${lines(fills[1] - SECOND_MAX)} lines (at most ${SECOND_MAX * 100}%)`);
  const sections = [...md.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim()).filter((s) => !/^(Omitted|Questions)$/.test(s));
  if (sections.at(-1) !== "Skills") issues.push(`ORDER    Skills must be the last section of a two-page resume (got ${sections.at(-1)})`);
}
const wrong = lengthMismatch(splitFrontMatter(md).meta, loadDraws());
if (wrong) issues.push(`LENGTH   ${wrong}`);
for (const w of wraps)
  if (w.fill < SHORT_MAX)
    issues.push(`DANGLING ${w.lines} lines, last line ${Math.round(w.fill * 100)}% full ("${w.words.join(" ")}"): ${w.text.slice(0, 90)}…`);
for (const i of issues) console.log(i);
console.log(pages !== want ? `layout: page count must be ${want} (got ${pages})` : issues.length ? `layout: ${issues.length} to fix (cut to one line, add real content until the last line is at least half full, or split into two full bullets; fill the page)` : "layout: ok");
if (pages !== want) process.exitCode = 1;
else if (issues.length) process.exitCode = 2;
