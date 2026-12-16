// Reads the Markdown store. Shared by the jh CLI and the app's server routes.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { parse as parseYaml } from "yaml";

// The data folder. JH_ROOT wins; else the current folder; a fresh kit checkout with no profile/ uses example/.
const cwd = process.cwd();
export const ROOT = process.env.JH_ROOT ?? (!existsSync(join(cwd, "profile")) && existsSync(join(cwd, "example/profile")) ? join(cwd, "example") : cwd);

// The user's settings: profile/target.md front matter (salary_floor, triage, resume_links, people_url, ...).
export function targetMeta(): Record<string, any> {
  const file = join(ROOT, "profile/target.md");
  return existsSync(file) ? splitFrontMatter(readFileSync(file, "utf8")).meta : {};
}

export type Doc = {
  path: string; // relative to ROOT
  kind: "experience" | "profile" | "company" | "posting" | "research" | "source" | "resume" | "review" | "today" | "audit";
  slug: string;
  meta: Record<string, any>;
  body: string;
  error?: string; // front matter that failed to parse
};

export type Block = {
  id: string;
  title: string;
  fields: Record<string, string>;
  text: string; // paragraph account
  lists: Record<string, string[]>; // "resume lines", "open", ...
  path: string;
  context: string; // experience file id or profile file name
};

export const FITS = ["strong", "maybe", "poor", "unknown", "unchecked"] as const;
export const POSTING_STATUS = ["new", "shortlist", "applied", "talking", "interviewing", "offer", "rejected", "ghosted", "dropped", "closed"];
export const CLAIM_STATUS = ["confirmed", "draft", "needs-detail", "retired", "open", "closed"];
export const REQ_STATUS = ["meets", "partial", "needs-evidence", "gap"];

function walk(dir: string): string[] {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return [];
  const out: string[] = [];
  for (const name of readdirSync(abs)) {
    if (name.startsWith(".")) continue;
    const p = join(abs, name);
    if (statSync(p).isDirectory()) out.push(...walk(join(dir, name)));
    else if (name.endsWith(".md")) out.push(join(dir, name));
  }
  return out.sort();
}

export function splitFrontMatter(src: string): { meta: Record<string, any>; body: string } {
  const m = src.match(/^---\n([\s\S]*?)\n---\n?/);
  if (!m) return { meta: {}, body: src };
  return { meta: (parseYaml(m[1]) as Record<string, any>) ?? {}, body: src.slice(m[0].length) };
}

function kindOf(path: string): Doc["kind"] {
  const top = path.split("/")[0];
  if (top === "research") return path.includes("/sources/") ? "source" : "research";
  return ({ experience: "experience", profile: "profile", companies: "company", postings: "posting", resumes: "resume", reviews: "review", today: "today", audits: "audit" } as const)[
    top as "experience"
  ];
}

