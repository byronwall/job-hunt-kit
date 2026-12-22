// Server-side builders for the API routes.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, normalize, resolve } from "node:path";
import { marked } from "marked";

// Markdown links to other sites open in a new tab; relative links stay in the app.
marked.use({
  hooks: {
    postprocess: (html) => html.replace(/<a href="(https?:\/\/[^"]*)"/g, '<a href="$1" target="_blank" rel="noreferrer"'),
  },
});
import { ANSWERS, DRAFTS, INTERVIEWS, OUTREACH, OUTREACH_EVENTS, POSTING_STATUS, ROOT, RESUME_STATUS, REVIEW_STATUS, csv, isChecked, loadDocs, nearResumes, parseBlocks, parseAnswers, parseFitTable, parseInterviews, parseLog, parseOutreach, parseRoutes, parseTeams, slugOf, splitFrontMatter, type Block, type Doc, type Interview, type Route } from "./store.ts";
import { measure } from "./measures.ts";
import { lengthRows, lengthSetting, lengthTest, loadDraws } from "./resume-length.ts";
import type { Claim, Context, DocView, Index, Item, Queued, Reach, Task } from "./types.ts";

export const reachOf = (routes: Route[] | null): Reach =>
  !routes ? "" : routes.some(isChecked) ? "checked" : routes.some((r) => r.route !== "none") ? "snapshot" : "none";

const toClaim = (b: Block): Claim => ({
  id: b.id,
  title: b.title,
  status: b.fields.status ?? "",
  skills: csv(b.fields.skills),
  themes: csv(b.fields.themes),
  fields: b.fields,
  text: b.text,
  lines: b.lists["resume lines"] ?? [],
  open: b.lists.open ?? [],
  answers: Array.from({ length: (b.lists.open ?? []).length }, (_, i) => b.lists["open answers"]?.[i] ?? ""),
  context: b.context,
  path: b.path,
});

const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : v ? [String(v)] : []);
const day = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : v ? String(v) : "");

