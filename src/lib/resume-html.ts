// A resume Markdown file as the HTML document that becomes its Letter PDF: one page, or two with `pages: 2`.
// scripts/resume-pdf.ts (with layout checks) and /api/resume-pdf (in the app) both render from here.
// Drops front matter, the Omitted and Questions sections, and [CLAIM-NN] citations unless `keep`.
// A heading line `### Org — Title | Dates` puts the dates on the right.
// A plain paragraph right under a role heading renders as a muted italic description line.
import { marked } from "marked";
import { chromium } from "playwright-core";
import { resumePages } from "./resume-length.ts";
import { targetMeta } from "./store.ts";

export function resumeHtml(src: string, title: string, keep = false): string {
  const css = resumePages(src) === 2 ? CSS + twoPageCss(src.match(/^# (.+)$/m)?.[1] ?? "") : CSS;
  let md = src.replace(/^---\n[\s\S]*?\n---\n/, "");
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
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title><style>${css}</style></head><body>${html}</body></html>`;
}

// Chrome is the default. The shell option does not start the installed Chrome app.
export function launchChrome() {
  // Both executables abort during macOS app registration inside Codex's Seatbelt sandbox.
  if (process.env.CODEX_SANDBOX === "seatbelt") {
    throw new Error('Cannot render a PDF inside the Codex macOS sandbox. Retry the render command or restart the app with sandbox_permissions: "require_escalated".');
  }
  const renderer = process.env.JH_PDF_RENDERER ?? "chrome";
  if (renderer !== "chrome" && renderer !== "shell") throw new Error('JH_PDF_RENDERER must be "chrome" or "shell".');
  return chromium.launch({ channel: renderer === "shell" ? undefined : "chrome", headless: true, args: ["--use-mock-keychain", "--password-store=basic"] });
}
// Letter minus margins, in CSS px.
export const PAGE_VIEWPORT = { width: 710, height: 970 };

// The Letter PDF bytes for one resume, rendered the same way as scripts/resume-pdf.ts.
export async function resumePdf(src: string, title: string, keep = false): Promise<Buffer> {
  const browser = await launchChrome();
  try {
    const page = await browser.newPage({ viewport: PAGE_VIEWPORT });
    await page.setContent(resumeHtml(src, title, keep));
    await page.emulateMedia({ media: "print" });
    return await page.pdf({ preferCSSPageSize: true, printBackground: true });
  } finally {
    await browser.close();
  }
}

// Page 2 carries the name and page number. Headings and description lines stay with their first bullet.
const twoPageCss = (name: string) => `
@page { @top-right { content: "${name.replace(/["\\\\]/g, "")} · page " counter(page); font: 8pt "Helvetica Neue", Arial, sans-serif; color: #475461; } }
@page :first { @top-right { content: none; } }
h2, h3 + p { break-after: avoid; }
p { break-inside: avoid; }
li:first-child:not(:last-child) { break-after: avoid; }
li:last-child:not(:first-child) { break-before: avoid; }
`;

const CSS = `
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
