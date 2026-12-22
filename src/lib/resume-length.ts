// Resume length as a parameter, and the randomized 1-page or 2-page test.
// `resume_length` in profile/target.md is 1 (default), 2, or random. With `random`, each posting gets one draw,
// saved as a row in data/resume-length.csv before its resume is drafted. A posting never gets a second draw.
// The rows are the record of the test: an application with no row was not randomized and is never compared.
import { randomInt } from "node:crypto";
import { appendFileSync, closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { type Doc, parseLog, ROOT, splitFrontMatter, targetMeta } from "./store.ts";

export type Pages = 1 | 2;
export type Draw = { posting: string; pages: Pages; drawn: string };

export const DRAWS = "data/resume-length.csv";
const HEADER = "posting,pages,drawn";
const BLOCK = 4; // every 4 draws hold two of each length, so the arms stay balanced inside a batch
export const WINDOW_DAYS = 28; // the follow-up window: an answer after this many days does not count

export function lengthSetting(): Pages | "random" {
  const v = String(targetMeta().resume_length ?? 1);
  if (v === "random") return v;
  if (v !== "1" && v !== "2") throw new Error(`profile/target.md resume_length must be 1, 2, or random (got "${v}")`);
  return Number(v) as Pages;
}

export function loadDraws(): Draw[] {
  const file = join(ROOT, DRAWS);
  if (!existsSync(file)) return [];
  const text = readFileSync(file, "utf8").trim();
  if (!text) return []; // another worker is writing the first row
  const [head, ...rows] = text.split("\n");
  if (head !== HEADER) throw new Error(`${DRAWS} must start with "${HEADER}"`);
  const seen = new Set<string>();
  return rows.map((r) => {
    const [posting, pages, drawn] = r.split(",");
    if (!/^[12]$/.test(pages) || !/^\d{4}-\d{2}-\d{2}$/.test(drawn)) throw new Error(`${DRAWS}: bad row "${r}"`);
    if (seen.has(posting)) throw new Error(`${DRAWS}: two draws for ${posting}`);
    seen.add(posting);
    return { posting, pages: Number(pages) as Pages, drawn };
  });
}

// The saved draw for a posting, or a new one. Workers run in parallel, so the read and the write share a lock.
// `twins` are other posting files for the same job: one job gets one draw.
export function drawLength(posting: string, today: string, twins: string[] = []): Draw & { fresh: boolean } {
  mkdirSync(join(ROOT, "data"), { recursive: true });
  const lock = join(ROOT, `${DRAWS}.lock`);
  let fd = -1;
  for (let i = 0; fd < 0; i++) {
    try {
      fd = openSync(lock, "wx");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      if (i >= 100) throw new Error(`${DRAWS}.lock is held. If no other draw is running, delete that file and retry.`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
  try {
    const draws = loadDraws();
    const had = draws.find((d) => d.posting === posting);
    if (had) return { ...had, fresh: false };
    const twin = draws.find((d) => twins.includes(d.posting));
    if (twin) throw new Error(`${posting} is the same job as ${twin.posting}, which already has a draw. Use that posting file.`);
    const block = draws.slice(draws.length - (draws.length % BLOCK));
    const twos = BLOCK / 2 - block.filter((d) => d.pages === 2).length;
    const pages: Pages = randomInt(BLOCK - block.length) < twos ? 2 : 1;
    const file = join(ROOT, DRAWS);
    appendFileSync(file, `${existsSync(file) ? "" : `${HEADER}\n`}${posting},${pages},${today}\n`);
    return { posting, pages, drawn: today, fresh: true };
  } finally {
    closeSync(fd);
    rmSync(lock);
  }
}

// `pages:` in a resume's front matter: the length it is written and rendered for.
export function resumePages(src: string): Pages {
  const v = String(splitFrontMatter(src).meta.pages ?? 1);
  if (v !== "1" && v !== "2") throw new Error(`pages must be 1 or 2 (got "${v}")`);
  return Number(v) as Pages;
}

// What is wrong with a resume's length for its posting, or "".
export function lengthMismatch(meta: Record<string, any>, draws: Draw[]): string {
  const d = draws.find((x) => x.posting === meta.target);
  const pages = Number(meta.pages ?? 1);
  return d && d.pages !== pages && String(meta.generic) !== "true" ? `its posting drew ${d.pages} page${d.pages === 1 ? "" : "s"}, but the resume has pages: ${pages}` : "";
}

export const pdfPages = (file: string) => readFileSync(file, "latin1").match(/\/Type\s*\/Page[^s]/g)?.length ?? 0;

// The PDF that an Applied log line links, relative to the data folder.
export const sentPdf = (body: string) =>
  parseLog(body)
    .find((e) => e.text.startsWith("Applied"))
    ?.text.match(/\]\((?:\.\.\/)+(resumes\/[^)]+\.pdf)\)/)?.[1];

// `generic: true` in a resume record: a copy of the public resume, sent because the form took only a link to it.
export const isGeneric = (resume?: Doc) => String(resume?.meta.generic) === "true";

export type Row = {
  posting: string;
  company: string;
  via: string;
  pages: Pages; // as drawn: the arm it is analyzed in
  block: number;
  generic: boolean; // the form took only the public generic resume, so the draw could not apply
  drawn: string;
  applied: string; // "" when it was drawn but never sent
  sentPages: number; // counted in the uploaded PDF; 0 when there is none
  status: string;
  mature: boolean; // the window has closed
  positive: string; // date of the first Talking, Interviewing or Offer log line inside the window
  rejected: string; // date of the first Rejected log line inside the window
};

const day = (s: string) => Date.parse(s) / 864e5;
export const daysBetween = (a: string, b: string) => Math.round(day(b) - day(a));
const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

// The first log line of a stage inside the window. The log keeps every stage, so an interview
// that later ends in a rejection still counts as a positive response.
function firstStage(body: string, stage: RegExp, applied: string) {
  const dates = parseLog(body).filter((e) => stage.test(e.text) && e.date >= applied && daysBetween(applied, e.date) <= WINDOW_DAYS).map((e) => e.date);
  return dates.sort()[0] ?? "";
}

export function outcome(d: Doc, today: string) {
  const applied = isDate(String(d.meta.applied ?? "")) ? String(d.meta.applied) : "";
  return {
    applied,
    mature: !!applied && daysBetween(applied, today) > WINDOW_DAYS,
    positive: applied && firstStage(d.body, /^(Talking|Interviewing|Offer)\b/, applied),
    rejected: applied && firstStage(d.body, /^Rejected\b/, applied),
  };
}

// `docs` holds the postings and the resumes.
export function lengthRows(docs: Doc[], draws: Draw[], today: string): Row[] {
  const byPath = new Map(docs.map((d) => [d.path, d]));
  return draws.map((w, i) => {
    const d = byPath.get(w.posting);
    if (!d) throw new Error(`${DRAWS}: no posting ${w.posting}`);
    const pdf = sentPdf(d.body);
    return {
      ...w,
      block: Math.floor(i / BLOCK),
      generic: isGeneric(byPath.get(String(d.meta.resume))),
      company: String(d.meta.company ?? ""),
      via: String(d.meta.via ?? ""),
      sentPages: pdf && existsSync(join(ROOT, pdf)) ? pdfPages(join(ROOT, pdf)) : 0,
      status: String(d.meta.status ?? ""),
      ...outcome(d, today),
    };
  });
}

// The test so far, one entry per drawn length. `jh length` and the Stats page both print this.
export type Arm = {
  pages: Pages;
  drawn: number;
  sent: number; // without the public resume
  generic: number; // sent the public resume: left out
  otherLength: number;
  noPdf: number;
  positive: number; // of all sent, so far
  rejected: number; // of all sent, so far
  closed: number; // the window has passed: only these are compared
  closedPositive: number;
  closedRejected: number;
  interval: [number, number]; // 95%, for closedPositive of closed
  daysToPositive: number | null; // medians, closed only
  daysToRejection: number | null;
  firstClose: string; // the day its first window closes; "" when nothing is sent
};
export type LengthTest = {
  setting: Pages | "random";
  goal: number; // closed windows per length at which to decide (`resume_length_goal`); 0 when not set
  arms: [Arm, Arm]; // 1 page, 2 pages
  diff: { value: number; interval: [number, number]; p: number } | null; // 2 pages minus 1 page; null until both have a closed window
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2 : null;
};

export function lengthTest(rows: Row[]): LengthTest {
  const compared = rows.filter((r) => r.applied && !r.generic);
  const arm = (pages: Pages): Arm => {
    const all = rows.filter((r) => r.pages === pages);
    const sent = compared.filter((r) => r.pages === pages);
    const done = sent.filter((r) => r.mature);
    const k = done.filter((r) => r.positive).length;
    const first = sent.map((r) => r.applied).sort()[0];
    return {
      pages,
      drawn: all.length,
      sent: sent.length,
      generic: all.filter((r) => r.applied && r.generic).length,
      otherLength: sent.filter((r) => r.sentPages && r.sentPages !== r.pages).length,
      noPdf: sent.filter((r) => !r.sentPages).length,
      positive: sent.filter((r) => r.positive).length,
      rejected: sent.filter((r) => r.rejected).length,
      closed: done.length,
      closedPositive: k,
      closedRejected: done.filter((r) => r.rejected).length,
      interval: wilson(k, done.length),
      daysToPositive: median(done.filter((r) => r.positive).map((r) => daysBetween(r.applied, r.positive))),
      daysToRejection: median(done.filter((r) => r.rejected).map((r) => daysBetween(r.applied, r.rejected))),
      firstClose: first ? new Date((day(first) + WINDOW_DAYS + 1) * 864e5).toISOString().slice(0, 10) : "",
    };
  };
  const [a, b] = [arm(1), arm(2)];
  return {
    setting: lengthSetting(),
    goal: Number(targetMeta().resume_length_goal ?? 0),
    arms: [a, b],
    diff:
      a.closed && b.closed
        ? { value: b.closedPositive / b.closed - a.closedPositive / a.closed, interval: newcombe(a.closedPositive, a.closed, b.closedPositive, b.closed), p: blockTest(compared.filter((r) => r.mature)) }
        : null,
  };
}

// --- Statistics for rare events ---

const Z = 1.959964; // 95%
const POWER = 0.841621; // 80%

// Wilson score interval for k of n.
export function wilson(k: number, n: number): [number, number] {
  if (!n) return [0, 1];
  const p = k / n;
  const mid = p + (Z * Z) / (2 * n);
  const half = Z * Math.sqrt((p * (1 - p)) / n + (Z * Z) / (4 * n * n));
  const den = 1 + (Z * Z) / n;
  return [Math.max(0, (mid - half) / den), Math.min(1, (mid + half) / den)];
}

// Newcombe interval for the difference b - a, built from the two Wilson intervals.
export function newcombe(ka: number, na: number, kb: number, nb: number): [number, number] {
  const [a, b] = [na ? ka / na : 0, nb ? kb / nb : 0];
  const [la, ua] = wilson(ka, na);
  const [lb, ub] = wilson(kb, nb);
  return [b - a - Math.hypot(b - lb, ua - a), b - a + Math.hypot(ub - b, a - la)];
}

// Exact two-sided test of "length makes no difference", over the assignments the draw could have made: the
// lengths are shuffled only inside each block of draws. The chance of a two-page count at least as unlikely as this one.
export function blockTest(rows: Pick<Row, "block" | "pages" | "positive">[]): number {
  const choose = (n: number, k: number): number => (k < 0 || k > n ? 0 : k === 0 ? 1 : (choose(n - 1, k - 1) * n) / k);
  let dist = [1]; // dist[x]: the chance that x positive responses fall on two-page resumes
  for (const b of new Set(rows.map((r) => r.block))) {
    const block = rows.filter((r) => r.block === b);
    const twos = block.filter((r) => r.pages === 2).length;
    const k = block.filter((r) => r.positive).length;
    if (!k) continue;
    const next = Array(dist.length + k).fill(0);
    for (let x = 0; x <= k; x++) {
      const p = (choose(twos, x) * choose(block.length - twos, k - x)) / choose(block.length, k);
      dist.forEach((q, i) => (next[i + x] += p * q));
    }
    dist = next;
  }
  const seen = dist[rows.filter((r) => r.pages === 2 && r.positive).length];
  return Math.min(1, dist.filter((p) => p <= seen * (1 + 1e-7)).reduce((a, p) => a + p, 0));
}

// Applications per arm to find a change from rate p to rate q with 80% power at the 5% level.
export const perArm = (p: number, q: number) => Math.ceil(((Z + POWER) ** 2 * (p * (1 - p) + q * (1 - q))) / (p - q) ** 2);