function toItem(d: Doc, companies: Map<string, string>, floor: number): Item | null {
  const m = d.meta;
  if (d.kind === "company") {
    const routes = parseRoutes(d.body);
    return { log: parseLog(d.body), routes: routes ?? undefined, teams: parseTeams(d.body) ?? undefined, reach: reachOf(routes), kind: "company", path: d.path, slug: d.slug, title: m.name ?? d.slug, fit: m.fit ?? "unknown", status: m.status ?? "", why: m.why ?? "", remote: m.remote ?? "", date: day(m.updated), research: list(m.research), flags: list(m.concerns), facts: m.facts ? JSON.parse(JSON.stringify(m.facts)) : undefined, size: m.size ? String(m.size) : "", stage: m.stage ? String(m.stage) : "", url: m.website, tags: list(m.tags), summary: d.body.trim().split(/\n\s*\n/)[0]?.replace(/^#.*$/gm, "").trim() };
  }
  if (d.kind === "posting")
    return {
      kind: "posting",
      path: d.path,
      slug: d.slug,
      title: m.title ?? d.slug,
      company: m.company,
      companyName: companies.get(m.company) ?? m.company,
      fit: m.fit ?? "unchecked",
      status: m.status ?? "new",
      why: m.fit_why ?? "",
      remote: m.location ?? "",
      date: day(m.found),
      comp: m.comp ?? "",
      research: list(m.research),
      flags: list(m.red_flags),
      dealbreakers: m.dealbreakers,
      url: m.url,
      measures: measureOf(m, d.body, floor),
      applied: day(m.applied),
      via: m.via ? String(m.via) : "",
      source: m.source ? String(m.source) : "",
      resume: m.resume ? String(m.resume) : "",
      log: parseLog(d.body),
      ...(/^## Interviews\s*$/m.test(d.body) && { interviews: parseInterviews(d.body) }),
      answered: parseAnswers(d.body).length,
    };
  if (d.kind === "research")
    return { kind: "research", path: d.path, slug: d.slug, title: m.topic ?? d.slug, fit: "", status: m.status ?? "", why: m.query ?? "", remote: "", date: day(m.date), research: [d.slug], flags: [], summary: summaryOf(d.body) };
  if (d.kind === "source")
    return { kind: "source", path: d.path, slug: d.slug, title: m.title ?? d.slug, fit: m.fit ?? "", status: m.kind ?? "source", why: m.why ?? m.summary ?? "", remote: "", date: day(m.date), research: [d.path.split("/")[1]], flags: [], url: m.url };
  if (d.kind === "audit") {
    const tasks = tasksOf(d.body);
    return { kind: "audit", path: d.path, slug: d.slug, title: m.title ?? d.slug, fit: "", status: m.status ?? "open", why: m.summary ?? "", remote: "", date: day(m.date), research: [], flags: [], url: m.url, tags: list(m.subject), todo: { open: tasks.filter((t) => !t.done).length, total: tasks.length } };
  }
  if (d.kind === "resume")
    return { kind: "resume", path: d.path, slug: d.slug, title: m.title ?? d.slug, fit: "", status: m.status ?? "draft", why: m.target ?? "", target: m.target ?? "", base: m.base ?? "", angle: m.angle ?? "", remote: "", date: day(m.date), research: [], flags: [] };
  if (d.kind === "review") {
    const tasks = tasksOf(d.body);
    return { kind: "review", path: d.path, slug: d.slug, title: m.title ?? d.slug, fit: "", status: m.status ?? "open", why: m.verdict ?? m.summary ?? "", summary: m.summary ?? "", remote: "", date: day(m.date), research: [], flags: [], resumes: list(m.resumes), score: typeof m.score === "number" ? m.score : undefined, type: m.type ?? "", todo: { open: tasks.filter((t) => !t.done).length, total: tasks.length } };
  }
  return null;
}

// The run's own takeaway: Summary lines after the counts line, up to two sentences.
// Checkbox lines ("- [ ] text") with their line number in the whole file, front matter included,
// so the app can toggle them in place. Each task keeps the nearest "## " heading above it.
export function tasksOf(src: string, offset = 0): Task[] {
  const out: Task[] = [];
  let section = "";
  src.split("\n").forEach((line, i) => {
    const h = line.match(/^## (.+)/);
    if (h) section = h[1].trim();
    const t = line.match(/^- \[( |x)\] (.+)/);
    if (t) out.push({ line: i + offset, done: t[1] === "x", text: t[2], section });
  });
  return out;
}

function summaryOf(body: string): string {
  const sec = body.split(/^## Summary\s*$/m)[1]?.split(/^## /m)[0] ?? "";
  const all = sec.split("\n").map((l) => l.trim()).filter((l) => l && !/^this run (reviewed|found|saved)/i.test(l));
  const plain = all.filter((l) => !l.startsWith("-"));
  const lines = plain.length ? plain : all.slice(0, 1).map((l) => l.replace(/^-\s*/, ""));
  // Plain text: drop code ticks, bold and italic marks, and link targets.
  return lines.slice(0, 2).join(" ").replace(/`|\*\*|__/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
}

// Proposed runs in prompts/research-queue.md: `### N. Title` blocks with a `research-run.sh <slug> <tag> "<request>"` command,
// and the bullets under "Later". Runs that already have a research folder drop out.
function parseQueue(done: Set<string>): Queued[] {
  const path = join(ROOT, "prompts/research-queue.md");
  if (!existsSync(path)) return [];
  const out: Queued[] = [];
  for (const sec of readFileSync(path, "utf8").split(/^## /m).slice(1)) {
    const [head, ...rest] = sec.split("\n");
    const name = head.trim();
    if (/^done/i.test(name)) continue;
    const recorded = name.match(/recorded (\d{4}-\d{2}-\d{2})/)?.[1] ?? "";
    const group = name.replace(/\s*\(.*\)\s*$/, "");
    const body = rest.join("\n");
    const blocks = body.split(/^### /m).slice(1);
    if (blocks.length) {
      for (const b of blocks) {
        const [h, ...lines] = b.split("\n");
        const text = lines.join("\n");
        const cmd = text.match(/scripts\/research-run\.sh (\S+) (\S+) "([^"]+)"/);
        if (cmd && done.has(cmd[1])) continue;
        const why = text.replace(/```[\s\S]*?```/g, "").trim().split(/\n\s*\n/)[0].replace(/\s+/g, " ").replace(/`/g, "");
        out.push({ title: h.replace(/^\d+\.\s*/, "").trim(), why, slug: cmd?.[1] ?? "", tag: cmd?.[2] ?? "", request: cmd?.[3] ?? "", command: cmd?.[0] ?? "", group, recorded });
      }
    } else {
      const bullets = [...body.matchAll(/^- (.+)$/gm)].map((m) => m[1]);
      const paras = bullets.length ? bullets : [body.trim().split(/\n\s*\n/)[0].replace(/\s+/g, " ")].filter(Boolean);
      for (const t of paras) {
        const [title, ...more] = t.replace(/`/g, "").split(/(?<=\.)\s+/);
        const [lead, rest] = group.split(/:\s*/);
        out.push({ title: bullets.length ? title.replace(/\.$/, "") : rest ? rest[0].toUpperCase() + rest.slice(1) : lead, why: bullets.length ? more.join(" ") : t.replace(/`/g, ""), slug: "", tag: "", request: "", command: "", group: bullets.length ? group : lead, recorded });
      }
    }
  }
  return out;
}

// Requirement bars come from the full fit check, or else from the Jev quick-pass draft (marked as a draft).
function measureOf(meta: Record<string, any>, body: string, floor: number) {
  const fit = parseFitTable(body);
  return fit.length ? measure(meta, fit, floor) : measure(meta, parseFitTable(body, "Jev draft"), floor, true);
}

const floorOf = (docs: Doc[]) => Number(docs.find((d) => d.path === "profile/target.md")?.meta.salary_floor ?? 200000);

// A bad row in the draws must not take down every page, so the Stats page shows the error instead.
function lengthTestOf(docs: Doc[]): Index["lengthTest"] {
  try {
    const draws = loadDraws();
    if (!draws.length && lengthSetting() !== "random") return null;
    return lengthTest(lengthRows(docs, draws, today()));
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export function buildIndex(): Index {
  const docs = loadDocs();
  const companies = new Map(docs.filter((d) => d.kind === "company").map((d) => [d.slug, d.meta.name ?? d.slug]));
  const floor = floorOf(docs);
  const exp = docs.filter((d) => d.kind === "experience");
  const contexts: Context[] = exp
    .map((d) => ({ id: d.meta.id ?? d.slug, kind: d.meta.kind ?? "role", org: d.meta.org ?? d.slug, title: d.meta.title ?? "", start: String(d.meta.start ?? ""), end: String(d.meta.end ?? ""), path: d.path }))
    .sort((a, b) => (a.kind === b.kind ? b.start.localeCompare(a.start) : a.kind === "role" ? -1 : b.kind === "role" ? 1 : a.kind.localeCompare(b.kind)));
  return {
    claims: exp.flatMap(parseBlocks).map(toClaim),
    contexts,
    profile: docs.filter((d) => d.kind === "profile").flatMap(parseBlocks).map(toClaim),
    items: withReach(docs.map((d) => toItem(d, companies, floor)).filter((x): x is Item => !!x)),
    floor,
    root: resolve(ROOT),
    setup: !existsSync(join(ROOT, "profile/target.md")) || docs.find((d) => d.path === "profile/target.md")?.meta.setup === "todo",
    lengthTest: lengthTestOf(docs),
    queue: parseQueue(new Set(docs.filter((d) => d.kind === "research").map((d) => d.slug))),
  };
}

// Postings take their company's reach, so lists can rank by it.
function withReach(items: Item[]): Item[] {
  const reach = new Map(items.filter((i) => i.kind === "company").map((i) => [i.slug, i.reach ?? ""]));
  for (const i of items) if (i.kind === "posting") i.reach = reach.get(i.company ?? "") ?? "";
  return items;
}

export function safePath(p: string): string {
  const clean = normalize(p).replace(/^(\.\.(\/|$))+/, "");
  if (!/^(experience|profile|companies|postings|research|resumes|reviews|today|audits)\/.+\.md$/.test(clean)) throw new Error("Bad path");
  return clean;
}

export function buildDoc(path: string): DocView {
  const p = safePath(path);
  const src = readFileSync(join(ROOT, p), "utf8");
  const { meta, body } = splitFrontMatter(src);
  // The fit table and the Jev draft render as their own views, so drop them from the prose.
  const prose = body.replace(/^## (Fit check|Jev draft|People to ask|Log|Application answers|Answer drafts|Application form|Outreach|Interviews)[^\n]*\n[\s\S]*?(?=^## |(?![\s\S]))/gm, "");
  const reqs = parseFitTable(body);
  const draft = parseFitTable(body, "Jev draft");
  const isPosting = p.startsWith("postings/");
  // A posting view needs only the target, the resumes, and the postings they were written for.
  // Reading every file took about 450ms per click.
  const docs = isPosting ? loadDocs(["profile", "resumes"]) : [];
  if (isPosting) {
    const want = new Set([p, ...docs.filter((d) => d.kind === "resume").map((d) => String(d.meta.target ?? ""))]);
    docs.push(...[...want].filter((t) => existsSync(join(ROOT, t)) && t.startsWith("postings/")).map((t) => ({ path: t, kind: "posting" as const, slug: slugOf(t), ...splitFrontMatter(readFileSync(join(ROOT, t), "utf8")) })));
  }
  const measures = isPosting ? measureOf(meta, body, floorOf(docs.filter((d) => d.path === "profile/target.md"))) : undefined;
  const near = isPosting ? nearResumes(docs, docs.find((d) => d.path === p)!, 3) : undefined;
  // Audits: checkbox lines render as a checklist above the prose, so drop them (and any
  // heading left empty) from the prose.
  const audit = p.startsWith("audits/") || p.startsWith("reviews/");
  const tasks = audit ? tasksOf(body, src.slice(0, src.length - body.length).split("\n").length - 1).map((t) => ({ ...t, html: marked.parseInline(t.text, { async: false }) as string })) : undefined;
  const text = audit ? prose.replace(/^- \[( |x)\] .*\n?/gm, "").replace(/^##+ [^\n]*\n\s*(?=^## |(?![\s\S]))/gm, "") : prose;
  // Companies: the first paragraph is the description, shown at the top; link lines show under it
  // (without the website link the header already has). The rest becomes notes. Hiring teams render
  // as their own view, but plain lines inside that section (research-run notes) stay in the notes.
  const co = p.startsWith("companies/");
  let lead = "";
  let links = "";
  let notes = text;
  if (co) {
    const kept: string[] = [];
    const rest = text.replace(/^## Hiring teams[^\n]*\n([\s\S]*?)(?=^## |(?![\s\S]))/gm, (_, sec: string) => {
      kept.push(...sec.split("\n").filter((l) => /^[^-#\s(]/.test(l)));
      return "";
    });
    const cut = rest.search(/^## /m);
    const pre = (cut < 0 ? rest : rest.slice(0, cut)).split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
    const linkOnly = (b: string) => /^(\[[^\]]+\]\([^)]+\)[\s·,]*)+$/.test(b);
    const li = pre.findIndex((b) => !linkOnly(b));
    lead = li < 0 ? "" : pre[li];
    links = pre.filter(linkOnly).join(" · ").replace(/\[Company website\]\([^)]+\)[\s·]*/g, "").replace(/[\s·]+$/, "");
    notes = [...pre.filter((b, i) => i !== li && !linkOnly(b)), cut < 0 ? "" : rest.slice(cut), ...kept].filter((b) => b.trim()).join("\n\n").replace(/^## Research\s*$/m, ""); // the pane already heads this "Research"
  }
  const md = (t: string) => (t.trim() ? (marked.parse(t, { async: false }) as string) : undefined);
  return { path: p, meta: JSON.parse(JSON.stringify(meta)), lead: md(lead), links: links ? (marked.parseInline(links, { async: false }) as string) : undefined, html: md(notes) ?? "", reqs, draft, measures, tasks, log: parseLog(body), near, ...(isPosting && { answers: parseAnswers(body), drafts: parseAnswers(body, DRAFTS), outreach: parseOutreach(body), interviews: parseInterviews(body) }) };
}

const STATUS_OK: Record<string, string[]> = {
  postings: POSTING_STATUS,
  companies: ["watch", "pursue", "dropped"],
  resumes: RESUME_STATUS,
  reviews: REVIEW_STATUS,
};

// Set top-level `key: value` lines in a file's front matter. Touches no other line.
function setMeta(p: string, fields: Record<string, string>) {
  const abs = join(ROOT, p);
  const src = readFileSync(abs, "utf8");
  const fm = src.match(/^---\n[\s\S]*?\n---\n/);
  if (!fm) throw new Error(`${p} has no front matter`);
  let head = fm[0];
  for (const [k, v] of Object.entries(fields)) {
    const re = new RegExp(`^${k}:.*$`, "m");
    head = re.test(head) ? head.replace(re, `${k}: ${v}`) : head.replace(/\n---\n$/, `\n${k}: ${v}\n---\n`);
  }
  writeFileSync(abs, head + src.slice(fm[0].length));
}

// Set the `status:` line of a posting, company, resume, or review.
// Postings log every change, so `## Log` is the status history. `why`: a one-line reason. For Shortlist
// and Drop it is also saved as `status_why:`, so `jh triage --backtest` can read each triage call as a case.
export function setStatus(path: string, status: string, why?: string, date = today()) {
  const p = safePath(path);
  if (!STATUS_OK[p.split("/")[0]]?.includes(status)) throw new Error(`Bad status "${status}" for ${p}`);
  const posting = p.startsWith("postings/");
  // The A key and the stage menu set "applied" with no form: record the date so the posting still says when.
  const dated = status === "applied" && posting && !/^applied:/m.test(readFileSync(join(ROOT, p), "utf8").split(/\n---\n/)[0]);
  const reason = why?.trim();
  const triaged = posting && (status === "shortlist" || status === "dropped");
  setMeta(p, { status, ...(dated && { applied: date }), ...(triaged && { status_why: JSON.stringify(reason ?? "") }) });
  if (posting) addLog(p, `${status[0].toUpperCase()}${status.slice(1)}${reason ? `: ${reason}` : ""}`, date);
}

const today = () => new Date().toLocaleDateString("en-CA");

// Append `- <date> · <text>` to the `## Log` section of a posting or company, creating it at the end.
export function addLog(path: string, text: string, date = today()) {
  const p = safePath(path);
  if (!/^(postings|companies)\//.test(p)) throw new Error("Notes go on a posting or a company");
  const line = `- ${date} · ${text.replace(/\s*\n\s*/g, " ").trim()}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || line.endsWith("· ")) throw new Error("A note needs a date and text");
  const abs = join(ROOT, p);
  const lines = readFileSync(abs, "utf8").replace(/\n+$/, "").split("\n");
  const at = lines.findIndex((l) => /^## Log\s*$/.test(l));
  if (at < 0) lines.push("", "## Log", "", line);
  else {
    let end = lines.findIndex((l, i) => i > at && /^## /.test(l));
    if (end < 0) end = lines.length;
    while (end > at + 1 && lines[end - 1].trim() === "") end--;
    lines.splice(end, 0, line);
  }
  writeFileSync(abs, `${lines.join("\n")}\n`);
}

// The user applied: set status, date, the resume sent, and where (`via:`), and log it.
// `pdf`: the exact file uploaded (resumes/applications/...pdf). The log line links to it.
export function markApplied(path: string, op: { resume?: string; date?: string; note?: string; via?: string; pdf?: string }) {
  const p = safePath(path);
  if (!p.startsWith("postings/")) throw new Error("Only a posting can be applied to");
  const date = op.date || today();
  const resume = op.resume ? safePath(op.resume) : "";
  if (resume && !resume.startsWith("resumes/")) throw new Error("resume must be a file in resumes/");
  if (resume && !existsSync(join(ROOT, resume))) throw new Error(`No such resume: ${resume}`);
  const via = op.via?.trim();
  const pdf = op.pdf ? normalize(op.pdf) : "";
  if (pdf && (!/^resumes\/.+\.pdf$/.test(pdf) || pdf.includes(".."))) throw new Error("pdf must be a file under resumes/, such as resumes/applications/<name>.pdf");
  if (pdf && !existsSync(join(ROOT, pdf))) throw new Error(`No such PDF: ${pdf}`);
  const up = "../".repeat(p.split("/").length - 1);
  setMeta(p, { status: "applied", applied: date, ...(resume ? { resume } : {}), ...(via ? { via: JSON.stringify(via) } : {}) });
  addLog(p, ["Applied", via && `via ${via}`, resume && `with ${resume}`, pdf && `— uploaded [resume PDF](${up}${pdf})`, op.note && `— ${op.note}`].filter(Boolean).join(" "), date);
}

// Replace the whole `## <name>` section with `block`, or add it just above `## Log`.
export function setSection(path: string, name: string, block: string[]) {
  const p = safePath(path);
  const abs = join(ROOT, p);
  const lines = readFileSync(abs, "utf8").replace(/\n+$/, "").split("\n");
  const at = lines.findIndex((l) => l.trim() === `## ${name}`);
  if (at >= 0) {
    let end = lines.findIndex((l, i) => i > at && /^## /.test(l));
    if (end < 0) end = lines.length;
    lines.splice(at, end - at, `## ${name}`, "", ...block, ...(end < lines.length ? [""] : []));
    writeFileSync(abs, `${lines.join("\n")}\n`);
  } else addToSection(p, name, block);
}

// Insert lines at the end of `## <name>`, creating the section just above `## Log` (or at the end).
function addToSection(p: string, name: string, block: string[]) {
  const abs = join(ROOT, p);
  const lines = readFileSync(abs, "utf8").replace(/\n+$/, "").split("\n");
  let at = lines.findIndex((l) => l.trim() === `## ${name}`);
  if (at < 0) {
    const log = lines.findIndex((l) => /^## Log\s*$/.test(l));
    const ins = ["", `## ${name}`];
    if (log < 0) lines.push(...ins);
    else lines.splice(log, 0, ...ins.slice(1), "");
    at = log < 0 ? lines.length - 1 : log;
  }
  let end = lines.findIndex((l, i) => i > at && /^## /.test(l));
  if (end < 0) end = lines.length;
  while (end > at + 1 && lines[end - 1].trim() === "") end--;
  lines.splice(end, 0, "", ...block, ...(end < lines.length && lines[end].trim() !== "" ? [""] : []));
  writeFileSync(abs, `${lines.join("\n")}\n`);
}

const oneLine = (s: string) => s.replace(/\s*\n\s*/g, " ").trim();

// One question an application asked and the exact text sent, in `## Application answers`.
// One block per question: saving the same question again replaces its block in place, so a revised
// answer never sits beside the draft it replaced. Git keeps the earlier text.
export function addAnswer(path: string, op: { question: string; answer: string; source?: string; date?: string; draft?: boolean }) {
  const SEC = op.draft ? DRAFTS : ANSWERS;
  const p = safePath(path);
  if (!p.startsWith("postings/")) throw new Error("Answers go on a posting");
  const q = oneLine(op.question ?? "");
  const a = (op.answer ?? "").replace(/\r/g, "").trim();
  if (!q || !a) throw new Error("An answer needs a question and the text sent");
  // A line that starts with "## " or "### " would end the block; indent it one space.
  const body = a.split("\n").map((l) => (/^#{2,3} |^- [a-z]+: /.test(l) ? ` ${l}` : l));
  const block = [`### ${op.date || today()} · ${q}`, ...(op.source?.trim() ? [`- source: ${oneLine(op.source)}`] : []), "", ...body];
  const abs = join(ROOT, p);
  const lines = readFileSync(abs, "utf8").replace(/\n+$/, "").split("\n");
  const sec = lines.findIndex((l) => l.trim() === `## ${SEC}`);
  if (sec < 0) return addToSection(p, SEC, block);
  let end = lines.findIndex((l, i) => i > sec && /^## /.test(l));
  if (end < 0) end = lines.length;
  const same = (l: string) => /^### /.test(l) && l.slice(4).replace(/^\d{4}-\d{2}-\d{2}\s*·\s*/, "").trim() === q;
  const heads = lines.map((l, i) => i).filter((i) => i > sec && i < end && same(lines[i]));
  if (!heads.length) return addToSection(p, SEC, block);
  // Remove every block for this question, last first, then put the new one where the first was.
  for (const h of [...heads].reverse()) {
    let e = lines.findIndex((l, i) => i > h && /^#{2,3} /.test(l));
    if (e < 0) e = lines.length;
    lines.splice(h, e - h);
  }
  lines.splice(heads[0], 0, ...block, "");
  writeFileSync(abs, `${lines.join("\n")}\n`);
}

// One outreach event for one person on a posting, in `## Outreach`. Sent and replied also go to `## Log`.
export function addOutreach(path: string, op: { name: string; event: string; role?: string; url?: string; channel?: string; text?: string; next?: string; date?: string }) {
  const p = safePath(path);
  if (!p.startsWith("postings/")) throw new Error("Outreach goes on a posting");
  let name = oneLine(op.name ?? "");
  if (!name) throw new Error("Outreach needs a person's name");
  if (!OUTREACH_EVENTS.includes(op.event)) throw new Error(`Event must be one of ${OUTREACH_EVENTS.join(", ")}`);
  const date = op.date || today();
  if (op.next && !/^\d{4}-\d{2}-\d{2}$/.test(op.next)) throw new Error("--next is a YYYY-MM-DD date");
  if (op.url && !/^https?:\/\//.test(op.url)) throw new Error("--url must be a public profile URL");
  const channel = oneLine(op.channel ?? "");
  const ev = [`- ${date} · ${op.event}${channel ? ` · ${channel}` : ""}`, ...(op.text?.trim() ? op.text.trim().split("\n").map((l) => `  > ${l}`.trimEnd()) : [])];
  const abs = join(ROOT, p);
  const lines = readFileSync(abs, "utf8").replace(/\n+$/, "").split("\n");
  const sec = lines.findIndex((l) => l.trim() === `## ${OUTREACH}`);
  const secEnd = sec < 0 ? -1 : (() => { const e = lines.findIndex((l, i) => i > sec && /^## /.test(l)); return e < 0 ? lines.length : e; })();
  const head = sec < 0 ? -1 : lines.findIndex((l, i) => i > sec && i < secEnd && /^### /.test(l) && l.slice(4).split(/\s+·\s+/)[0].trim().toLowerCase() === name.toLowerCase());
  if (head < 0) {
    const fields = [...(op.url ? [`- url: ${op.url}`] : []), ...(op.next ? [`- next: ${op.next}`] : [])];
    addToSection(p, OUTREACH, [`### ${name}${op.role ? ` · ${oneLine(op.role)}` : ""}`, ...fields, ...ev]);
  } else {
    let end = lines.findIndex((l, i) => i > head && (/^#{2,3} /.test(l)));
    if (end < 0) end = lines.length;
    while (end > head + 1 && lines[end - 1].trim() === "") end--;
    const setField = (k: string, v?: string) => {
      if (!v) return;
      const i = lines.findIndex((l, j) => j > head && j < end && l.startsWith(`- ${k}: `));
      if (i >= 0) lines[i] = `- ${k}: ${v}`;
      else (lines.splice(head + 1, 0, `- ${k}: ${v}`), end++);
    };
    name = lines[head].slice(4).split(/\s+·\s+/)[0].trim();
    if (op.role) lines[head] = `### ${name} · ${oneLine(op.role)}`;
    setField("url", op.url);
    setField("next", op.next);
    lines.splice(end, 0, ...ev);
    writeFileSync(abs, `${lines.join("\n")}\n`);
  }
  if (op.event === "sent" || op.event === "replied") addLog(p, `${op.event === "sent" ? "Message sent to" : "Reply from"} ${name}${channel ? ` (${channel})` : ""}`, date);
}

// One interview round on a posting, in `## Interviews` (see parseInterviews). A round is keyed by its date
// and name: the same pair updates that block. Given fields replace; `with` adds or updates a person by name;
// `practice` adds a session by path. The section is rewritten from the parsed rounds, oldest first.
// `log`: also add a `## Log` line (off by default, since the status change that booked it already logs).
export type InterviewOp = { date: string; round: string; when?: string; format?: string; with?: string[]; prep?: string; practice?: string[]; outcome?: string; log?: boolean };
export function setInterview(path: string, op: InterviewOp) {
  const p = safePath(path);
  if (!p.startsWith("postings/")) throw new Error("Interviews go on a posting");
  const date = op.date?.trim() ?? "";
  const round = oneLine(op.round ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("--date is the round's YYYY-MM-DD date");
  if (!round) throw new Error("--round names the round, such as \"Recruiter screen\"");
  const when = op.when === undefined ? undefined : oneLine(op.when);
  if (when && !when.startsWith(date)) throw new Error(`--when starts with the round's date: "${date} 15:30-16:00 ET"`);
  if (op.prep && !existsSync(join(ROOT, "research", op.prep, "README.md"))) throw new Error(`No research run "${op.prep}" (research/${op.prep}/README.md)`);
  const rounds = parseInterviews(readFileSync(join(ROOT, p), "utf8"));
  const key = (r: Interview) => `${r.date} ${r.round.toLowerCase()}`;
  let iv = rounds.find((r) => key(r) === `${date} ${round.toLowerCase()}`);
  if (!iv) rounds.push((iv = { date, round, when: "", format: "", with: [], prep: "", practice: [], outcome: "", notes: "" }));
  if (when !== undefined) iv.when = when;
  if (op.format !== undefined) iv.format = oneLine(op.format);
  if (op.prep !== undefined) iv.prep = op.prep.trim();
  if (op.outcome !== undefined) iv.outcome = oneLine(op.outcome);
  for (const w of op.with ?? []) {
    // "Name · role · https://linkedin..." in any order after the name; a URL part is the profile link.
    const [name, ...parts] = oneLine(w).split(/\s*·\s*/);
    if (!name) continue;
    const url = parts.find((x) => /^https?:\/\//.test(x)) ?? "";
    if (url && !/^https:\/\/(www\.)?linkedin\.com\/in\/[^\s/]+\/?$/.test(url)) throw new Error(`Interviewer link must be a public LinkedIn profile URL (got "${url}")`);
    const role = parts.filter((x) => x !== url).join(" · ");
    const had = iv.with.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (had) Object.assign(had, { ...(role && { role }), ...(url && { url }) });
    else iv.with.push({ name, role, url });
  }
  for (const pr of op.practice ?? []) {
    const [file, ...note] = oneLine(pr).split(/\s*·\s*/);
    if (!/^research\/[^/]+\/sources\/practice-\d{4}-\d{2}-\d{2}[\w-]*\.md$/.test(file)) throw new Error(`Practice must be research/<run>/sources/practice-<date>.md (got "${file}")`);
    if (!existsSync(join(ROOT, file))) throw new Error(`No such practice file: ${file}`);
    const had = iv.practice.find((x) => x.path === file);
    if (had) had.note = note.join(" · ") || had.note;
    else iv.practice.push({ path: file, note: note.join(" · ") });
  }
  rounds.sort((a, b) => a.date.localeCompare(b.date));
  const block = rounds.flatMap((r, i) => [
    ...(i ? [""] : []),
    `### ${r.date} · ${r.round}`,
    ...(r.when ? [`- when: ${r.when}`] : []),
    ...(r.format ? [`- format: ${r.format}`] : []),
    ...(r.with.length ? ["- with:", ...r.with.map((x) => `  - ${x.url ? `[${x.name}](${x.url})` : x.name}${x.role ? ` · ${x.role}` : ""}`)] : []),
    ...(r.prep ? [`- prep: ${r.prep}`] : []),
    ...(r.practice.length ? ["- practice:", ...r.practice.map((x) => `  - ${x.path}${x.note ? ` · ${x.note}` : ""}`)] : []),
    ...(r.outcome ? [`- outcome: ${r.outcome}`] : []),
    ...(r.notes ? ["", r.notes] : []),
  ]);
  setSection(p, INTERVIEWS, block);
  if (op.log) addLog(p, `Interview: ${round}${iv.when ? `, ${iv.when}` : `, ${date}`}${iv.with.length ? ` with ${iv.with.map((x) => x.name).join(", ")}` : ""}${op.outcome ? ` — ${iv.outcome}` : ""}`);
  return iv;
}

const CLAIM_STATUS_OK = ["confirmed", "draft", "needs-detail", "retired", "open", "closed"];

// Claim edits from the app: set `- status:` or write an answer under one `Open:` question.
export function editClaim(path: string, id: string, op: { status?: string; question?: string; answer?: string }) {
  const p = safePath(path);
  if (!/^(experience|profile)\//.test(p)) throw new Error("Not a claims file");
  const abs = join(ROOT, p);
  const lines = readFileSync(abs, "utf8").split("\n");
  const start = lines.findIndex((l) => new RegExp(`^### ${id}\\s*[·:-]`).test(l));
  if (start < 0) throw new Error(`${id} not found in ${p}`);
  let end = lines.findIndex((l, i) => i > start && /^#{2,3} /.test(l));
  if (end < 0) end = lines.length;
  if (op.status !== undefined) {
    if (!CLAIM_STATUS_OK.includes(op.status)) throw new Error(`Bad status "${op.status}"`);
    const at = lines.findIndex((l, i) => i > start && i < end && /^- status:/.test(l));
    if (at >= 0) lines[at] = `- status: ${op.status}`;
    else lines.splice(start + 1, 0, `- status: ${op.status}`);
  }
  if (op.question !== undefined) {
    const q = op.question.trim();
    const at = lines.findIndex((l, i) => i > start && i < end && /^\s*- /.test(l) && l.replace(/^\s*- /, "").trim() === q);
    if (at < 0) throw new Error("Question not found; the file may have changed. Refresh and try again.");
    const text = (op.answer ?? "").replace(/\s*\n\s*/g, " ").trim();
    const has = /^\s+- answer:/.test(lines[at + 1] ?? "");
    if (!text) {
      if (has) lines.splice(at + 1, 1);
    } else if (has) lines[at + 1] = `  - answer: ${text}`;
    else lines.splice(at + 1, 0, `  - answer: ${text}`);
  }
  writeFileSync(abs, lines.join("\n"));
}

// Checkbox edits in an audit or review (the /api/today route): toggle a `- [ ]` line, or set the answer under a line.
export function editToday(path: string, line: number, op: { done?: boolean; answer?: string }) {
  const p = safePath(path);
  const abs = join(ROOT, p);
  const lines = readFileSync(abs, "utf8").split("\n");
  if (op.done !== undefined) lines[line] = lines[line].replace(/^- \[( |x)\]/, op.done ? "- [x]" : "- [ ]");
  if (op.answer !== undefined) {
    const next = lines[line + 1] ?? "";
    const row = `  - answer: ${op.answer.replace(/\n/g, " ")}`;
    if (/^\s+- answer:/.test(next)) lines[line + 1] = row;
    else lines.splice(line + 1, 0, row);
  }
  writeFileSync(abs, lines.join("\n"));
}
