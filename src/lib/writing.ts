// Recent writing: every saved application answer block in a scope, classified, plus the user's review
// notes from a separate file. Read-only for postings: nothing here writes a posting or profile/answers.md.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { ANSWERS, DRAFTS, ROOT, parseAnswers, splitFrontMatter } from "./store.ts";

// What kind of text a block holds. The first three are prose to review; "uncertain" is shown with them,
// since the rules could not place it. The rest are routine fields, hidden in previews.
export const PROSE = ["letter", "email", "written", "uncertain"] as const;
export const ROUTINE = ["contact", "links", "pay", "eligibility", "survey", "consent", "attachment", "history", "source", "skills", "logistics", "screening", "challenge"] as const;
export type Kind = (typeof PROSE)[number] | (typeof ROUTINE)[number];

// One answer block. `n` counts blocks from 1 within its section, as the posting file lists them.
// `occ` counts blocks with the same question in the same section (the store can hold a repeat).
export type Block = {
  id: string;
  path: string;
  section: "answers" | "drafts";
  n: number;
  occ: number;
  date: string;
  question: string;
  source: string;
  answer: string;
  kind: Kind;
  why: string; // the rule that set `kind`
  fp: string;
};

export type Decision = "keep" | "revise" | "check";
export const DECISIONS: Decision[] = ["keep", "revise", "check"];

// One saved note. `state`: current (matches a block now), changed (same block, different text or source),
// missing (no such block), ambiguous (several blocks could be it).
export type Note = {
  key: string;
  path: string;
  section: "answers" | "drafts";
  date: string;
  occ: number;
  fp: string;
  question: string;
  decision?: Decision;
  include?: "yes" | "no";
  reason: string;
  proposed: string;
  saved: string;
  hash: string; // of the entry's text, for conflict checks
  state?: "current" | "changed" | "missing" | "ambiguous";
  block?: string; // block id when current
};

export type Scope = { mode: "all" } | { mode: "date"; from: string; to: string } | { mode: "paths"; paths: string[] };

export type WritingView = {
  scope: Scope;
  newest: string;
  blocks: Block[];
  others: Block[]; // outside the dates in scope, so the page can say how much it leaves out; empty for a path list
  notes: Note[];
  report: {
    postings: number; // postings in scope
    withAnswers: number;
    empty: string[]; // in scope, no blocks (paths scope only)
    blocks: number;
    recorded: number;
    drafts: number;
    undated: number;
    unreadable: { path: string; error: string }[];
    rejected: string[]; // paths outside postings/
    missing: string[]; // paths that do not exist
    gaps: { path: string; issue: string }[];
  };
  file: { path: string; hash: string; error?: string };
};

export const REVIEW_FILE = "data/writing-review.md";
const SEC_NAME = { answers: ANSWERS, drafts: DRAFTS } as const;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const fingerprint = (question: string, answer: string, source: string) => sha(`${question}\n\u0000${answer}\n\u0000${source}`).slice(0, 12);