export function slugOf(path: string): string {
  if (path.startsWith("research/") && path.endsWith("/README.md")) return path.split("/")[1];
  return path.replace(/^[^/]+\//, "").replace(/\.md$/, "");
}

const DIRS = ["experience", "profile", "companies", "postings", "research", "resumes", "reviews", "today", "audits"];

// `dirs` limits the read to a few folders, for callers that need only those (a doc view).
export function loadDocs(dirs = DIRS): Doc[] {
  // audits/assets/ holds drafted files (banners, paste text), not audits.
  return dirs.flatMap(walk).filter((path) => !path.startsWith("audits/assets/")).map((path) => {
    const src = readFileSync(join(ROOT, path), "utf8");
    try {
      const { meta, body } = splitFrontMatter(src);
      return { path, kind: kindOf(path), slug: slugOf(path), meta, body };
    } catch (e) {
      const line = (e as Error).message.split("\n")[0];
      return { path, kind: kindOf(path), slug: slugOf(path), meta: {}, body: src, error: `front matter does not parse: ${line}` };
    }
  });
}

// Parse `### ID · title` blocks: field bullets, paragraph text, and labeled lists.
export function parseBlocks(doc: Doc): Block[] {
  const blocks: Block[] = [];
  const parts = doc.body.split(/^### /m).slice(1);
  for (const part of parts) {
    const [head, ...rest] = part.split("\n");
    const hm = head.match(/^([A-Z][A-Z0-9]*-\d+)\s*[·:-]\s*(.+)$/);
    if (!hm) continue;
    const block: Block = { id: hm[1], title: hm[2].trim(), fields: {}, text: "", lists: {}, path: doc.path, context: doc.meta.id ?? doc.slug };
    let list: string | null = null;
    let inFields = true;
    const text: string[] = [];
    for (const raw of rest) {
      const line = raw.trimEnd();
      if (/^##\s/.test(line)) break;
      const field = line.match(/^- ([a-z_ ]+):\s*(.*)$/);
      if (inFields && field) {
        block.fields[field[1].trim()] = field[2].trim();
        continue;
      }
      if (line.trim() === "") {
        if (inFields && Object.keys(block.fields).length) inFields = false;
        continue;
      }
      inFields = false;
      const label = line.match(/^([A-Z][A-Za-z ]+):\s*$/);
      if (label) {
        list = label[1].toLowerCase();
        block.lists[list] = [];
        continue;
      }
      // "  - answer: ..." under a list item is the user's answer to that item (written by the app).
      const answer = line.match(/^\s+- answer:\s*(.*)$/);
      if (list && answer && block.lists[list].length) {
        const key = `${list} answers`;
        (block.lists[key] ??= [])[block.lists[list].length - 1] = answer[1];
        continue;
      }
      const item = line.match(/^\s*- (.*)$/);
      if (list && item) block.lists[list].push(item[1]);
      else if (!list) text.push(line);
    }
    block.text = text.join(" ").trim();
    blocks.push(block);
  }
  return blocks;
}

export const csv = (s?: string) => (s ? s.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean) : []);

export function loadClaims(docs = loadDocs()): Block[] {
  return docs.filter((d) => d.kind === "experience").flatMap(parseBlocks);
}

export function loadProfileBlocks(docs = loadDocs()): Block[] {
  return docs.filter((d) => d.kind === "profile").flatMap(parseBlocks);
}

// Fit table rows from a posting body.
export type Req = { requirement: string; status: string; claims: string[]; note: string };
// heading: "Fit check" (the full, agent-written check) or "Jev draft" (the quick pass from `jh evidence`).
export function parseFitTable(body: string, heading = "Fit check"): Req[] {
  const sec = body.split(new RegExp(`^## ${heading}.*$`, "m"))[1];
  if (!sec) return [];
  const rows: Req[] = [];
  for (const line of sec.split("\n")) {
    if (/^## /.test(line)) break;
    if (!line.startsWith("|") || /^\|\s*-/.test(line) || /\|\s*Requirement\s*\|/i.test(line)) continue;
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    if (cells.length < 2) continue;
    rows.push({ requirement: cells[0], status: cells[1].toLowerCase(), claims: (cells[2] ?? "").match(/[A-Z]+-\d+/g) ?? [], note: cells[3] ?? "" });
  }
  return rows;
}

export function citedIds(text: string): string[] {
  return [...new Set(text.match(/\b[A-Z]{2,}-\d+\b/g) ?? [])];
}

export const rel = (p: string) => relative(ROOT, p);

// `## People to ask` in a company file: one bullet per route, with indented `- key: value` fields.
// Agents write it from the user's contacts (`people_url` in profile/target.md); the app only reads it. See AGENTS.md, Companies.
export const ROUTE_KINDS = ["current", "former", "snapshot", "connector", "none"] as const;
export type Route = {
  name: string; // person's name, or the bullet text for a `none` route
  url: string; // a profile in the user's contacts system (people_url)
  route: string;
  job: string; // job evidence and its date
  relationship: string;
  checked: string; // YYYY-MM-DD
  next: string;
  note: string;
};

export function parseRoutes(body: string): Route[] | null {
  const sec = body.split(/^## People to ask\s*$/m)[1];
  if (sec === undefined) return null;
  const out: Route[] = [];
  for (const line of sec.split("\n")) {
    if (/^## /.test(line)) break;
    const head = line.match(/^- (.+)$/);
    if (head) {
      const link = head[1].match(/^\[([^\]]+)\]\(([^)]+)\)/);
      out.push({ name: link ? link[1] : head[1].trim(), url: link ? link[2] : "", route: "", job: "", relationship: "", checked: "", next: "", note: "" });
      continue;
    }
    const field = line.match(/^\s+- (route|job|relationship|checked|next|note):\s*(.*)$/);
    if (field && out.length) out[out.length - 1][field[1] as "route"] = field[2].trim();
  }
  return out;
}

// A route counts as checked when someone confirmed it after the July export: a current job or a connector.
export const isChecked = (r: Route) => r.route === "current" || r.route === "connector";

// `## Hiring teams` in a company file: one `### <team>` block per team, team fields, then one bullet per person
// with indented `- key: value` fields. Agents write it with the hiring-team skill; the app only reads it.
export const TEAM_ROLES = ["hiring-manager", "recruiter", "skip-level", "team-member", "partner", "insider"] as const;
export const CONFIDENCE = ["confirmed", "likely", "possible", "guess"] as const;
export const ALL_TEAMS = "All teams"; // people who apply to every team: recruiters, VPs, insiders
const TEAM_KEYS = ["postings", "org", "checked", "searched", "gap"] as const;
const PERSON_KEYS = ["role", "confidence", "evidence", "reach", "link", "hook"] as const;
export type Person = { name: string; url: string; title: string } & Record<(typeof PERSON_KEYS)[number], string>;
export type Team = { name: string; postings: string[]; people: Person[] } & Record<Exclude<(typeof TEAM_KEYS)[number], "postings">, string>;

export function parseTeams(body: string): Team[] | null {
  const sec = body.split(/^## Hiring teams\s*$/m)[1];
  if (sec === undefined) return null;
  const out: Team[] = [];
  for (const line of sec.split("\n")) {
    if (/^## /.test(line)) break;
    const head = line.match(/^### (.+)$/);
    if (head) {
      out.push({ name: head[1].trim(), postings: [], people: [], org: "", checked: "", searched: "", gap: "" });
      continue;
    }
    const team = out.at(-1);
    if (!team) continue;
    const tf = line.match(/^- (postings|org|checked|searched|gap):\s*(.*)$/);
    if (tf) {
      if (tf[1] === "postings") team.postings = csv(tf[2]);
      else team[tf[1] as "org"] = tf[2].trim();
      continue;
    }
    const p = line.match(/^- (.+)$/);
    if (p) {
      const link = p[1].match(/^\[([^\]]+)\]\(([^)]+)\)\s*(?:·\s*(.*))?$/);
      const [name, title] = link ? [link[1], link[3] ?? ""] : p[1].split(/\s+·\s+/);
      team.people.push({ name: name.trim(), url: link ? link[2] : "", title: (title ?? "").trim(), role: "", confidence: "", evidence: "", reach: "", link: "", hook: "" });
      continue;
    }
    const pf = line.match(/^\s+- (role|confidence|evidence|reach|link|hook):\s*(.*)$/);
    if (pf && team.people.length) team.people[team.people.length - 1][pf[1] as "role"] = pf[2].trim();
  }
  return out;
}

// The teams that apply to one posting (slug "company/posting"): the team whose `postings:` lists it, then `All teams`.
export const teamsFor = (teams: Team[] | null | undefined, slug: string) =>
  (teams ?? []).filter((t) => t.postings.includes(slug.split("/").pop()!) || t.name === ALL_TEAMS);

// Resume and review states. A resume is "sent" when a posting's `resume:` names it; that is not stored on the resume.
export const RESUME_STATUS = ["draft", "final", "retired"];
export const REVIEW_STATUS = ["open", "done"];
export const REVIEW_TYPES = ["screen", "honesty", "outside", "process"];

// `## Log` in a posting or company: dated one-line notes, newest last. The app appends them.
// `- 2026-11-18 · Applied on Greenhouse with resumes/2026-12-01-northwind-reporting.md`
export type LogEntry = { date: string; text: string };
export function parseLog(body: string): LogEntry[] {
  const sec = body.split(/^## Log\s*$/m)[1];
  if (sec === undefined) return [];
  const out: LogEntry[] = [];
  for (const line of sec.split("\n")) {
    if (/^## /.test(line)) break;
    const m = line.match(/^- (\d{4}-\d{2}-\d{2})\s*·\s*(.+)$/);
    if (m) out.push({ date: m[1], text: m[2].trim() });
    else if (/^\s+\S/.test(line) && out.length) out[out.length - 1].text += ` ${line.trim()}`;
  }
  return out;
}

// The `### ` blocks of one `## <name>` section: heading, `- key: value` fields, and the other lines.
function sectionBlocks(body: string, name: string) {
  const sec = body.split(new RegExp(`^## ${name}\\s*$`, "m"))[1]?.split(/^## /m)[0];
  if (sec === undefined) return [];
  return sec.split(/^### /m).slice(1).map((b) => {
    const [head, ...rest] = b.replace(/\n+$/, "").split("\n");
    const fields: Record<string, string> = {};
    const other: string[] = [];
    for (const l of rest) {
      const f = l.match(/^- ([a-z]+): (.*)$/);
      if (f) fields[f[1]] = f[2].trim();
      else other.push(l);
    }
    return { head: head.trim(), fields, other };
  });
}

// `## Application answers` in a posting: every question an application asked and the exact text sent.
// `### 2026-11-30 · Why do you want to work here?` then `- source: ANS-04, ACME-01`, then the answer.
export const ANSWERS = "Application answers";
// `## Answer drafts`: the same blocks, written before the form opens (`jh answer --draft`). Never a record of what was sent.
export const DRAFTS = "Answer drafts";
export type AppAnswer = { date: string; question: string; source: string; answer: string };
export function parseAnswers(body: string, section = ANSWERS): AppAnswer[] {
  return sectionBlocks(body, section).map(({ head, fields, other }) => {
    const m = head.match(/^(\d{4}-\d{2}-\d{2})\s*·\s*(.*)$/);
    return { date: m?.[1] ?? "", question: m?.[2] ?? head, source: fields.source ?? "", answer: other.join("\n").trim() };
  });
}

// `## Outreach` in a posting: one `### Name · role` block per person, with `- url:`, `- next:`, and dated
// events (`- 2026-11-30 · drafted · linkedin`), each with its message as indented `> ` lines.
export const OUTREACH = "Outreach";
export const OUTREACH_EVENTS = ["drafted", "sent", "replied", "note"];
export type ReachEvent = { date: string; kind: string; channel: string; text: string };
export type Contact = { name: string; role: string; url: string; next: string; events: ReachEvent[] };
export function parseOutreach(body: string): Contact[] {
  return sectionBlocks(body, OUTREACH).map(({ head, fields, other }) => {
    const [name, role = ""] = head.split(/\s+·\s+/);
    const events: ReachEvent[] = [];
    for (const l of other) {
      const e = l.match(/^- (\d{4}-\d{2}-\d{2})\s*·\s*([a-z]+)(?:\s*·\s*(.*))?$/);
      if (e) events.push({ date: e[1], kind: e[2], channel: e[3]?.trim() ?? "", text: "" });
      else if (/^\s+> ?/.test(l) && events.length) {
        const last = events[events.length - 1];
        last.text += (last.text ? "\n" : "") + l.replace(/^\s+> ?/, "");
      }
    }
    return { name: name.trim(), role: role.trim(), url: fields.url ?? "", next: fields.next ?? "", events };
  });
}

// `## Interviews` in a posting: one `### <date> · <round>` block per round, oldest first. Agents write it
// with `jh interview`; the app reads it. `with` and `practice` hold one indented bullet per item:
//   ### 2026-12-15 · Hiring manager screen
//   - when: 2026-12-15 15:30-16:00 ET
//   - format: Google Meet
//   - with:
//     - [Jane Doe](https://www.linkedin.com/in/janedoe/) · Engineering Manager
//   - prep: 2026-12-14-interview-acme-hm-screen
//   - practice:
//     - research/2026-12-14-interview-acme-hm-screen/sources/practice-2026-12-14.md · Stories ran long
//   - outcome: Passed; onsite next
export const INTERVIEWS = "Interviews";
export type Interviewer = { name: string; role: string; url: string };
export type Practice = { path: string; note: string };
export type Interview = { date: string; round: string; when: string; format: string; with: Interviewer[]; prep: string; practice: Practice[]; outcome: string; notes: string };
export function parseInterviews(body: string): Interview[] {
  return sectionBlocks(body, INTERVIEWS).map(({ head, fields, other }) => {
    const m = head.match(/^(\d{4}-\d{2}-\d{2})\s*·\s*(.*)$/);
    const iv: Interview = { date: m?.[1] ?? "", round: (m?.[2] ?? head).trim(), when: fields.when ?? "", format: fields.format ?? "", with: [], prep: fields.prep ?? "", practice: [], outcome: fields.outcome ?? "", notes: "" };
    let list: "with" | "practice" | null = null;
    const notes: string[] = [];
    for (const l of other) {
      const open = l.match(/^- (with|practice):\s*$/);
      if (open) {
        list = open[1] as "with";
        continue;
      }
      const item = l.match(/^\s+- (.+)$/);
      if (list && item) {
        const [main, ...rest] = item[1].split(/\s+·\s+/);
        const link = main.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        if (list === "with") iv.with.push({ name: (link ? link[1] : main).trim(), url: link ? link[2] : "", role: rest.join(" · ").trim() });
        else iv.practice.push({ path: main.trim(), note: rest.join(" · ").trim() });
        continue;
      }
      list = null;
      if (l.trim()) notes.push(l.trim());
    }
    iv.notes = notes.join("\n");
    return iv;
  });
}

// Parse `when:` into a start time for sorting and a short label. `2026-12-15 15:30-16:00 ET` or a bare date.
export function interviewTime(iv: Interview): { start: string; minutes: number; zone: string; time: string } {
  const m = iv.when.match(/^(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}):(\d{2})(?:\s*-\s*(\d{1,2}):(\d{2}))?)?(?:\s+([A-Z]{2,4}))?/);
  if (!m) return { start: iv.date, minutes: 0, zone: "", time: "" };
  const [, d, h, mi, h2, mi2, zone = ""] = m;
  const minutes = h && h2 ? Number(h2) * 60 + Number(mi2) - (Number(h) * 60 + Number(mi)) : 0;
  return { start: h ? `${d}T${h.padStart(2, "0")}:${mi}` : d, minutes, zone, time: h ? `${h.padStart(2, "0")}:${mi}` : "" };
}

// Claim IDs a posting's fit check (or its Jev draft) cites: what a resume for it should draw on.
export const postingClaims = (body: string) => [...new Set([...parseFitTable(body), ...parseFitTable(body, "Jev draft")].flatMap((r) => r.claims))];

// Earlier resumes ranked as a starting point for a posting: shared claims with the posting's fit check,
// plus shared tags with the resume's own target. Retired resumes drop out.
export type Near = { path: string; target: string; score: number; shared: number; tags: string[] };
export function nearResumes(docs: Doc[], posting: Doc, limit = 5): Near[] {
  const want = new Set(postingClaims(posting.body));
  const tags = new Set<string>((posting.meta.tags ?? []).map(String));
  const byPath = new Map(docs.map((d) => [d.path, d]));
  return docs
    .filter((d) => d.kind === "resume" && d.meta.status !== "retired")
    .map((d) => {
      const have: string[] = d.meta.claims ?? [];
      const shared = have.filter((id) => want.has(id)).length;
      const t = byPath.get(String(d.meta.target ?? ""));
      const common = ((t?.meta.tags ?? []) as string[]).map(String).filter((x) => tags.has(x));
      // Claim overlap carries the score; tags break ties and help when the posting has no fit check yet.
      const score = (want.size ? shared / want.size : 0) + common.length * 0.05 + (d.meta.status === "final" ? 0.05 : 0);
      return { path: d.path, target: String(d.meta.target ?? ""), score: Math.round(score * 100) / 100, shared, tags: common };
    })
    .filter((n) => n.target !== posting.path)
    .sort((a, b) => b.score - a.score || b.path.localeCompare(a.path))
    .slice(0, limit);
}
