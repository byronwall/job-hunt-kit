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
// Drops front matter, the Omitted and Questions sections, and [CLAIM-NN] citations.
// A heading line `### Org — Title | Dates` puts the dates on the right.
// A plain paragraph right under a role heading renders as a muted italic description line.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { marked } from "marked";
import { chromium } from "playwright-core";
import { targetMeta } from "../src/lib/store.ts";

const src = process.argv[2];
if (!src) throw Error("usage: node scripts/resume-pdf.ts <resume.md> [--keep-cites]");
const keep = process.argv.includes("--keep-cites");
const name = basename(src, ".md");

let md = readFileSync(src, "utf8").replace(/^---\n[\s\S]*?\n---\n/, "");
md = md.replace(/\n## (Omitted|Questions)\b[\s\S]*?(?=\n## |$)/g, "\n");
if (!keep) md = md.replace(/ *\[[A-Z]+-\d+(?:, *[A-Z]+-\d+)*\]/g, "");

// Every URL in the PDF is clickable: the contact line always carries LinkedIn, bare domains such as
// example.com become links, and a project bullet with no URL links its bold name to the project's page.
// Both come from resume_links in profile/target.md: { linkedin: linkedin.com/in/you, projects: { Name: url } }.
const links = targetMeta().resume_links ?? {};
const LINKEDIN: string = links.linkedin ?? "";
const PROJECTS: Record<string, string> = links.projects ?? {};
md = md.replace(/^(# .+\n+)(.+)$/m, (_, h, line: string) => (!LINKEDIN || /linkedin/i.test(line) ? h + line : h + line.replace(/( · github\.com)/, ` · ${LINKEDIN}$1`)));
// Linkify outside existing Markdown links and emails.
const DOMAIN = /(?<![\w@./-])((?:[a-z0-9-]+\.)+(?:dev|com|us|io|ai|org|net|app)(?:\/[\w\-./]*[\w/])?)(?![\w@-]|\]\()/gi;
md = md
  .split(/(\[[^\]]*\]\([^)]*\))/)
  .map((part, i) => (i % 2 ? part : part.replace(DOMAIN, (d) => `[${d}](https://${/^linkedin/.test(d) ? "www." + d : d})`)))
  .join("");
md = md.replace(/^- \*\*([^*]+)\*\*(.*)$/gm, (line, name: string, rest: string) =>
  PROJECTS[name] && !/\]\(https?:/.test(rest) ? `- **[${name}](${PROJECTS[name]})**${rest}` : line,
);

let html = marked.parse(md) as string;
html = html.replace(/<h3>(.*?) \| (.*?)<\/h3>/g, '<h3><span>$1</span><span class="date">$2</span></h3>');

const css = `
@page { size: Letter; margin: .45in .55in; }
* { box-sizing: border-box; }
html, body { background: white; }
body { margin: 0; color: #1f2933; font: 10.2pt/1.3 "Helvetica Neue", Arial, sans-serif; }
h1 { font-size: 21pt; margin: 0; color: #0b2e44; letter-spacing: -.3pt; }
h1 + p { margin: 1pt 0 6pt; color: #475461; }
p { margin: 4pt 0; }
h2 { font-size: 9pt; text-transform: uppercase; letter-spacing: 1.2pt; color: #24425a; border-bottom: .6pt solid #9fb0bf; padding-bottom: 1.5pt; margin: 9pt 0 3pt; }
h3 { display: flex; justify-content: space-between; gap: 12pt; font-size: 10.4pt; margin: 6pt 0 1pt; color: #0b2e44; break-after: avoid; }
h3 .date { font-weight: 400; color: #475461; white-space: nowrap; }
h3 + p { margin: 0 0 1.5pt; color: #475461; font-style: italic; }
ul { margin: 1pt 0 0; padding-left: 12pt; }
li { margin: 0 0 1.6pt; break-inside: avoid; }
a { color: inherit; text-decoration: underline; text-decoration-color: #9fb0bf; text-decoration-thickness: .5pt; text-underline-offset: 1.5pt; }
strong { color: #0b2e44; }
`;

mkdirSync("tmp", { recursive: true });
const htmlPath = resolve(`tmp/${name}.html`);
const pdfPath = resolve(`tmp/${name}.pdf`);
writeFileSync(htmlPath, `<!doctype html><html><head><meta charset="utf-8"><title>${name}</title><style>${css}</style></head><body>${html}</body></html>`);

// Playwright comes from the Codex runtime, as in resume-workbench/export-pdf.mjs.
const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-mock-keychain", "--password-store=basic"] });
const page = await browser.newPage({ viewport: { width: 710, height: 970 } }); // Letter minus margins, in CSS px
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