// ---------- Classification ----------
// Rules read the question first. The answer's shape decides only two things: a greeting and sign-off
// make a letter, and a bare choice (Yes, No, a number) makes a screening field. Length never decides.
const has = (re: RegExp, s: string) => re.test(s);
const CHOICE = /^(yes|no|n\/a|none|true|false|decline[^\n]*|i (don't|do not) wish[^\n]*|prefer not[^\n]*|\d+(\.\d+)?\+?( years?)?)\.?$/i;
const URL_LINE = /^(https?:\/\/\S+|[\w.-]+\.(com|dev|io|us|org|net)\S*)$/i;

export function classify(question: string, answer: string): { kind: Kind; why: string } {
  const q = question.toLowerCase();
  const a = answer.trim();
  const lines = a.split("\n").map((l) => l.trim()).filter(Boolean);
  if (has(/email body/, q)) return { kind: "email", why: "question names an email body" };
  if (has(/cover letter/, q) && !has(/attach|file ?name|upload/, q)) return { kind: "letter", why: "question names a cover letter" };
  if (lines.length > 2 && /^(hi|hello|dear)\b[^\n]*,$/i.test(lines[0]) && lines.slice(-3).some((l) => /^(thanks|thank you|best|sincerely|regards|cheers)\b/i.test(l)))
    return { kind: "letter", why: "text opens with a greeting and closes with a sign-off" };
  if (CHOICE.test(a)) return { kind: "screening", why: "answer is a single choice" };
  if (has(/sha-?256|\btype [A-Z]{3,}\b/, question)) return { kind: "challenge", why: "anti-bot check" };
  if (has(/in your own words|tell (us|me)|without using ai|by writing/, q)) return { kind: "written", why: "asks for the user's own words" };
  // A question for links is prose when the answer says something besides the links.
  if (has(/\blinks?\b|github|gitlab|portfolio|website|open.?source/, q) && !has(/linkedin/, q)) {
    const prose = lines.some((l) => !URL_LINE.test(l) && l.split(/\s+/).length >= 4);
    return prose ? { kind: "written", why: "links with sentences around them" } : { kind: "links", why: "answer is only links" };
  }
  if (has(/gender|\brace\b|races|ethnic|hispanic|latino|veteran|armed forces|disabilit|ethincity|equal (employment )?opportunity|transgender|sexual orientation|pronoun|\bage\b|communities/, q)) return { kind: "survey", why: "self-identification question" };
  if (has(/\(select|select all|mark all|select one/, q)) return { kind: "screening", why: "multiple-choice question" };
  if (has(/checking this box|clicking|acknowledge|consent|i understand and agree|text message|email me about|keep these details|references|privacy|attestation|i accept|notice|conditional on/, q)) return { kind: "consent", why: "consent or acknowledgment" };
  if (has(/salary|compensation|\bpay\b/, q)) return { kind: "pay", why: "pay question" };
  if (has(/resume|résumé|\bcv\b|attach|upload/, q)) return { kind: "attachment", why: "file field" };
  if (has(/authori[sz]ed|sponsor|visa|eligible to work|able to work in|relocat|located|reside|residence|currently based|based in|where are you|location|country|\bcity\b|\bstate\b|province|in person|citizen|north america|americas/, q)) return { kind: "eligibility", why: "work location or authorization" };
  if (has(/^(employment|work experience) \d|education|discipline|^(start|end) date|current (or most recent |or last )?(company|role|employer)|job title|company worked|employer|company name|most recent company|worked (at|for)|previously worked|ever worked|institution|degree|school|major|field of study/, q)) return { kind: "history", why: "employment or education field" };
  if (has(/hear about|learn about|discover|referred|how familiar|brought you|found this/, q)) return { kind: "source", why: "how the user found the role" };
  if (has(/languages?\b|programming|framework|technolog|expertise|years of|experience with|be\/fe|proficient/, q)) return { kind: "skills", why: "skills or years" };
  if (has(/start (a new role|working)|earliest|deadline|timeline|how quickly|availability|could you start|work arrangement|employment or a contract|submission option/, q)) return { kind: "logistics", why: "timing question" };
  if (has(/^(legal |preferred |full |first |last )*(first |last )?name\b|(first|last|legal|full) ?name|preferred name|name pronunciation|name you'd prefer|e-?mail|phone|address|zip|postal|linkedin|twitter|birth name|^from$|^to$|^subject$|^start your application/, q)) return { kind: "contact", why: "contact field" };
  if (has(/^why\b|why (do|are|join|you)|interest|describe|tell (us|me)|anything else|additional information|elaborate|writing something|accomplishment|shipped|bullets|proud|share with|match for|a time you|you need to implement|we're building/, q)) return { kind: "written", why: "open question" };
  return { kind: "uncertain", why: "no rule matched" };
}

export const isProse = (k: Kind) => (PROSE as readonly string[]).includes(k);

// ---------- Collection ----------
function postingPaths(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    const abs = join(ROOT, dir);
    if (!existsSync(abs)) return;
    for (const name of readdirSync(abs)) {
      if (name.startsWith(".")) continue;
      const p = join(dir, name);
      if (statSync(join(ROOT, p)).isDirectory()) walk(p);
      else if (name.endsWith(".md")) out.push(p);
    }
  };
  walk("postings");
  return out.sort();
}

// A data-relative posting path, or null when it points outside postings/.
export function postingPath(raw: string): string | null {
  const p = normalize(raw.trim().replace(/^\.\//, "").replace(/#.*$/, ""));
  return /^postings\/[^]+\.md$/.test(p) && !p.split("/").includes("..") ? p : null;
}

// Every block of one posting, in file order, with what the parser could not read.
function blocksOf(path: string, body: string): { blocks: Block[]; gaps: string[] } {
  const blocks: Block[] = [];
  const gaps: string[] = [];
  for (const section of ["answers", "drafts"] as const) {
    const name = SEC_NAME[section];
    const heads = body.match(new RegExp(`^## ${name}\\s*$`, "gm")) ?? [];
    if (heads.length > 1) gaps.push(`${heads.length} "## ${name}" sections; the parser reads only the first`);
    const sec = body.split(new RegExp(`^## ${name}\\s*$`, "m"))[1]?.split(/^## /m)[0];
    if (sec !== undefined && sec.split(/^### /m)[0].trim()) gaps.push(`text under "## ${name}" before its first block is not part of any answer`);
    const seen = new Map<string, number>();
    parseAnswers(body, name).forEach((b, i) => {
      if (!b.date) gaps.push(`${name} block ${i + 1} has no date`);
      if (!b.answer) gaps.push(`${name} block ${i + 1} has no text`);
      const occ = (seen.get(b.question) ?? 0) + 1;
      seen.set(b.question, occ);
      blocks.push({ id: `${path}#${section === "answers" ? "a" : "d"}${i + 1}`, path, section, n: i + 1, occ, ...b, ...classify(b.question, b.answer), fp: fingerprint(b.question, b.answer, b.source) });
    });
  }
  return { blocks, gaps };
}

// The blocks in a scope. A date scope keeps undated blocks of the postings it reads, so they stay visible.
export function collect(scope?: Scope): WritingView {
  const report: WritingView["report"] = { postings: 0, withAnswers: 0, empty: [], blocks: 0, recorded: 0, drafts: 0, undated: 0, unreadable: [], rejected: [], missing: [], gaps: [] };
  const read = (p: string) => {
    try {
      const src = readFileSync(join(ROOT, p), "utf8");
      let body = src;
      try {
        body = splitFrontMatter(src).body;
      } catch (e) {
        report.gaps.push({ path: p, issue: `front matter does not parse (${(e as Error).message.split("\n")[0]}); read the body as is` });
      }
      return blocksOf(p, body);
    } catch (e) {
      report.unreadable.push({ path: p, error: (e as Error).message.split("\n")[0] });
      return null;
    }
  };
  const all: Block[] = [];
  const others: Block[] = [];
  let newest = "";
  let paths: string[];
  if (scope?.mode === "paths") {
    paths = [];
    for (const raw of scope.paths.filter((s) => s.trim())) {
      const p = postingPath(raw);
      if (!p) report.rejected.push(raw.trim());
      else if (!existsSync(join(ROOT, p))) report.missing.push(p);
      else if (!paths.includes(p)) paths.push(p);
    }
  } else paths = postingPaths();
  const per = new Map<string, Block[]>();
  for (const p of paths) {
    const got = read(p);
    if (!got) continue;
    per.set(p, got.blocks);
    for (const issue of got.gaps) report.gaps.push({ path: p, issue });
    for (const b of got.blocks) if (b.date > newest) newest = b.date;
  }
  const s: Scope = scope ?? { mode: "date", from: newest, to: newest };
  for (const [p, blocks] of per) {
    if (s.mode !== "paths") {
      const inDates = (b: Block) => s.mode === "all" || (!!b.date && b.date >= s.from && b.date <= s.to);
      const joins = blocks.some(inDates); // a posting joins a date scope through its dated blocks
      for (const b of blocks) (joins && (!b.date || inDates(b)) ? all : others).push(b);
      if (!joins) continue;
      report.postings++;
      report.withAnswers += blocks.some((b) => b.section === "answers") ? 1 : 0;
    } else {
      all.push(...blocks);
      report.postings++;
      if (blocks.some((b) => b.section === "answers")) report.withAnswers++;
      else report.empty.push(p);
    }
  }
  if (s.mode !== "paths") report.gaps = report.gaps.filter((g) => all.some((b) => b.path === g.path));
  report.blocks = all.length;
  report.recorded = all.filter((b) => b.section === "answers").length;
  report.drafts = all.filter((b) => b.section === "drafts").length;
  report.undated = all.filter((b) => !b.date).length;
  const { notes, hash, error } = readNotes();
  matchNotes(notes, [...per.values()].flat());
  return { scope: s, newest, blocks: all, others, notes, report, file: { path: REVIEW_FILE, hash, error } };
}

// ---------- Review notes ----------
// data/writing-review.md: one `### ` entry per reviewed block. The heading is the block's identity:
//   ### postings/acme/eng.md · answers · 2026-12-17 · 1 · 3f2a9c0d1b7e
//   - question: Why Acme?
//   - decision: revise
//   - include: yes
//   - saved: 2026-12-18
//   - reason: Opens with "I want to".
//   - proposed:
//     > I build tools that...
const HEAD = /^### (postings\/\S+\.md) · (answers|drafts) · (\d{4}-\d{2}-\d{2}|no date) · (\d+) · ([0-9a-f]{12})\s*$/;
export const noteKey = (n: { path: string; section: string; date: string; occ: number; question: string }) => `${n.path}\u0000${n.section}\u0000${n.date}\u0000${n.occ}\u0000${n.question}`;

export function parseNotes(src: string): { notes: Note[]; error?: string } {
  const notes: Note[] = [];
  const lines = src.split("\n");
  let cur: Note | null = null;
  let raw: string[] = [];
  let field = "";
  const close = () => {
    if (!cur) return;
    cur.hash = sha(raw.join("\n").trimEnd()).slice(0, 12);
    cur.key = noteKey(cur);
    notes.push(cur);
    cur = null;
  };
  for (const [i, l] of lines.entries()) {
    if (l.startsWith("### ")) {
      close();
      const m = l.match(HEAD);
      if (!m) return { notes, error: `line ${i + 1}: entry heading does not parse` };
      cur = { key: "", path: m[1], section: m[2] as Note["section"], date: m[3] === "no date" ? "" : m[3], occ: Number(m[4]), fp: m[5], question: "", reason: "", proposed: "", saved: "", hash: "" };
      raw = [l];
      field = "";
      continue;
    }
    if (!cur) continue;
    const c: Note = cur;
    raw.push(l);
    const f = l.match(/^- (question|decision|include|saved|reason|proposed):\s?(.*)$/);
    if (f) {
      field = f[1];
      const v = f[2];
      if (field === "decision") {
        if (!DECISIONS.includes(v as Decision)) return { notes, error: `line ${i + 1}: unknown decision "${v}"` };
        c.decision = v as Decision;
      } else if (field === "include") {
        if (v !== "yes" && v !== "no") return { notes, error: `line ${i + 1}: include is yes or no` };
        c.include = v;
      } else if (field === "question" || field === "saved") c[field] = v;
      else if (field === "reason" || field === "proposed") c[field] = v;
      continue;
    }
    const q = l.match(/^ {2}> ?(.*)$/);
    if (q && (field === "reason" || field === "proposed")) {
      c[field] += (c[field] ? "\n" : "") + q[1];
      continue;
    }
    if (l.trim() && !l.startsWith("#")) return { notes, error: `line ${i + 1}: unexpected text in an entry` };
  }
  close();
  return { notes };
}

const quoted = (key: string, text: string) => {
  const t = text.replace(/\r/g, "").trim();
  if (!t) return [];
  const ls = t.split("\n");
  return ls.length === 1 && key === "reason" ? [`- ${key}: ${ls[0]}`] : [`- ${key}:`, ...ls.map((l) => `  > ${l}`.trimEnd())];
};

export function formatNote(n: Note): string[] {
  return [
    `### ${n.path} · ${n.section} · ${n.date || "no date"} · ${n.occ} · ${n.fp}`,
    `- question: ${n.question.replace(/\s*\n\s*/g, " ")}`,
    ...(n.decision ? [`- decision: ${n.decision}`] : []),
    ...(n.include ? [`- include: ${n.include}`] : []),
    `- saved: ${n.saved}`,
    ...quoted("reason", n.reason),
    ...quoted("proposed", n.proposed),
  ];
}

const FILE_HEAD = [
  "# Writing review",
  "",
  "Review notes on saved application writing, written by the app's Writing page. Each entry names one answer block:",
  "posting path · section · date · occurrence of its question · fingerprint of its question, text and source.",
  "A note whose block changed or went away stays here and shows as stale. It is never moved to another block.",
  "",
];

function readNotes(): { notes: Note[]; hash: string; error?: string; src: string } {
  const abs = join(ROOT, REVIEW_FILE);
  if (!existsSync(abs)) return { notes: [], hash: "", src: "" };
  const src = readFileSync(abs, "utf8");
  const { notes, error } = parseNotes(src);
  return { notes, hash: sha(src).slice(0, 12), error, src };
}

// Attach each note to the block it names, or mark it stale. `known`: every block read; a note on a
// posting that was not read stays unjudged.
function matchNotes(notes: Note[], known: Block[]) {
  const read = new Set(known.map((b) => b.path));
  const byKey = new Map<string, Block[]>();
  for (const b of known) {
    const k = noteKey(b);
    byKey.set(k, [...(byKey.get(k) ?? []), b]);
  }
  for (const n of notes) {
    if (!read.has(n.path)) continue; // outside the postings read; leave unjudged
    const hits = byKey.get(n.key) ?? [];
    // No block has this identity, but one in the same section has the same text or question: it may have
    // moved (new date, a repeat removed). Too unsure to attach.
    const near = known.some((b) => b.path === n.path && b.section === n.section && (b.fp === n.fp || b.question === n.question));
    if (hits.length > 1) n.state = "ambiguous";
    else if (!hits.length) n.state = near ? "ambiguous" : "missing";
    else if (hits[0].fp !== n.fp) n.state = "changed";
    else {
      n.state = "current";
      n.block = hits[0].id;
    }
  }
}

export type SaveOp = { block: { path: string; section: "answers" | "drafts"; n: number }; fp: string; prev: string; decision?: Decision | null; include?: "yes" | "no" | null; reason?: string; proposed?: string };

const today = () => new Date().toLocaleDateString("en-CA");

// Save, change or clear the note on one block. `fp` must match the block now (the text the user read),
// and `prev` must match the entry's hash as the user loaded it ("" for none), or the save is refused.
export function saveNote(op: SaveOp): { note: Note | null; hash: string } {
  const p = postingPath(op.block?.path ?? "");
  if (!p) throw new Error("Notes go on a posting under postings/");
  if (op.decision != null && !DECISIONS.includes(op.decision)) throw new Error(`Unknown decision "${op.decision}"`);
  if (op.include != null && op.include !== "yes" && op.include !== "no") throw new Error("include is yes or no");
  const reason = (op.reason ?? "").replace(/\r/g, "").trim();
  const proposed = (op.proposed ?? "").replace(/\r/g, "").trim();
  if (reason.length > 4000 || proposed.length > 8000) throw new Error("Note is too long");
  if (!existsSync(join(ROOT, p))) throw new Error(`No such posting: ${p}`);
  const { blocks } = blocksOf(p, splitFrontMatter(readFileSync(join(ROOT, p), "utf8")).body);
  const b = blocks.find((x) => x.section === op.block.section && x.n === op.block.n);
  if (!b || b.fp !== op.fp) throw new Error("This answer changed in the posting since the page loaded. Reload to review the current text.");
  const { notes, error, src } = readNotes();
  if (error) throw new Error(`${REVIEW_FILE} does not parse (${error}). Fix it by hand; nothing was saved.`);
  const key = noteKey(b);
  const at = notes.findIndex((n) => n.key === key && n.fp === b.fp);
  const had = at >= 0 ? notes[at] : null;
  if ((had?.hash ?? "") !== (op.prev ?? "")) throw new Error("This note was changed elsewhere since the page loaded. Nothing was saved.");
  const next: Note = {
    key,
    path: b.path,
    section: b.section,
    date: b.date,
    occ: b.occ,
    fp: b.fp,
    question: b.question,
    decision: op.decision === undefined ? had?.decision : op.decision ?? undefined,
    include: op.include === undefined ? had?.include : op.include ?? undefined,
    reason: op.reason === undefined ? had?.reason ?? "" : reason,
    proposed: op.proposed === undefined ? had?.proposed ?? "" : proposed,
    saved: today(),
    hash: "",
  };
  const empty = !next.decision && !next.include && !next.reason && !next.proposed;
  const kept = notes.filter((_, i) => i !== at);
  const out = empty ? kept : at >= 0 ? [...notes.slice(0, at), next, ...notes.slice(at + 1)] : [...notes, next];
  const text = `${[...FILE_HEAD, ...out.flatMap((n, i) => [...(i ? [""] : []), ...formatNote(n)])].join("\n")}\n`;
  // Check the new file reads back to the same notes before it replaces the old one.
  const back = parseNotes(text);
  if (back.error || back.notes.length !== out.length) throw new Error(`The note would not read back (${back.error ?? "count differs"}); nothing was saved.`);
  const abs = join(ROOT, REVIEW_FILE);
  if (existsSync(abs) && readFileSync(abs, "utf8") !== src) throw new Error("The review file changed during the save. Reload and save again.");
  mkdirSync(dirname(abs), { recursive: true });
  const tmp = `${abs}.tmp-${process.pid}`;
  writeFileSync(tmp, text);
  renameSync(tmp, abs);
  const saved = empty ? null : back.notes.find((n) => n.key === key && n.fp === b.fp) ?? null;
  if (saved) Object.assign(saved, { state: "current", block: b.id });
  return { note: saved, hash: sha(text).slice(0, 12) };
}
