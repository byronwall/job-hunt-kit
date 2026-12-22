// jh: check, search, and export the Markdown store. Run with `pnpm jh <command>`.
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { stringify } from "yaml";
import { cachedJobs, feedKey, fetchPosting, hasSoftwareRole, loadFeeds, loadFeedState, noteFeed, normalize, probe, pullFeed, pullPlan, BUDGET, MAX_GAP, saveFeeds, saveFeedState, workdayFeed, type Feed, type FeedState, type Job } from "../src/lib/feeds.ts";
import { search } from "../src/lib/search.ts";
import { daysBetween, drawLength, DRAWS, blockTest, isGeneric, lengthMismatch, lengthRows, lengthSetting, loadDraws, newcombe, outcome, pdfPages, perArm, sentPdf, wilson, WINDOW_DAYS, type Pages, type Row } from "../src/lib/resume-length.ts";
import { codexLink } from "../src/lib/codex.ts";
import { fetchForm, needsDraft, type FormField } from "../src/lib/forms.ts";
import { addAnswer, addLog, addOutreach, buildIndex, markApplied, setInterview, setSection, setStatus } from "../src/lib/server.ts";
import { nextSteps, prompts, workEvidence } from "../src/lib/prompts.ts";
import { expandK, textPayRange } from "../src/lib/measures.ts";
import { fitScore, KIND_LABEL, scoreKey, scoreRows } from "../src/lib/fit-score.ts";
import { combine, draftFitTable, matchClaims, SUPPORTED, writeDraft } from "../src/lib/jev-evidence.ts";
import { decide, judge, jevKey, why, VERSION as JEV_VERSION, type Answers, type Decision } from "../src/lib/jev.ts";
import {
  CLAIM_STATUS,
  FITS,
  POSTING_STATUS,
  REQ_STATUS,
  ROOT,
  targetMeta,
  citedIds,
  csv,
  loadClaims,
  loadDocs,
  loadProfileBlocks,
  parseFitTable,
  parseRoutes,
  parseTeams,
  teamsFor,
  ROUTE_KINDS,
  TEAM_ROLES,
  CONFIDENCE,
  ALL_TEAMS,
  RESUME_STATUS,
  REVIEW_STATUS,
  REVIEW_TYPES,
  nearResumes,
  parseLog,
  parseAnswers,
  parseOutreach,
  parseInterviews,
  type Block,
} from "../src/lib/store.ts";

const [cmd, ...args] = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? undefined : (args[i + 1] ?? "");
};
const has = (name: string) => args.includes(`--${name}`);
// Every value of a flag that may repeat (`--with A --with B`).
const flags = (name: string) => args.flatMap((a, i) => (a === `--${name}` && args[i + 1] !== undefined ? [args[i + 1]] : []));
const positional = () => args.filter((a, i) => !a.startsWith("--") && !args[i - 1]?.startsWith("--"));
const today = () => new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD
const list = (v?: string) => (v ?? "").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
const yml = (meta: Record<string, unknown>) => stringify(meta, { lineWidth: 0 });
const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

function check() {
  const docs = loadDocs();
  const claims = loadClaims(docs);
  const profile = loadProfileBlocks(docs);
  const ids = new Map<string, string>();
  const errors: string[] = [];
  const warn: string[] = [];
  const draws = loadDraws();
  // Project tiers from profile/target.md resume_projects: every PROJ claim sits in exactly one.
  const tiers = docs.find((d) => d.path === "profile/target.md")?.meta.resume_projects ?? {};
  // People to ask routes must link the user's contacts system when profile/target.md sets people_url.
  const people = String(docs.find((d) => d.path === "profile/target.md")?.meta.people_url ?? "");
  const projectTier = new Map<string, string>();
  for (const tier of ["featured", "optional", "hidden"])
    for (const list of Object.values(tiers[tier] ?? {}) as string[][])
      for (const id of list) {
        if (projectTier.has(id)) errors.push(`profile/target.md: ${id} is in resume_projects ${projectTier.get(id)} and ${tier}`);
        projectTier.set(id, tier);
      }
  for (const c of claims)
    if (c.id.startsWith("PROJ-") && c.fields.status !== "retired" && !projectTier.has(c.id))
      warn.push(`${c.path}: ${c.id} has no tier in profile/target.md resume_projects (featured | optional | hidden)`);
  for (const b of [...claims, ...profile]) {
    if (ids.has(b.id)) errors.push(`${b.path}: duplicate ID ${b.id} (also in ${ids.get(b.id)})`);
    ids.set(b.id, b.path);
    const st = b.fields.status;
    if (!st) errors.push(`${b.path}: ${b.id} has no status`);
    else if (!CLAIM_STATUS.includes(st)) errors.push(`${b.path}: ${b.id} has unknown status "${st}"`);
  }
  for (const b of claims) {
    if (!b.fields.skills) warn.push(`${b.path}: ${b.id} has no skills`);
    if (!b.text) warn.push(`${b.path}: ${b.id} has no paragraph account`);
  }
  const companies = new Set(docs.filter((d) => d.kind === "company").map((d) => d.slug));
  const paths = new Set(docs.map((d) => d.path));
  const postingSlugs = new Set(docs.filter((d) => d.kind === "posting").map((d) => d.slug));
  const runs = new Set(docs.filter((d) => d.kind === "research").map((d) => d.slug));
  for (const d of docs) if (d.error) errors.push(`${d.path}: ${d.error}`);
  const prefixes = new Set([...ids.keys()].map((id) => id.split("-")[0]));
  for (const d of docs) {
    const need = (k: string) => d.meta[k] === undefined && errors.push(`${d.path}: missing "${k}"`);
    if (d.error) continue;
    if (d.kind === "experience") ["id", "kind", "org"].forEach(need);
    if ((d.kind === "posting" || d.kind === "company") && d.meta.research !== undefined) {
      if (!Array.isArray(d.meta.research)) errors.push(`${d.path}: research must be a list`);
      else for (const r of d.meta.research) if (!runs.has(r)) errors.push(`${d.path}: unknown research run "${r}"`);
    }
    if (d.kind === "company") {
      ["name", "fit", "status"].forEach(need);
      if (d.meta.website && !/^https?:\/\/[^\s/]+\.[^\s]+$/.test(d.meta.website)) errors.push(`${d.path}: website must be a full URL (got "${d.meta.website}")`);
      if (!d.meta.website) warn.push(`${d.path}: no website`);
      if (d.meta.fit && !FITS.includes(d.meta.fit)) errors.push(`${d.path}: unknown fit "${d.meta.fit}"`);
      const f = d.meta.facts;
      if (f) {
        const num = (v: unknown, k: string) => v !== undefined && typeof v !== "number" && errors.push(`${d.path}: facts.${k} must be a plain number`);
        num(f.founded, "founded");
        num(f.employees, "employees");
        num(f.funding, "funding");
        num(f.last_round?.amount, "last_round.amount");
        num(f.valuation?.amount, "valuation.amount");
        num(f.revenue?.amount, "revenue.amount");
        if (f.investors !== undefined && !Array.isArray(f.investors)) errors.push(`${d.path}: facts.investors must be a list`);
        if (!Array.isArray(f.sources) || !f.sources.length) errors.push(`${d.path}: facts needs a sources list`);
      }
      for (const r of parseRoutes(d.body) ?? []) {
        const at = `${d.path}: People to ask "${r.name}"`;
        if (!(ROUTE_KINDS as readonly string[]).includes(r.route)) errors.push(`${at} needs route: ${ROUTE_KINDS.join(" | ")}`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(r.checked)) errors.push(`${at} needs checked: YYYY-MM-DD`);
        if (r.route !== "none" && people && !r.url.startsWith(people)) errors.push(`${at} must link a profile under people_url (${people})`);
      }
      const seen = new Map<string, string>();
      for (const t of parseTeams(d.body) ?? []) {
        const at = `${d.path}: Hiring teams "${t.name}"`;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(t.checked)) errors.push(`${at} needs checked: YYYY-MM-DD`);
        if (t.name !== ALL_TEAMS && !t.postings.length) errors.push(`${at} needs postings: (or name it "${ALL_TEAMS}")`);
        for (const s of t.postings) {
          if (!postingSlugs.has(`${d.slug}/${s}`)) errors.push(`${at} lists unknown posting "${s}" (no postings/${d.slug}/${s}.md)`);
          if (seen.has(s)) errors.push(`${at} lists "${s}", already in "${seen.get(s)}"`);
          seen.set(s, t.name);
        }
        for (const p of t.people) {
          const pat = `${at} person "${p.name}"`;
          if (!(TEAM_ROLES as readonly string[]).includes(p.role)) errors.push(`${pat} needs role: ${TEAM_ROLES.join(" | ")}`);
          if (!(CONFIDENCE as readonly string[]).includes(p.confidence)) errors.push(`${pat} needs confidence: ${CONFIDENCE.join(" | ")}`);
          if (!p.evidence) errors.push(`${pat} needs evidence:`);
        }
        // Public profiles only: no email addresses or phone numbers anywhere in a team block.
        const raw = JSON.stringify(t);
        if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(raw.replace(/https?:\/\/[^\s"]+/g, ""))) errors.push(`${at} holds an email address`);
        if (/(\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}\b/.test(raw)) errors.push(`${at} holds a phone number`);
      }
    }
    if (d.kind === "posting") {
      ["title", "company", "url", "status", "fit"].forEach(need);
      if (d.meta.fit && !FITS.includes(d.meta.fit)) errors.push(`${d.path}: unknown fit "${d.meta.fit}"`);
      if (d.meta.status && !POSTING_STATUS.includes(d.meta.status)) errors.push(`${d.path}: unknown status "${d.meta.status}"`);
      if (d.meta.fit === "poor" && !d.meta.fit_why) errors.push(`${d.path}: fit is poor but fit_why is empty`);
      for (const [k, v] of Object.entries(d.meta.dealbreakers ?? {}))
        if (!["yes", "no", "unknown"].includes(String(v))) errors.push(`${d.path}: dealbreakers.${k} must be yes, no, or unknown (got "${v}")`);
      if (d.meta.red_flags !== undefined && !Array.isArray(d.meta.red_flags)) errors.push(`${d.path}: red_flags must be a list`);
      if (d.meta.fit !== "unchecked" && !d.meta.dealbreakers) warn.push(`${d.path}: fit is set but dealbreakers is missing`);
      if (d.meta.company && !companies.has(d.meta.company)) warn.push(`${d.path}: no companies/${d.meta.company}.md`);
      if (d.meta.resume && !paths.has(String(d.meta.resume))) errors.push(`${d.path}: resume "${d.meta.resume}" does not exist`);
      if (["applied", "talking", "interviewing", "offer"].includes(d.meta.status) && !d.meta.applied) warn.push(`${d.path}: status is ${d.meta.status} but applied: (date) is empty`);
      for (const r of [...parseFitTable(d.body), ...parseFitTable(d.body, "Jev draft")])
        if (!REQ_STATUS.includes(r.status)) errors.push(`${d.path}: fit row "${r.requirement}" has unknown status "${r.status}"`);
      for (const iv of parseInterviews(d.body)) {
        const at = `${d.path}: Interviews "${iv.date} · ${iv.round}"`;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(iv.date)) errors.push(`${at} heading must be "### YYYY-MM-DD · <round>"`);
        if (iv.when && !/^\d{4}-\d{2}-\d{2}(\s+\d{1,2}:\d{2}(\s*-\s*\d{1,2}:\d{2})?\s+[A-Z]{2,4})?$/.test(iv.when)) errors.push(`${at} when: must be "YYYY-MM-DD", or "YYYY-MM-DD 15:30-16:00 ET" (got "${iv.when}")`);
        if (iv.when && !iv.when.startsWith(iv.date)) errors.push(`${at} when: date differs from the heading`);
        if (iv.prep && !runs.has(iv.prep)) errors.push(`${at} prep: unknown research run "${iv.prep}"`);
        for (const w of iv.with) if (w.url && !/^https:\/\/(www\.)?linkedin\.com\/in\/[^\s/]+\/?$/.test(w.url)) errors.push(`${at} with "${w.name}": link must be a public LinkedIn profile URL`);
        for (const pr of iv.practice) if (!/^research\/[^/]+\/sources\/practice-[\w-]+\.md$/.test(pr.path) || !paths.has(pr.path)) errors.push(`${at} practice: no file ${pr.path}`);
        if (/[\w.+-]+@[\w-]+\.[\w.]+/.test(JSON.stringify(iv).replace(/https?:\/\/[^\s"]+/g, ""))) errors.push(`${at} holds an email address`);
      }
    }
    if (d.kind === "resume") {
      // Front matter `claims` must list exactly the IDs the resume cites (Omitted and Questions excluded).
      const body = d.body.replace(/\n## (Omitted|Questions)\b[\s\S]*?(?=\n## |$)/g, "\n");
      const cited = new Set((body.match(/\[[A-Z]+-\d+(?:, *[A-Z]+-\d+)*\]/g) ?? []).flatMap((m) => citedIds(m)));
      const listed = new Set<string>(d.meta.claims ?? []);
      const extra = [...listed].filter((id) => !cited.has(id));
      const missing = [...cited].filter((id) => !listed.has(id));
      if (extra.length) errors.push(`${d.path}: claims lists ${extra.join(", ")}, but the body does not cite them`);
      if (missing.length) errors.push(`${d.path}: body cites ${missing.join(", ")}, but claims does not list them`);
      for (const c of claims) if (cited.has(c.id) && c.fields.status === "retired") errors.push(`${d.path}: cites retired ${c.id}`);
      for (const id of cited) if (projectTier.get(id) === "hidden") errors.push(`${d.path}: cites ${id}, a hidden project (profile/target.md resume_projects)`);
      // `Avoid:` lists hold wording a review rejected. A claim's phrases apply to lines that cite it; a profile block's to every line.
      // Only drafts are checked: final and retired resumes are the record of what was sent.
      if (d.meta.status === "draft")
        for (const line of body.split("\n")) {
          const ids = new Set((line.match(/\[[A-Z]+-\d+(?:, *[A-Z]+-\d+)*\]/g) ?? []).flatMap((m) => citedIds(m)));
          for (const b of [...claims.filter((c) => ids.has(c.id)), ...profile])
            for (const item of b.lists.avoid ?? []) {
              const phrase = item.match(/^"([^"]+)"/)?.[1];
              if (phrase && line.toLowerCase().includes(phrase.toLowerCase())) warn.push(`${d.path}: "${phrase}" is on ${b.id}'s Avoid list: ${item.slice(phrase.length + 2).replace(/^\s*—\s*/, "")}`);
            }
        }
      if (d.meta.status && !RESUME_STATUS.includes(d.meta.status)) errors.push(`${d.path}: status must be ${RESUME_STATUS.join(" | ")}`);
      if (![undefined, 1, 2].includes(d.meta.pages)) errors.push(`${d.path}: pages must be 1 or 2`);
      const wrong = d.meta.status !== "retired" && lengthMismatch(d.meta, draws);
      if (wrong) warn.push(`${d.path}: ${wrong}`);
      if (d.meta.base && !paths.has(String(d.meta.base))) errors.push(`${d.path}: base "${d.meta.base}" does not exist`);
      if (d.meta.target && !paths.has(String(d.meta.target))) errors.push(`${d.path}: target "${d.meta.target}" does not exist`);
    }
    if (d.kind === "review") {
      ["title", "date", "type", "resumes", "status"].forEach(need);
      if (d.meta.type && !REVIEW_TYPES.includes(d.meta.type)) errors.push(`${d.path}: type must be ${REVIEW_TYPES.join(" | ")}`);
      if (d.meta.status && !REVIEW_STATUS.includes(d.meta.status)) errors.push(`${d.path}: status must be open or done`);
      if (d.meta.score !== undefined && !(typeof d.meta.score === "number" && d.meta.score >= 1 && d.meta.score <= 10)) errors.push(`${d.path}: score must be a number from 1 to 10`);
      for (const r of [d.meta.resumes ?? []].flat()) if (!paths.has(String(r))) errors.push(`${d.path}: resumes lists "${r}", which does not exist`);
      const open = (d.body.match(/^- \[ \] /gm) ?? []).length;
      if (d.meta.status === "done" && open) warn.push(`${d.path}: status is done but ${open} items are open`);
    }
    if (d.kind === "posting" || d.kind === "company")
      for (const line of (d.body.split(/^## Log\s*$/m)[1]?.split(/^## /m)[0] ?? "").split("\n"))
        if (/^- /.test(line) && !/^- \d{4}-\d{2}-\d{2}\s*·\s*\S/.test(line)) errors.push(`${d.path}: Log line must be "- YYYY-MM-DD · text": ${line.slice(0, 60)}`);
    if (d.kind === "research") ["topic", "date"].forEach(need);
    if (d.kind === "audit") {
      ["title", "subject", "date"].forEach(need);
      if (d.meta.status && !["open", "done"].includes(d.meta.status)) errors.push(`${d.path}: status must be open or done`);
    }
    // Every cited ID must exist.
    if (d.kind === "posting" || d.kind === "resume" || d.kind === "review" || d.kind === "profile" || d.kind === "audit")
      for (const id of citedIds(d.body))
        if (!ids.has(id) && prefixes.has(id.split("-")[0])) errors.push(`${d.path}: cites unknown ${id}`);
  }
  warn.forEach((w) => console.log(`warn   ${w}`));
  errors.forEach((e) => console.log(`error  ${e}`));
  const n = (k: string) => docs.filter((d) => d.kind === k).length;
  console.log(
    `${errors.length ? "fail" : "ok"}     ${claims.length} claims, ${profile.length} profile blocks, ${n("company")} companies, ${n("posting")} postings, ${n("research")} research runs, ${n("resume")} resumes, ${n("review")} reviews, ${n("audit")} audits`,
  );
  if (errors.length) process.exit(1);
}

function claims() {
  const skill = csv(flag("skill"));
  const theme = csv(flag("theme"));
  const status = csv(flag("status"));
  const wanted = (flag("ids") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const q = positional().join(" ").toLowerCase();
  let list = loadClaims().filter((b) => b.fields.status !== "retired");
  if (wanted.length) list = list.filter((b) => wanted.includes(b.id));
  if (skill.length) list = list.filter((b) => csv(b.fields.skills).some((s) => skill.includes(s)));
  if (theme.length) list = list.filter((b) => csv(b.fields.themes).some((s) => theme.includes(s)));
  if (status.length) list = list.filter((b) => status.includes(b.fields.status));
  if (q) list = list.filter((b) => JSON.stringify(b).toLowerCase().includes(q));
  const brief = has("brief");
  const docs = loadDocs();
  const ctx = new Map(docs.filter((d) => d.kind === "experience").map((d) => [d.meta.id ?? d.slug, d.meta]));
  for (const b of list) printClaim(b, ctx.get(b.context), brief);
  console.log(`\n${list.length} claims`);
}

function printClaim(b: Block, c: any, brief: boolean) {
  const where = c ? `${c.org}, ${c.title ?? ""} (${c.start ?? ""}–${c.end ?? ""})` : b.context;
  if (brief) return console.log(`${b.id} [${b.fields.status}] ${b.title} — ${where}`);
  console.log(`\n### ${b.id} · ${b.title}\n${where}`);
  for (const [k, v] of Object.entries(b.fields)) console.log(`- ${k}: ${v}`);
  if (b.text) console.log(b.text);
  for (const [k, v] of Object.entries(b.lists)) console.log(`${k}:\n${v.map((x) => `  - ${x}`).join("\n")}`);
}

function searchCmd() {
  const q = positional().join(" ");
  if (!q) return console.log('Usage: pnpm jh search "query" [--type posting|company|claim|research|source] [--limit 30]');
  const hits = search(q, { type: flag("type"), limit: Number(flag("limit") ?? 30) });
  for (const h of hits) console.log(`${h.score.toFixed(1).padStart(5)}  ${h.type.padEnd(8)} ${h.title}  (${h.path})\n       ${h.snippet}`);
  console.log(`\n${hits.length} results`);
}

const feedUsage = `Usage:
  pnpm jh feeds pull [--budget 3000] [--all | --company a,b | --tag security]
      With no option, pulls tonight's plan: new boards, boards with saved postings, boards not pulled in 14 days, then the
      boards most likely to hold a new US or remote software role, up to the budget. Each pull updates that board's rate.
      --all pulls every board. Greenhouse runs 3 at a time with backoff on HTTP 429.
  pnpm jh feeds plan [--budget 3000] [--write]        print tonight's plan; --write first rebuilds cache/feed-state.json from cache/feeds/
  pnpm jh feeds scan <terms...> [--any] [--remote] [--us] [--company a,b] [--tag security] [--days 3] [--limit 60] [--fit]
      --fit applies profile/target.md: prints a funnel, the jobs that pass location, pay, and level, and one line per miss.
      Uses Jev (TYPESAFE_API_KEY in .env) when set; answers cache in cache/jev/. --jev-limit 400 caps new calls; --no-jev uses rules only.
  pnpm jh feeds probe <slug...>                       which of Ashby, Greenhouse, Lever answer for each slug
  pnpm jh feeds add "<Company>" <slug|workday-url> [--tag security] [--if-hiring]   probe, save to data/feeds.json, and pull
      --if-hiring saves the board only when it lists a US or remote software role today (for discovery agents)`;

// Match a feed by exact company name or slug first, then by substring.
function pickFeeds(): Feed[] {
  const names = list(flag("company"));
  const tag = flag("tag")?.toLowerCase();
  return loadFeeds().filter((f) => {
    if (tag && !(f.tags ?? []).includes(tag)) return false;
    if (!names.length) return true;
    const c = f.company.toLowerCase();
    return names.some((n) => c === n || f.slug.toLowerCase() === n || c.includes(n));
  });
}

// Boards the user saved postings from: ATS keys from the company files that have a postings folder.
function savedBoards(): Set<string> {
  const out = new Set<string>();
  const dir = join(ROOT, "companies");
  if (!existsSync(dir)) return out;
  for (const n of readdirSync(dir)) {
    const ats = readFileSync(join(dir, n), "utf8").match(/^ats:\s*["']?([a-z]+):([^"'\s]+)/m);
    if (ats && existsSync(join(ROOT, "postings", n.replace(/\.md$/, "")))) out.add(feedKey({ provider: ats[1] as Feed["provider"], slug: ats[2] }));
  }
  return out;
}

// Greenhouse answers HTTP 429 when pulled 8 at a time (3,000 of 5,061 boards on 2026-12-16), so it runs in its own,
// narrower lane with backoff. Every pull records its board in cache/feed-state.json for the next plan.
async function pullAll(feeds: Feed[]) {
  const day = today();
  let total = 0, ok = 0, failed = 0, retries = 0;
  const pulled: [Feed, Job[]][] = [];
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const lane = async (queue: Feed[], width: number) => {
    let i = 0;
    const worker = async () => {
      while (i < queue.length) {
        const f = queue[i++];
        for (let t = 0; ; t++) {
          try {
            const jobs = await pullFeed(f);
            total += jobs.length;
            ok++;
            pulled.push([f, jobs]);
            console.log(`ok     ${f.company} (${f.provider}) ${jobs.length}`);
            break;
          } catch (e) {
            const m = (e as Error).message;
            if (/429/.test(m) && t < 4) {
              retries++;
              await sleep(2000 * 2 ** t);
              continue;
            }
            failed++;
            // A board that answers 404 or the like counts as checked with no roles, so it backs off; a 429 retries tomorrow.
            if (!/429/.test(m)) pulled.push([f, []]);
            console.log(`error  ${f.company} (${f.provider}/${f.slug}): ${m}`);
            break;
          }
        }
      }
    };
    await Promise.all(Array.from({ length: width }, worker));
  };
  await Promise.all([lane(feeds.filter((f) => f.provider === "greenhouse"), 3), lane(feeds.filter((f) => f.provider !== "greenhouse"), 8)]);
  // Re-read just before saving: another agent may have pulled at the same time.
  const state = loadFeedState();
  for (const [f, jobs] of pulled) noteFeed(state, f, jobs, day);
  saveFeedState(state);
  console.log(`${total} postings from ${ok} of ${feeds.length} feeds in cache/feeds/ · ${failed} failed · ${retries} retries after HTTP 429`);
}

function printPlan(plan: ReturnType<typeof pullPlan>) {
  const by = (w: string) => plan.pull.filter((r) => r.why === w).length;
  const expect = plan.pull.filter((r) => r.why !== "new").reduce((s, r) => s + r.p, 0);
  console.log(
    `plan   ${plan.pull.length} requests: ${by("new")} new, ${by("saved")} saved, ${by("overdue")} not pulled in ${MAX_GAP}+ days, ` +
      `${by("likely")} most likely to hold a new role (P >= ${plan.cutoff.toFixed(3)}); ${plan.wait} boards wait` +
      (plan.late ? ` (${plan.late} past ${MAX_GAP} days wait for budget)` : "") + " · " +
      `about ${expect.toFixed(0)} boards with a new role expected · prior ${(plan.prior * 30).toFixed(2)} roles per board per 30 days`,
  );
}

// Rebuild cache/feed-state.json from the cached feed files (one read of cache/feeds/).
function rebuildFeedState() {
  const dir = join(ROOT, "cache/feeds");
  const state: FeedState = {};
  if (!existsSync(dir)) return state;
  for (const n of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const { feed, data, fetched } = JSON.parse(readFileSync(join(dir, n), "utf8"));
    const day = fetched ? new Date(fetched).toLocaleDateString("en-CA") : today(); // local day, as pullAll records
    noteFeed(state, feed, normalize(feed, data, fetched ? Date.parse(fetched) : undefined), day);
  }
  saveFeedState(state);
  return state;
}

const US = /\b(US|USA|U\.S\.?|United States|Americas|North America|Anywhere)(?![A-Za-z])|^remote$/i;
// Places that count as the home area for a hybrid role: triage.local_match in profile/target.md (a regex), else the home city.
const LOCAL = () => {
  const t = targetMeta().triage ?? {};
  const src = t.local_match ?? (t.home_city ? String(t.home_city).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "(?!)");
  return new RegExp(src, "i");
};

// Remote when the location says so, or the feed flags it and names no office.
const isRemote = (j: Job) =>
  !/hybrid|on-?site|in-?office/i.test(j.location) && (/remote|anywhere/i.test(j.location) || (j.remote && /^\s*(US|USA|U\.S\.|United States|North America|Americas)?\s*$/i.test(j.location)));

// A posted dollar range: "$180K – $230K" -> [180000, 230000]. Null when no dollar amounts.
function payRange(comp?: string): [number, number] | null {
  const nums = [...expandK(comp ?? "").matchAll(/(?<![A-Z])\$\s?(\d{2,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?([kK])?/g)]
    .map((m) => Number(m[1].replace(/,/g, "")) * (m[2] ? 1000 : 1))
    .filter((n) => n >= 20000);
  return nums.length ? [Math.min(...nums), Math.max(...nums)] : null;
}

const payBand = (r: [number, number], floor: number) => (r[0] >= floor ? "above_floor" : r[1] >= floor ? "crosses_floor" : "below_floor");

// Answers from the location field and comp only. Used with no Jev key, over --jev-limit, or for foreign pay.
function ruleAnswers(j: Job, floor: number): Answers {
  const r = payRange(j.comp) ?? textPayRange(j.text);
  const foreignPay = !!j.comp && /£|€|CA\$|C\$|HK\$|A\$|INR|₹|KPW/.test(j.comp) && !r;
  const location = LOCAL().test(j.location)
    ? "local"
    : !isRemote(j)
      ? "office_elsewhere"
      : foreignPay || (j.location && !US.test(j.location) && !/^remote$|global|worldwide/i.test(j.location.trim()))
        ? "outside_us"
        : "remote_us";
  const n = { location_stated: 1, engineering_role: 1, senior_level: 1, junior_role: 0, manager_role: 0, contract: 0, user_facing: 0.5, ai_features: 0.5, platform_infra: 0, data_engineering: 0, backend_first: 0, years_5: 0, years_8: 0, pay_stated: r ? 1 : 0, customer_facing: 0, ml_modeling: 0, on_call: 0, go_java_main: 0, travel: 0, native_mobile: 0, react_ts: 0.5, data_devtools: 0.5, viz: 0 };
  return { location, pay: r ? payBand(r, floor) : "not_stated", n };
}

const floorOf = () => Number(loadDocs().find((d) => d.path === "profile/target.md")?.meta.salary_floor ?? 180000);

// Big tech for decide(): a company file tagged big-tech (by slug or name), or a feed tagged big-tech.
function bigTechOf(): (company: string, feed?: string) => boolean {
  const cos = loadDocs(["companies"]).filter((d) => [d.meta.tags].flat().includes("big-tech"));
  const keys = new Set(cos.flatMap((d) => [d.slug, String(d.meta.name ?? "").toLowerCase()]));
  const feeds = new Set(loadFeeds().filter((f) => f.tags?.includes("big-tech")).map((f) => `${f.provider}-${f.slug}`));
  return (company, feed = "") => keys.has(company.toLowerCase()) || feeds.has(feed);
}

// Judge every job: Jev when the key is set (8 at a time, cached), rules otherwise.
async function judgeAll(jobs: Job[], floor: number) {
  const cap = Number(flag("jev-limit") ?? 2000);
  const useJev = !!jevKey() && !has("no-jev");
  const out = new Map<Job, Answers>();
  const byJev = new Set<Job>();
  let calls = 0;
  let tokens = 0;
  let overCap = 0;
  let failed = 0;
  const queue = [...jobs];
  const worker = async () => {
    for (let j = queue.shift(); j; j = queue.shift()) {
      const rule = ruleAnswers(j, floor);
      // Pay in another currency only: not a US role, no need to ask Jev.
      const foreignPay = !!j.comp && /£|€|CA\$|C\$|HK\$|A\$|INR|₹|KPW/.test(j.comp) && !payRange(j.comp);
      if (!useJev || foreignPay) {
        out.set(j, rule);
        continue;
      }
      if (calls >= cap) {
        overCap++;
        out.set(j, rule);
        continue;
      }
      calls++; // count before the await, so parallel workers respect the cap
      try {
        const r = payRange(j.comp) ?? textPayRange(j.text);
        const a = await judge(j, floor, r ? payBand(r, floor) : "not_stated");
        if (a.cached) calls--;
        tokens += a.tokens;
        out.set(j, a);
        byJev.add(j);
      } catch (e) {
        // A failed call is an error, not an answer: fall back to rules and say so.
        failed++;
        console.error(`Jev failed for ${j.company} · ${j.title}: ${(e as Error).message}`);
        out.set(j, rule);
      }
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  const how = useJev
    ? `Jev ${JEV_VERSION} (${calls} new calls, ${tokens} input tokens, rest cached${overCap ? `; ${overCap} over --jev-limit ${cap} used rules` : ""}${failed ? `; ${failed} failed, used rules` : ""})`
    : "location and comp rules only (set TYPESAFE_API_KEY in .env to use Jev)";
  return { answers: out, how, byJev };
}

const payLabel = (p: string) => ({ above_floor: "pay ok", crosses_floor: "pay crosses floor", below_floor: "pay low", not_stated: "pay ?" })[p] ?? "pay ?";

// Apply the target through Jev and the truth table. Print the funnel, good jobs, near-misses, and filtered jobs.
async function fitScan(jobs: Job[], limit: number, line: (j: Job) => string) {
  const floor = floorOf();
  const { answers, how } = await judgeAll(jobs, floor);
  const big = bigTechOf();
  const rows = jobs.map((j) => ({ j, a: answers.get(j)!, d: decide(answers.get(j)!, { title: j.title, bigTech: big(j.company, `${j.provider}-${j.slug}`) }) })).sort((x, y) => y.d.score - x.d.score);
  const of = (b: Decision["bucket"]) => rows.filter((r) => r.d.bucket === b);
  const filtered = of("filtered");
  const count = (re: RegExp) => filtered.filter((r) => re.test(r.d.reason)).length;
  const placeOk = jobs.length - count(/remote|office|outside|location/);
  const payOk = placeOk - count(/pay/);
  console.log(`Decided by: ${how}`);
  console.log(`Funnel: ${jobs.length} matched → ${placeOk} remote US or local → ${payOk} pay ok or unknown (floor $${floor / 1000}K) → ${of("good").length + of("near-miss").length} senior IC engineering → ${of("good").length} good`);
  console.log(`\nGood (${of("good").length}): save with posting add. Ranked by product, AI, React, data, viz.`);
  for (const { j, a, d } of of("good").slice(0, limit)) console.log(`${d.fit.padEnd(6)} ${line(j)} · ${payLabel(a.pay)}${d.flags.length ? ` · flags: ${d.flags.join(", ")}` : ""}\n  ${j.url}`);
  console.log(`\nNear-miss (${of("near-miss").length}): save; they show where the resume is thin.`);
  for (const { j, d } of of("near-miss").slice(0, limit)) console.log(`- ${line(j)} · ${d.reason}\n  ${j.url}`);
  const reasons = Object.entries(Object.groupBy(filtered, (r) => r.d.reason)).sort((x, y) => y[1]!.length - x[1]!.length);
  console.log(`\nFiltered (${filtered.length}): list in the README filter table, do not save. By reason: ${reasons.map(([r, l]) => `${r} ${l!.length}`).join(", ")}`);
  for (const { j, d } of filtered.slice(0, limit)) console.log(`- ${line(j)} · ${d.reason}`);
}

// Re-judge saved postings with Jev and the truth table. Prints where it disagrees with the file.
// --write updates fit, fit_why, dealbreakers, red_flags, and fit_by, only on postings with no ## Fit check table
// whose fit is unchecked or was written by triage (fit_by: jev-*). A hand-set fit has no fit_by and is left alone.
async function triage() {
  if (has("backtest")) return backtest();
  const run = flag("research");
  // --eval: only the hand-checked canaries in data/jev-canaries.json; print pass or fail for each.
  const canaries: { path: string; bucket: string; why: string }[] = has("eval") ? JSON.parse(readFileSync(join(ROOT, "data/jev-canaries.json"), "utf8")) : [];
  // --labelled: only postings the backtest can score (fit check, the user's status, or a canary). Try new questions here first.
  const labels: string[] = has("labelled") ? JSON.parse(readFileSync(join(ROOT, "data/jev-canaries.json"), "utf8")).map((c: { path: string }) => c.path) : [];
  const labelled = (d: { path: string; body: string; meta: Record<string, any> }) => labels.includes(d.path) || /^## Fit check/m.test(d.body) || ["dropped", "shortlist", "applied", "talking", "interviewing", "offer"].includes(d.meta.status);
  const docs = loadDocs().filter((d) => d.kind === "posting" && (!run || (d.meta.research ?? []).includes(run)) && (!canaries.length || canaries.some((c) => c.path === d.path)) && (!has("labelled") || labelled(d)));
  const jobs = docs.map((d): Job => ({
    id: String(d.meta.url ?? d.slug),
    company: String(d.meta.company ?? ""),
    provider: String(d.meta.source ?? "file"),
    slug: d.slug.replace(/\//g, "-"),
    title: String(d.meta.title ?? d.slug).trim(),
    location: String(d.meta.location ?? ""),
    remote: /remote/i.test(String(d.meta.location ?? "")),
    url: String(d.meta.url ?? ""),
    department: "",
    text: (d.body.split(/^## Posting text\s*$/m)[1] ?? d.body).trim(),
    comp: d.meta.comp ? String(d.meta.comp) : undefined,
  }));
  const { answers, how, byJev } = await judgeAll(jobs, floorOf());
  const big = bigTechOf();
  const post = (j: Job) => ({ title: j.title, bigTech: big(j.company) });
  console.log(`Decided by: ${how}`);
  if (canaries.length) {
    let pass = 0;
    for (const c of canaries) {
      const i = docs.findIndex((d) => d.path === c.path);
      if (i < 0) {
        console.log(`miss  ${c.path} (file not found)`);
        continue;
      }
      const a = answers.get(jobs[i])!;
      const d = decide(a, post(jobs[i]));
      const ok = d.bucket === c.bucket;
      pass += +ok;
      console.log(`${ok ? "pass" : "FAIL"}  ${c.bucket.padEnd(9)} ${ok ? "" : `got ${d.bucket} `}${jobs[i].company} · ${jobs[i].title} — ${ok ? c.why : why(a, d)}`);
    }
    return console.log(`\n${pass}/${canaries.length} canaries pass`);
  }
  const order = { strong: 0, maybe: 1, poor: 2 } as Record<string, number>;
  let changed = 0;
  let written = 0;
  docs.forEach((doc, i) => {
    const a = answers.get(jobs[i])!;
    const d = decide(a, post(jobs[i]));
    const was = String(doc.meta.fit ?? "unchecked");
    const checked = /^## Fit check/m.test(doc.body);
    if (was !== d.fit) {
      changed++;
      const dir = (order[d.fit] ?? 3) < (order[was] ?? 3) ? "up  " : "down";
      console.log(`${dir} ${was.padEnd(9)} → ${d.fit.padEnd(6)} ${jobs[i].company} · ${jobs[i].title} · ${why(a, d)}${checked ? " (has fit check; not written)" : ""}`);
    }
    // Every posting gets the raw answers (the app shows them). Fit fields change only when the fit
    // changes, so an unchanged fit keeps the agent's fuller fit_why.
    if (has("write") && byJev.has(jobs[i])) {
      const p = Object.entries(a.n).map(([k, v]) => `${k}: ${Math.round(v * 100) / 100}`).join(", ");
      // range: the base range code read, so the backtest can re-band pay when the floor changes.
      const r = payRange(jobs[i].comp) ?? textPayRange(jobs[i].text);
      setMeta(doc.path, { jev: `\n  v: ${JEV_VERSION}\n  location: ${a.location}\n  pay: ${a.pay}${r ? `\n  range: [${r[0]}, ${r[1]}]` : ""}\n  p: { ${p} }` });
    }
    // A fit set by hand (no fit_by) is a judgment; only an unchecked posting or a fit triage wrote itself changes.
    const mine = was === "unchecked" || String(doc.meta.fit_by ?? "").startsWith("jev-");
    if (has("write") && was !== d.fit && !checked && mine && doc.meta.status !== "dropped") {
      const db = d.dealbreakers;
      setMeta(doc.path, {
        fit: d.fit,
        fit_why: JSON.stringify(why(a, d)),
        fit_by: `jev-${JEV_VERSION}`,
        dealbreakers: `{ remote: ${db.remote}, salary: ${db.salary}, fulltime: ${db.fulltime} }`,
        red_flags: `[${d.flags.join(", ")}]`,
      });
      written++;
    }
  });
  console.log(`\n${docs.length} postings, ${changed} with a different fit${has("write") ? `, ${written} written (only changed fits; postings with a fit check table, a hand-set fit, or status dropped are left alone)` : ". Add --write to update the files."}`);
}

// Re-run decide() on the Jev answers saved in each posting's `jev:` block. No Jev calls, so it is free:
// run it after every change to decide(). Compares against three label sets: the fit from a full
// ## Fit check, the user's own status (dropped vs shortlist and later), and the canaries.
function backtest() {
  const floor = floorOf();
  const docs = loadDocs().filter((d) => d.kind === "posting" && d.meta.jev?.p);
  const stale = docs.filter((d) => d.meta.jev.v !== JEV_VERSION).length;
  const big = bigTechOf();
  const rows = docs.filter((d) => d.meta.jev.v === JEV_VERSION).map((d) => {
    const r = d.meta.jev.range as [number, number] | undefined;
    const a: Answers = { location: d.meta.jev.location, pay: r ? payBand(r, floor) : d.meta.jev.pay, n: d.meta.jev.p };
    const title = String(d.meta.title ?? d.slug).trim();
    return { d, a, dec: decide(a, { title, bigTech: big(String(d.meta.company ?? "")) }) };
  });
  console.log(`${rows.length} postings with saved ${JEV_VERSION} answers${stale ? ` (${stale} with older answers skipped; run jh triage --write to refresh)` : ""}`);
  const canaries: { path: string; bucket: string }[] = JSON.parse(readFileSync(join(ROOT, "data/jev-canaries.json"), "utf8"));
  const USER_GOOD = ["shortlist", "applied", "talking", "interviewing", "offer"];
  const sets = [
    {
      name: "Full fit check (file fit → Jev fit)",
      cols: ["strong", "maybe", "poor"],
      label: (r: (typeof rows)[number]) => (/^## Fit check/m.test(r.d.body) && r.d.meta.fit ? String(r.d.meta.fit) : null),
      got: (r: (typeof rows)[number]) => r.dec.fit,
    },
    {
      name: "Your status (status → Jev bucket)",
      cols: ["good", "near-miss", "filtered"],
      label: (r: (typeof rows)[number]) => (r.d.meta.status === "dropped" ? "dropped" : USER_GOOD.includes(r.d.meta.status) ? "kept" : null),
      got: (r: (typeof rows)[number]) => r.dec.bucket,
      agree: (lab: string, got: string) => (lab === "dropped" ? got !== "good" : got === "good"),
    },
    {
      name: "Canaries (expected bucket → Jev bucket)",
      cols: ["good", "near-miss", "filtered"],
      label: (r: (typeof rows)[number]) => canaries.find((c) => c.path === r.d.path)?.bucket ?? null,
      got: (r: (typeof rows)[number]) => r.dec.bucket,
    },
  ];
  for (const s of sets) {
    const hits = rows.map((r) => ({ r, lab: s.label(r) })).filter((x) => x.lab) as { r: (typeof rows)[number]; lab: string }[];
    const agree = s.agree ?? ((lab: string, got: string) => lab === got);
    const misses = hits.filter((x) => !agree(x.lab, s.got(x.r)));
    console.log(`\n${s.name}: ${hits.length - misses.length}/${hits.length} agree`);
    console.log(`  ${"".padEnd(10)} ${s.cols.map((c) => c.padStart(9)).join(" ")}`);
    for (const lab of [...new Set(hits.map((x) => x.lab))].sort()) {
      const row = hits.filter((x) => x.lab === lab);
      console.log(`  ${lab.padEnd(10)} ${s.cols.map((c) => String(row.filter((x) => s.got(x.r) === c).length).padStart(9)).join(" ")}`);
    }
    for (const { r, lab } of misses) {
      // The user's own reason (from Shortlist or Drop in the app) wins over the agent's fit_why.
      const mine = s.name.startsWith("Your") && r.d.meta.status_why;
      const note = String((mine ? r.d.meta.status_why : r.d.meta.fit_why) ?? "").replace(/\s+/g, " ").slice(0, 110);
      console.log(`  - ${lab} → ${r.dec.bucket}/${r.dec.fit}${r.dec.reason ? ` (${r.dec.reason})` : ""} ${r.d.path}${note ? `\n      ${mine ? "you" : "file"}: ${note}` : ""}`);
    }
  }
}

// Replace or add top-level front matter lines. Values are written as given (already YAML).
function setMeta(path: string, values: Record<string, string>) {
  const abs = join(ROOT, path);
  const src = readFileSync(abs, "utf8");
  const m = src.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return;
  let fm = m[1];
  for (const [k, v] of Object.entries(values)) {
    const re = new RegExp(`^${k}:.*(\\n[ \\t]+.*)*`, "m");
    fm = re.test(fm) ? fm.replace(re, () => `${k}: ${v}`) : `${fm}\n${k}: ${v}`;
  }
  writeFileSync(abs, `---\n${fm}\n---\n${src.slice(m[0].length)}`);
}

async function feeds() {
  const sub = args[0];
  if (sub === "pull") {
    if (has("all") || flag("company") || flag("tag")) {
      const feeds = pickFeeds();
      if (!feeds.length) return console.log("No feeds match. Check --company or --tag.");
      return pullAll(feeds);
    }
    const plan = pullPlan(loadFeeds(), loadFeedState(), savedBoards(), today(), Number(flag("budget") ?? BUDGET));
    printPlan(plan);
    return pullAll(plan.pull.map((r) => r.feed));
  }
  if (sub === "plan") {
    const state = has("write") ? rebuildFeedState() : loadFeedState();
    return printPlan(pullPlan(loadFeeds(), state, savedBoards(), today(), Number(flag("budget") ?? BUDGET)));
  }
  if (sub === "scan") {
    const terms = positional().slice(1);
    const any = has("any");
    const limit = Number(flag("limit") ?? 60);
    const res = terms.map((t) => new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, ".?"), "i"));
    const names = list(flag("company"));
    const tagged = flag("tag") ? new Set(pickFeeds().map((f) => `${f.provider}-${f.slug}`)) : null;
    const pool = cachedJobs();
    const jobs = pool
      .filter((j) => !tagged || tagged.has(`${j.provider}-${j.slug}`))
      .filter((j) => !names.length || names.some((n) => j.company.toLowerCase().includes(n)))
      .filter((j) => !has("remote") || isRemote(j))
      .filter((j) => !has("us") || US.test(j.location))
      .filter((j) => !flag("days") || (!!j.posted && Date.parse(today()) - Date.parse(j.posted) <= Number(flag("days")) * 864e5))
      .map((j) => ({ j, hits: res.filter((r) => r.test(j.title) || r.test(j.text)).length, inTitle: res.filter((r) => r.test(j.title)).length }))
      .filter((x) => (any ? x.hits > 0 : x.hits === res.length))
      .sort((a, b) => b.inTitle - a.inTitle || b.hits - a.hits);
    const line = (j: Job) => `${j.company} · ${j.title} · ${j.location || "?"}${j.comp ? ` · ${j.comp}` : ""}${j.posted ? ` · posted ${j.posted}` : ""}`;
    if (has("fit")) return await fitScan(jobs.map((x) => x.j), limit, line);
    for (const { j } of jobs.slice(0, limit)) console.log(`${line(j)}\n  ${j.url}`);
    return console.log(`\n${jobs.length} matches in ${pool.length} cached postings${jobs.length > limit ? ` (showing ${limit}; use --limit)` : ""}`);
  }
  if (sub === "probe") {
    for (const slug of positional().slice(1)) {
      const found = await probe(slug);
      console.log(`${slug}: ${found.length ? found.map((f) => `${f.provider} (${f.count})`).join(", ") : "no board found"}`);
    }
    return;
  }
  if (sub === "add") {
    const [, company, target] = positional();
    if (!company || !target) return console.log(feedUsage);
    const tags = list(flag("tag"));
    let added: Feed[] = [];
    const wd = workdayFeed(target);
    if (wd) added = [{ ...wd, company }];
    else added = (await probe(target)).map((f) => ({ company, provider: f.provider, slug: target }));
    if (!added.length) return console.log(`No Ashby, Greenhouse, or Lever board answers for "${target}". For Workday, pass the career-site URL.`);
    // --if-hiring: save a board only when it lists a US or remote software role today. Discovery agents probe
    // thousands of companies; on 2026-12-16 only 256 of 2,881 boards they saved listed any such role.
    if (has("if-hiring")) {
      const hiring: Feed[] = [];
      for (const f of added) {
        const jobs = await pullFeed(f).catch(() => [] as Job[]);
        if (hasSoftwareRole(jobs)) hiring.push(f);
        else console.log(`skip   ${f.provider}:${f.slug}: no US or remote software role listed`);
      }
      if (!hiring.length) return;
      added = hiring;
    }
    // Re-read just before saving: several agents may add feeds at once.
    const all = loadFeeds();
    for (const f of added) {
      if (tags.length) f.tags = tags;
      const old = all.find((x) => x.provider === f.provider && x.slug === f.slug);
      if (old) old.tags = [...new Set([...(old.tags ?? []), ...tags])];
      else all.push(f);
    }
    saveFeeds(all);
    console.log(`saved  ${added.map((f) => `${f.provider}:${f.slug}`).join(", ")} to data/feeds.json`);
    return pullAll(added);
  }
  console.log(feedUsage);
}

async function postingAdd() {
  const url = positional()[1];
  if (!url) return console.log("Usage: pnpm jh posting add <url> [--research <run-slug>]");
  const job = await fetchPosting(url);
  const known = loadFeeds().find((f) => f.provider === job.provider && f.slug.toLowerCase() === job.slug.toLowerCase());
  if (known) job.company = known.company;
  const company = slugify(job.company);
  const path = join(ROOT, "postings", company, `${slugify(job.title)}.md`);
  if (existsSync(path)) return console.log(`exists ${path}`);
  const run = flag("research");
  if (run && !existsSync(join(ROOT, "research", run, "README.md"))) throw new Error(`No research run research/${run}/README.md`);
  const meta: Record<string, unknown> = {
    title: job.title,
    company,
    url: job.url || url,
    source: job.provider,
    found: today(),
    status: "new",
    fit: "unchecked",
    fit_why: "",
    dealbreakers: { remote: "unknown", salary: "unknown", fulltime: "unknown" },
    red_flags: [],
    comp: job.comp ?? "",
    location: job.location,
    tags: [],
    ...(run ? { research: [run] } : {}),
  };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `---\n${yml(meta)}---\n\n## Posting text\n\n${job.text}\n`);
  console.log(`wrote  ${path}`);
  const cpath = join(ROOT, "companies", `${company}.md`);
  if (!existsSync(cpath)) {
    const ats = job.provider === "workday" ? `workday:${job.slug}` : `${job.provider}:${job.slug}`;
    writeFileSync(
      cpath,
      `---\n${yml({ name: job.company, website: "", fit: "unknown", status: "watch", why: "", concerns: [], remote: "unknown", ats, tags: [], ...(run ? { research: [run] } : {}), updated: today() })}---\n`,
    );
    console.log(`wrote  ${cpath} (fill in website, why, fit, and remote)`);
  } else if (run) {
    // Link the existing company to this run.
    const src = readFileSync(cpath, "utf8");
    const m = src.match(/^research:\s*\[(.*)\]\s*$/m);
    if (m && !m[1].includes(run)) writeFileSync(cpath, src.replace(m[0], `research: [${[m[1].trim(), run].filter(Boolean).join(", ")}]`));
    else if (!m && !/^research:/m.test(src)) writeFileSync(cpath, src.replace(/^---\n/, `---\nresearch: [${run}]\n`));
    else if (!m && !src.includes(run)) console.log(`note   add ${run} to research: in ${cpath} by hand`);
  }
}

// Fetch each company's favicon into cache/logos. The app also fetches on first view.
async function logos() {
  const { logoFor } = await import("../src/lib/logos.ts");
  const force = args.includes("--force");
  const cos = loadDocs().filter((d) => d.kind === "company" && d.meta.website);
  let ok = 0;
  const miss: string[] = [];
  for (let i = 0; i < cos.length; i += 8) {
    await Promise.all(
      cos.slice(i, i + 8).map(async (d) => ((await logoFor(d.slug, d.meta.website, force)) ? ok++ : miss.push(d.slug))),
    );
  }
  console.log(`ok     ${ok} logos in cache/logos`);
  if (miss.length) console.log(`miss   ${miss.length}: ${miss.join(", ")}`);
}

function poor() {
  for (const d of loadDocs().filter((d) => (d.kind === "company" || d.kind === "posting") && d.meta.fit === "poor"))
    console.log(`${d.kind.padEnd(8)} ${d.meta.name ?? `${d.meta.company} · ${d.meta.title}`}\n         ${d.meta.fit_why ?? d.meta.why ?? ""}${d.meta.concerns ? ` (${[d.meta.concerns].flat().join(", ")})` : ""}`);
}

// Draft a fit table for one posting: Jev picks the qualification lines from the posting text, then
// ranks claims for each. Prints Markdown for the fit-check skill to confirm and edit.
async function evidence() {
  const docs = loadDocs();
  const claims = loadClaims(docs).filter((c) => c.fields.status !== "retired");
  const max = Number(flag("max") ?? 10);
  // --all or --research <run>: every matching posting with no full fit check. --force redoes existing drafts.
  if (has("all") || flag("research")) {
    const run = flag("research");
    const todo = docs.filter(
      (d) => d.kind === "posting" && (!run || (d.meta.research ?? []).includes(run)) && !/^## Fit check/m.test(d.body) && (has("force") || !/^## Jev draft/m.test(d.body)),
    );
    console.log(`${todo.length} postings to draft${has("write") ? "" : " (dry run: add --write to save each draft to its posting)"}`);
    let done = 0;
    let empty = 0;
    let failed = 0;
    let next = 0;
    await Promise.all(
      Array.from({ length: 4 }, async () => {
        for (let i = next++; i < todo.length; i = next++) {
          try {
            const draft = (await draftFitTable(todo[i], claims, { max }))!;
            if (!draft.rows.length) empty++;
            else if (has("write")) writeDraft(todo[i].path, draft);
            done++;
            if (done % 25 === 0) console.log(`  ${done}/${todo.length}`);
          } catch (e) {
            failed++;
            console.error(`failed ${todo[i].path}: ${(e as Error).message}`);
          }
        }
      }),
    );
    return console.log(`${done} drafted (${empty} had no bullet lines or no requirements), ${failed} failed.`);
  }
  const path = positional()[0];
  if (!path) return console.log("Usage: pnpm jh evidence <postings/company/slug.md> [--write] | --all [--write] [--force] | --research <run> [--write]");
  const doc = docs.find((d) => d.path === path);
  if (!doc) throw new Error(`${path} not found`);
  const draft = (await draftFitTable(doc, claims, { max }))!;
  if (!draft.lines) throw new Error("No bullet lines in the posting text.");
  if (has("write")) {
    writeDraft(path, draft);
    return console.log(`Wrote a Jev draft with ${draft.rows.length} requirements to ${path}.`);
  }
  console.log(`## Fit check ${new Date().toISOString().slice(0, 10)} (Jev draft: confirm each row)\n`);
  console.log("| Requirement | Status | Claims | Note |\n| --- | --- | --- | --- |");
  for (const r of draft.rows) console.log(`| ${r.requirement.replace(/\|/g, "/")} | ${r.status} | ${r.claims.join(", ")} | Jev ${r.score.toFixed(1)} of 3 |`);
  console.log(`\n${draft.rows.length} of ${draft.lines} posting lines read as requirements.`);
}

// Check resume lines against the claims they cite. Flags lines the claims do not support, and names
// a better claim when one exists. With no path, checks every resume and every claim's Resume lines.
async function verify() {
  const citedOnly = has("cited-only");
  const requested = args.filter((a) => a !== "--cited-only");
  if (requested.some((a) => a.startsWith("--")) || (citedOnly && requested.length !== 1))
    throw new Error("usage: jh verify [resume.md ...] or jh verify --cited-only <resume.md>");
  const docs = loadDocs();
  const claims = loadClaims(docs).filter((c) => c.fields.status !== "retired");
  const byId = new Map(claims.map((c) => [c.id, c]));
  const items: { where: string; line: string; ids: string[] }[] = [];
  const paths = requested.length ? requested : docs.filter((d) => d.kind === "resume").map((d) => d.path);
  for (const p of paths) {
    const doc = docs.find((d) => d.path === p);
    if (!doc) throw new Error(`${p} not found`);
    if (citedOnly && doc.kind !== "resume") throw new Error("cited-only verification requires a resume");
    for (const raw of doc.body.split("\n")) {
      const m = raw.match(/^(?:- )?(.+?)\s*\[([A-Z]+-\d+(?:,\s*[A-Z]+-\d+)*)\]\s*$/);
      if (m) items.push({ where: p, line: m[1], ids: m[2].split(/,\s*/) });
    }
  }
  if (!requested.length) for (const c of claims) for (const line of c.lists["resume lines"] ?? []) items.push({ where: c.id, line, ids: [c.id] });
  let flagged = 0;
  for (const it of items) {
    const cited = it.ids.map((id) => byId.get(id)).filter(Boolean) as Block[];
    if (cited.length < it.ids.length) {
      flagged++;
      console.log(`MISSING  ${it.where}: cites ${it.ids.filter((id) => !byId.has(id)).join(", ")}, not found. "${it.line.slice(0, 100)}"`);
      continue;
    }
    const { matches } = await matchClaims("line", it.line, [combine(cited)]);
    const score = matches[0].score;
    if (score >= SUPPORTED) continue;
    flagged++;
    if (citedOnly) {
      console.log(`WEAK ${score.toFixed(1)} ${it.where}: "${it.line.slice(0, 120)}" [${it.ids.join(", ")}] · review these citations locally`);
      continue;
    }
    const better = (await matchClaims("line", it.line, claims)).matches.filter((m) => !it.ids.includes(m.id) && m.score >= SUPPORTED).slice(0, 2);
    console.log(`WEAK ${score.toFixed(1)} ${it.where}: "${it.line.slice(0, 120)}" [${it.ids.join(", ")}]${better.length ? ` · better: ${better.map((m) => `${m.id} ${m.score.toFixed(1)}`).join(", ")}` : " · no claim supports all of it; trim the line or add evidence"}`);
  }
  console.log(`\n${items.length} lines checked, ${flagged} flagged (support under ${SUPPORTED} of 3).`);
}

// Every hiring clue for one posting, for the hiring-team skill: job-board fields, sentences that name a manager,
// a team, or a recruiter, what the company file already knows, and ready search URLs and queries.
function team() {
  const [sub, path] = args;
  if (sub !== "clues" || !path) throw new Error("usage: jh team clues <postings/company/slug.md>");
  const docs = loadDocs();
  const post = docs.find((d) => d.path === path.replace(/^\.\//, ""));
  if (!post || post.kind !== "posting") throw new Error(`no posting at ${path}`);
  const co = docs.find((d) => d.kind === "company" && d.slug === post.meta.company);
  const name: string = co?.meta.name ?? post.meta.company;
  const title: string = post.meta.title ?? post.slug;
  const url: string = post.meta.url ?? "";
  const job = cachedJobs().find((j) => j.url === url || (j.id && url.includes(j.id)));
  const text = post.body.split(/^## Posting text\s*$/m)[1] ?? job?.text ?? "";
  const hits = (re: RegExp) => [...new Set(text.split(/(?<=[.!?])\s+|\n+/).filter((s) => re.test(s)).map((s) => s.trim().slice(0, 220)))];
  const area = title.split(/\s+[-–—,|]\s+|,\s*/).slice(1).join(" ").trim() || title;
  const q = (s: string) => encodeURIComponent(s);
  const show = (head: string, lines: string[]) => console.log(`\n${head}\n${lines.length ? lines.map((l) => `  ${l}`).join("\n") : "  (none)"}`);

  console.log(`${title} · ${name}\n${url}`);
  show("Job board", job ? [`${job.provider} feed ${job.company}: department "${job.department || "-"}"${job.team ? `, team "${job.team}"` : ""}`] : ["no cached feed record; run jh feeds pull"]);
  show("Manager and team sentences", hits(/report(s|ing)? (in)?to|hiring manager|you.ll (work|partner) (with|alongside)|join (our|the) .{0,60}team|\bteam (is|owns|builds)|led by|lead(s|ing)? the/i));
  show("Recruiter tags", [...new Set(text.match(/#LI-[A-Z]{2}\d+/g) ?? [])]);
  const teams = parseTeams(co?.body ?? "");
  const mine = teamsFor(teams, post.slug);
  show("Team blocks for this posting", mine.map((t) => `${t.name} (checked ${t.checked || "?"}): ${t.people.map((p) => `${p.name} [${p.role}, ${p.confidence}]`).join("; ") || "no people"}`));
  show("Other team blocks", (teams ?? []).filter((t) => !mine.includes(t)).map((t) => `${t.name}: ${t.postings.join(", ")}`));
  show("People to ask", (parseRoutes(co?.body ?? "") ?? []).map((r) => `${r.name} [${r.route}]`));
  const li = co?.meta.linkedin;
  const people = (kw: string) => li ? `https://www.linkedin.com/search/results/people/?keywords=${q(kw)}&currentCompany=${q(`["${li}"]`)}` : `https://www.linkedin.com/search/results/people/?keywords=${q(`${name} ${kw}`)}`;
  show("LinkedIn (Claude in Chrome, signed in)", [
    li ? `company id ${li}` : `no linkedin: id in the company file; find the company page, run one people search, and save the currentCompany id as linkedin:`,
    people("engineering manager"),
    people(`${area}`),
    people(`director engineering`),
    `https://www.linkedin.com/jobs/search/?keywords=${q(`${name} ${title}`)}  (job page: In your network; Meet the hiring team)`,
  ]);
  const site = co?.meta.website ? new URL(co.meta.website).hostname.replace(/^www\./, "") : "";
  show("Web queries", [
    `site:linkedin.com/in "${name}" ("engineering manager" OR director OR "head of") "${area}"`,
    `"${name}" "${area}" engineering manager`,
    site ? `site:${site} blog ${area}` : `"${name}" engineering blog ${area}`,
    `"${name}" ${area} talk OR podcast OR conference`,
    `https://github.com/search?q=${q(`${name} ${area}`)}&type=users`,
    `"${name}" recruiter OR "talent acquisition" engineering`,
  ]);
}

// Resumes with their lineage, where they were sent, and their reviews. `near` ranks them as a base for a new posting.
function resumes() {
  const docs = loadDocs();
  const byPath = new Map(docs.map((d) => [d.path, d]));
  if (positional()[1] === "near" || positional()[0] === "near") {
    const p = positional().find((x) => x.endsWith(".md"));
    const posting = p && byPath.get(p);
    if (!posting || posting.kind !== "posting") throw new Error("usage: jh resumes near <postings/.../x.md>");
    const own = docs.filter((d) => d.kind === "resume" && d.meta.target === p);
    if (own.length) console.log(`Already for this posting: ${own.map((d) => d.path).join(", ")}\n`);
    const want = new Set(parseFitTable(posting.body).concat(parseFitTable(posting.body, "Jev draft")).flatMap((r) => r.claims));
    console.log(`${posting.meta.title} · ${want.size} claims in its fit check${want.size ? "" : " (run fit-check first for a better rank)"}\n`);
    for (const n of nearResumes(docs, posting)) {
      const t = byPath.get(n.target);
      const revs = docs.filter((d) => d.kind === "review" && [d.meta.resumes ?? []].flat().includes(n.path));
      const open = revs.reduce((k, r) => k + (r.body.match(/^- \[ \] /gm) ?? []).length, 0);
      console.log(`${n.score.toFixed(2)}  ${n.path}`);
      console.log(`      for ${t?.meta.title ?? n.target} · ${n.shared} shared claims${n.tags.length ? ` · tags ${n.tags.join(", ")}` : ""} · ${revs.length} reviews, ${open} open items`);
    }
    return;
  }
  const only = flag("posting");
  const sent = new Map(docs.filter((d) => d.kind === "posting" && d.meta.resume).map((d) => [String(d.meta.resume), d]));
  for (const d of docs.filter((d) => d.kind === "resume" && (!only || d.meta.target === only)).sort((a, b) => b.path.localeCompare(a.path))) {
    const revs = docs.filter((r) => r.kind === "review" && [r.meta.resumes ?? []].flat().includes(d.path));
    const scores = revs.map((r) => r.meta.score).filter((x) => typeof x === "number");
    const bits = [d.meta.status ?? "draft", d.meta.angle, d.meta.base && `base ${d.meta.base}`, sent.has(d.path) && `sent ${sent.get(d.path)!.meta.applied ?? ""}`, revs.length && `${revs.length} reviews${scores.length ? ` (scores ${scores.join(", ")})` : ""}`];
    console.log(`${d.path}\n      ${bits.filter(Boolean).join(" · ")}`);
  }
}

// Weighted fit scores from each posting's fit table (src/lib/fit-score.ts). One path prints its rows.
function fit() {
  const docs = loadDocs().filter((d) => d.kind === "posting");
  const one = positional().find((x) => x.endsWith(".md"));
  const tableOf = (d: (typeof docs)[number]) => {
    const full = parseFitTable(d.body);
    return { rows: full.length ? full : parseFitTable(d.body, "Jev draft"), draft: !full.length };
  };
  if (one) {
    const d = docs.find((x) => x.path === one);
    if (!d) throw new Error(`no posting at ${one}`);
    const t = tableOf(d);
    const s = fitScore(t.rows, d.meta, t.draft);
    console.log(`${s.value ?? "—"}${t.draft ? " (Jev draft)" : ""}${s.blocked ? " · a deal-breaker fails" : ""} · ${d.meta.title}`);
    for (const r of scoreRows(t.rows).sort((a, b) => b.weight - b.earned - (a.weight - a.earned)))
      console.log(`  ${`${r.earned}/${r.weight}`.padEnd(7)} ${KIND_LABEL[r.kind].padEnd(9)} ${r.status.padEnd(14)} ${r.requirement}`);
    return;
  }
  const want = list(flag("status"));
  const sort = flag("sort") || "score";
  const rows = docs
    .filter((d) => !want.length || want.includes(String(d.meta.status ?? "new")))
    .map((d) => {
      const t = tableOf(d);
      const req = scoreRows(t.rows).filter((r) => r.kind === "req");
      return { d, s: fitScore(t.rows, d.meta, t.draft), req: `${req.filter((r) => r.status === "meets").length}/${req.length}` };
    })
    .filter((x) => x.s.value !== null && (has("drafts") || !x.s.draft));
  const order = { strong: 0, maybe: 1, poor: 2 } as Record<string, number>;
  rows.sort((a, b) => (sort === "fit" ? (order[a.d.meta.fit] ?? 3) - (order[b.d.meta.fit] ?? 3) : 0) || scoreKey(b.s) - scoreKey(a.s));
  for (const { d, s, req } of rows)
    console.log(`${String(s.value).padStart(3)}${s.draft ? "~" : " "}${s.blocked ? "x" : " "} ${String(d.meta.fit ?? "").padEnd(9)} ${String(d.meta.status ?? "new").padEnd(12)} req ${req.padEnd(5)} ${d.path}`);
  console.log(`\n${rows.length} postings · ~ Jev draft · x deal-breaker fails · req: required rows that meet`);
}

// Application pipeline: the writes Codex makes while it applies, reconciles email, and logs outreach.
// Each one writes the posting file the same way the app does (src/lib/server.ts).
const postingArg = () => {
  const p = positional()[0];
  if (!p || !existsSync(join(ROOT, p))) throw new Error(`Give a posting path, such as postings/acme/staff-engineer.md (got "${p ?? ""}")`);
  return p;
};
const say = (p: string, what: string) => console.log(`ok  ${what} · ${p}`);

function apply() {
  const p = postingArg();
  markApplied(p, { resume: flag("resume"), via: flag("via"), pdf: flag("pdf"), note: flag("note"), date: flag("date") });
  say(p, `applied${flag("resume") ? ` with ${flag("resume")}` : " (no resume recorded)"}`);
}

// One answer from flags, or many from a JSON file: [{ "question": "...", "answer": "...", "source": "ANS-04" }].
function answer() {
  const p = postingArg();
  const file = flag("file");
  const rows: { question: string; answer: string; source?: string }[] = file ? JSON.parse(readFileSync(file, "utf8")) : [{ question: flag("q") ?? "", answer: flag("a") ?? "", source: flag("source") }];
  for (const r of rows) addAnswer(p, { ...r, date: flag("date"), draft: has("draft") });
  say(p, `${rows.length} ${has("draft") ? "draft" : "answer"}${rows.length === 1 ? "" : "s"} saved`);
}

function status() {
  const p = postingArg();
  const st = positional()[1];
  if (!st) throw new Error(`Give a stage: ${POSTING_STATUS.join(", ")}`);
  setStatus(p, st, flag("why"), flag("date"));
  say(p, `status ${st}`);
}

function log() {
  const p = postingArg();
  addLog(p, positional().slice(1).join(" "), flag("date"));
  say(p, "logged");
}

// One interview round: create it, or update the round with the same --date and --round.
function interview() {
  const p = postingArg();
  const iv = setInterview(p, { date: flag("date") ?? "", round: flag("round") ?? "", when: flag("when"), format: flag("format"), with: flags("with"), prep: flag("prep"), practice: flags("practice"), outcome: flag("outcome"), log: has("log") });
  say(p, `interview ${iv.date} · ${iv.round}`);
}

function reach() {
  const p = postingArg();
  addOutreach(p, { name: flag("name") ?? "", event: positional()[1] ?? "", role: flag("role"), url: flag("url"), channel: flag("channel"), text: flag("text"), next: flag("next"), date: flag("date") });
  say(p, `${positional()[1]} · ${flag("name")}`);
}

// Open a new Codex thread per posting in the ChatGPT desktop app, with the apply-and-log prompt in the
// prompt box and the posting in Codex's browser. The user presses Enter to start it, then submits there.
function codex() {
  const paths = positional();
  if (!paths.length) throw new Error("Give one or more posting paths");
  for (const p of paths) {
    if (!existsSync(join(ROOT, p))) throw new Error(`No such posting: ${p}`);
    const url = loadDocs(["postings"]).find((d) => d.path === p)?.meta.url;
    const link = codexLink(resolve(ROOT), prompts.apply(resolve(ROOT), p).text, url ? String(url) : undefined);
    if (has("print")) console.log(link);
    else {
      execSync(`open ${JSON.stringify(link)}`);
      say(p, "prompt ready in Codex; press Enter there");
    }
  }
}

// The newest applied: date per company, so a list can defer a company the user just applied to.
const lastApplied = (docs: { meta: Record<string, any> }[]) => {
  const m = new Map<string, string>();
  for (const d of docs) {
    const a = String(d.meta.applied ?? "");
    if (/^\d{4}-\d{2}-\d{2}$/.test(a) && a > (m.get(String(d.meta.company)) ?? "")) m.set(String(d.meta.company), a);
  }
  return m;
};
const daysSince = (date: string) => Math.round((Date.parse(today()) - Date.parse(date)) / 864e5);

// `jh form <posting...>` or `jh form --pool [--min 80]`: read each application form from Greenhouse or
// Ashby. `--write` saves it as `## Application form`, marks the questions to draft with ★, and closes a
// posting the board no longer lists. The pool is new and shortlisted postings, not poor, scoring --min+.
async function form() {
  const all = loadDocs(["postings"]);
  const ats = new Map(loadDocs(["companies"]).map((c) => [c.slug, String(c.meta.ats ?? "")]));
  const last = lastApplied(all);
  const min = Number(flag("min") ?? 80);
  const score = (d: (typeof all)[number]) => {
    const full = parseFitTable(d.body);
    return fitScore(full.length ? full : parseFitTable(d.body, "Jev draft"), d.meta, !full.length).value ?? 0;
  };
  const docs = has("pool")
    ? all.filter((d) => ["new", "shortlist"].includes(String(d.meta.status ?? "new")) && d.meta.fit !== "poor" && score(d) >= min)
    : positional().map((p) => all.find((d) => d.path === p) ?? (() => { throw new Error(`No such posting: ${p}`); })());
  const out: { d: (typeof all)[number]; f: Awaited<ReturnType<typeof fetchForm>> | "error" }[] = [];
  for (let i = 0; i < docs.length; i += 4)
    out.push(...(await Promise.all(docs.slice(i, i + 4).map(async (d) => ({ d, f: await fetchForm(String(d.meta.url ?? ""), ats.get(String(d.meta.company))).catch(() => "error" as const) })))));
  let closed = 0;
  for (const { d, f } of out.sort((a, b) => score(b.d) - score(a.d))) {
    const co = String(d.meta.company);
    const prev = last.get(co);
    const tag = prev ? `  [applied at ${co} ${daysSince(prev)}d ago]` : "";
    if (f === "error" || f === null) {
      console.log(`  ${String(score(d)).padStart(3)}  ${f === "error" ? "error " : "no form"}  ${d.path}${tag}`);
      continue;
    }
    if ("closed" in f) {
      closed++;
      console.log(`  ${String(score(d)).padStart(3)}  CLOSED   ${d.path}`);
      if (has("write")) setStatus(d.path, "closed", `Gone from its job board, ${today()}`);
      continue;
    }
    const draft = f.fields.filter(needsDraft);
    console.log(`  ${String(score(d)).padStart(3)}  ${f.board.padEnd(10)} ${String(draft.length).padStart(2)} to draft  ${d.path}${tag}`);
    if (has("write")) {
      const line = (x: FormField) => `- ${needsDraft(x) ? "★ " : ""}${x.label} · ${x.kind}${x.required ? " · required" : ""}${x.options ? ` · ${x.options.join(" | ")}` : ""}`;
      setSection(d.path, "Application form", [`Read from ${f.board === "ashby" ? "Ashby" : "Greenhouse"} on ${today()}. ★ marks a question to draft with \`jh answer --draft\`.`, "", ...f.fields.map(line)]);
    }
  }
  console.log(`\n${out.length} postings · ${closed} closed${has("write") ? " (status set)" : ""} · [applied at X] = you applied to that company before`);
}

// `jh batch [--n 40] [--date YYYY-MM-DD] [--all] [--paths]`: the pool for the next application batch.
// One posting per company: new or shortlisted, not poor, no failed deal-breaker, company not dropped or
// in data/batch-skip.txt, and 7+ days since the user's last application there on --date. Live = its ATS id is in the cached feeds;
// gone = its feed is cached but lacks the id; check = no feed, so look at the page. The batch-queue skill
// vets the top rows by hand. Postings parked or held in an earlier batch print apart; they need the user.
function batch() {
  const all = loadDocs(["postings"]);
  const cos = new Map(loadDocs(["companies"]).map((c) => [c.slug, c]));
  const last = lastApplied(all);
  const on = flag("date") || today();
  const n = Number(flag("n") ?? 40);
  const floor = floorOf();
  const jobs = cachedJobs();
  const feedKeys = new Set(jobs.map((j) => `${j.provider}:${j.slug}`.toLowerCase()));
  const posted = new Map(jobs.flatMap((j) => [j.id, ...(j.url.match(/[0-9a-f]{8}-[0-9a-f-]{27}|\d{6,}/g) ?? [])].map((id) => [String(id), j.posted ?? ""] as const)));
  const ids = new Set(posted.keys());
  const feedOf = (url: string, ats: string) => {
    const m = url.match(/ashbyhq\.com\/([^/?#]+)|greenhouse\.io\/(?:embed\/job_app\?for=)?([^/?#&]+)|lever\.co\/([^/?#]+)/);
    const key = m ? (m[1] ? `ashby:${m[1]}` : m[2] ? `greenhouse:${m[2]}` : `lever:${m[3]}`) : ats;
    return key.toLowerCase();
  };
  const live = (url: string, ats: string) => {
    const id = url.match(/[0-9a-f]{8}-[0-9a-f-]{27}|\d{6,}/g)?.at(-1);
    if (id && ids.has(id)) return "live";
    return feedKeys.has(feedOf(url, ats)) ? "gone" : "check";
  };
  const held = (body: string) => parseLog(body).some((l) => /parked|hold off|on hold/i.test(l.text));
  const skipFile = join(ROOT, "data/batch-skip.txt");
  const skip = new Map(
    (existsSync(skipFile) ? readFileSync(skipFile, "utf8") : "")
      .split("\n")
      .filter((l) => l.trim() && !l.startsWith("#"))
      .map((l) => [l.split("#")[0].trim(), l.split("#").slice(1).join("#").trim()] as const),
  );
  const score = (d: (typeof all)[number]) => {
    const full = parseFitTable(d.body);
    return fitScore(full.length ? full : parseFitTable(d.body, "Jev draft"), d.meta, !full.length);
  };
  const pay = (d: (typeof all)[number]) => {
    const r = textPayRange(String(d.meta.comp ?? "")) ?? textPayRange(d.body);
    if (!r) return { txt: "pay unpublished", low: false };
    return { txt: `$${Math.round(r[0] / 1000)}K–$${Math.round(r[1] / 1000)}K`, low: r[1] < floor };
  };
  const rows = all
    .filter((d) => ["new", "shortlist"].includes(String(d.meta.status ?? "new")) && d.meta.fit !== "poor")
    .map((d) => ({ d, s: score(d), co: cos.get(String(d.meta.company)) }))
    .filter((r) => r.s.value !== null && !r.s.blocked && r.co?.meta.status !== "dropped" && !skip.has(String(r.d.meta.company)))
    .map((r) => {
      const prev = last.get(String(r.d.meta.company)) ?? "";
      const wait = prev ? 7 - Math.round((Date.parse(on) - Date.parse(prev)) / 864e5) : 0;
      const id = String(r.d.meta.url ?? "").match(/[0-9a-f]{8}-[0-9a-f-]{27}|\d{6,}/g)?.at(-1) ?? "";
      return { ...r, prev, wait, held: held(r.d.body), live: live(String(r.d.meta.url ?? ""), String(r.co?.meta.ats ?? "")), pay: pay(r.d), posted: posted.get(id) || "" };
    })
    .filter((r) => r.wait <= 0 && r.live !== "gone" && !r.pay.low)
    .sort((a, b) => scoreKey(b.s) - scoreKey(a.s));
  const seen = new Set<string>();
  const best = rows.filter((r) => !seen.has(String(r.d.meta.company)) && seen.add(String(r.d.meta.company)));
  const open = best.filter((r) => !r.held);
  const line = (r: (typeof rows)[number], i?: number) => {
    const name = String(r.co?.meta.name ?? r.d.meta.company);
    const notes = [r.d.meta.status === "shortlist" && "shortlisted", r.prev && `applied there ${r.prev}`, r.co?.body.includes("## Application limits") && "has limits", r.s.draft && "Jev draft"].filter(Boolean).join(" · ");
    return `${i === undefined ? "  " : String(i + 1).padStart(3)} ${String(r.s.value).padStart(3)}${r.s.draft ? "~" : " "} ${r.live.padEnd(5)} ${r.pay.txt.padEnd(15)} ${name} · ${r.d.meta.title}${notes ? `  [${notes}]` : ""}\n      ${r.d.path}  · ${String(r.d.meta.location ?? "?")} · found ${String(r.d.meta.found ?? "?")}${r.posted ? ` · posted ${r.posted}` : ""}`;
  };
  if (has("paths")) return open.slice(0, n).forEach((r) => console.log(r.d.path));
  open.slice(0, has("all") ? open.length : n).forEach((r, i) => console.log(line(r, i)));
  const parked = best.filter((r) => r.held);
  if (parked.length) {
    console.log(`\nParked or held in an earlier batch (ask the user before you queue one):`);
    parked.forEach((r) => console.log(line(r)));
  }
  const gone = all.filter((d) => ["new", "shortlist"].includes(String(d.meta.status ?? "new")) && live(String(d.meta.url ?? ""), String(cos.get(String(d.meta.company))?.meta.ats ?? "")) === "gone").length;
  console.log(`\nSkipped by data/batch-skip.txt: ${[...skip.keys()].join(", ")}`);
  console.log(`\n${open.length} companies eligible on ${on} (${open.filter((r) => r.live === "live").length} live in the feeds, ${open.filter((r) => r.live === "check").length} to check by hand) · ${gone} new or shortlisted postings gone from their feeds · ~ Jev draft score · pay under the $${floor / 1000}K floor is left out`);
}

// Mechanical checks on a logged application: the part of a QA pass that needs no judgment.
// The review-applications skill runs these, adds its own reading, then marks the posting with --pass.
const git = (args: string) => {
  try {
    return execSync(`git ${args}`, { cwd: ROOT, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return null;
  }
};
const SENT = ["applied", "talking", "interviewing", "offer", "rejected", "ghosted"];
function qaIssues(d: { path: string; meta: Record<string, any>; body: string }): string[] {
  const m = d.meta;
  const out: string[] = [];
  if (!parseFitTable(d.body).length) out.push("no parseable full ## Fit check table (a Jev draft is not a full check)");
  if (!SENT.includes(String(m.status))) out.push(`status is "${m.status}", not applied or later`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(m.applied ?? "")) || String(m.applied) > today()) out.push(`applied: "${m.applied ?? ""}" is not a past date`);
  if (!m.via) out.push("no via: (where the application went)");
  const r = String(m.resume ?? "");
  if (!r) out.push("no resume:");
  else if (!existsSync(join(ROOT, r))) out.push(`resume ${r} does not exist`);
  else {
    const rm = loadDocs(["resumes"]).find((x) => x.path === r)?.meta ?? {};
    if (rm.status !== "final") out.push(`resume ${r} is "${rm.status}", not final`);
    if (rm.target !== d.path) out.push(`resume ${r} targets ${rm.target}, not this posting`);
  }
  const log = parseLog(d.body);
  const appliedLine = log.find((e) => e.text.startsWith("Applied"));
  if (!appliedLine) out.push("no Applied line in ## Log");
  const pdf = sentPdf(d.body);
  if (!pdf) out.push("the Applied log line links no uploaded PDF (jh apply --pdf)");
  else if (!existsSync(join(ROOT, pdf))) out.push(`uploaded PDF ${pdf} does not exist`);
  else if (!git(`ls-files -- ${JSON.stringify(pdf)}`)) out.push(`uploaded PDF ${pdf} is not committed`);
  // The resume-length test: the PDF sent has the drawn length, and no application skipped the draw once the test began.
  const draws = loadDraws();
  const draw = draws.find((x) => x.posting === d.path);
  const sent = pdf && existsSync(join(ROOT, pdf)) ? pdfPages(join(ROOT, pdf)) : 0;
  const generic = isGeneric(loadDocs(["resumes"]).find((x) => x.path === r));
  if (draw && !generic && sent && sent !== draw.pages) out.push(`the uploaded PDF has ${sent} page${sent === 1 ? "" : "s"}, but the posting drew ${draw.pages}`);
  if (!draw && !generic && draws.length && lengthSetting() === "random" && String(m.applied) >= draws[0].drawn) out.push("no resume-length draw (jh length must run before the resume is drafted)");
  const answers = parseAnswers(d.body);
  if (!answers.length) out.push("no ## Application answers");
  const seen = new Set<string>();
  for (const a of answers) {
    if (seen.has(a.question)) out.push(`two answers to one question (re-save it with jh answer to keep only the sent text): ${a.question.slice(0, 70)}`);
    seen.add(a.question);
  }
  for (const a of answers) {
    if (!a.answer.trim()) out.push(`empty answer: ${a.question}`);
    if (!a.source) out.push(`no source: ${a.question}`);
    if (/cover letter/i.test(a.question) && !/[A-Z]+-\d+/.test(a.source)) out.push("the cover letter cites no claim IDs");
  }
  const dirty = git(`status --porcelain -- ${JSON.stringify(d.path)}`);
  if (dirty === null) out.push("git status failed; is the data folder a git repo?");
  else if (dirty) out.push("the posting file has uncommitted changes");
  return out;
}

// `jh qa`: every applied posting with no qa: date, checked. `jh qa <posting>`: one posting.
// `--pass [--note "..."]` records the review: qa: <date> and a log line. It refuses while checks fail.
function qa() {
  const one = positional()[0];
  const docs = loadDocs(["postings"]).filter((d) => (one ? d.path === one : SENT.includes(String(d.meta.status)) && !d.meta.qa));
  if (one && !docs.length) throw new Error(`No such posting: ${one}`);
  if (has("pass")) {
    const d = docs[0];
    const issues = qaIssues(d);
    if (issues.length) throw new Error(`QA checks fail for ${d.path}:\n  - ${issues.join("\n  - ")}`);
    setMeta(d.path, { qa: today() });
    addLog(d.path, `QA passed${flag("note") ? `: ${flag("note")}` : ""}`);
    return say(d.path, "qa passed");
  }
  for (const d of docs) {
    const issues = qaIssues(d);
    console.log(`${issues.length ? "FAIL" : "ok  "}  ${d.path}  (applied ${d.meta.applied ?? "?"}${d.meta.qa ? `, qa ${d.meta.qa}` : ""})${issues.map((i) => `\n        - ${i}`).join("")}`);
  }
  console.log(`\n${docs.length} ${one ? "posting" : "applications waiting for review"}`);
}

// Postings in the pipeline, oldest last event first, so stale ones and due follow-ups show at the top.
// Words filter by company and title (for matching an email). `--all` adds rejected, ghosted, and closed.
const GHOST_DAYS = 28;
function applied() {
  const words = positional().map((w) => w.toLowerCase());
  const want = has("all") ? ["applied", "talking", "interviewing", "offer", "rejected", "ghosted", "closed"] : ["applied", "talking", "interviewing", "offer"];
  const names = new Map(loadDocs(["companies"]).map((d) => [d.slug, String(d.meta.name ?? d.slug)]));
  const now = Date.parse(today());
  const rows = loadDocs(["postings"])
    .filter((d) => want.includes(String(d.meta.status)))
    .map((d) => {
      const co = names.get(String(d.meta.company)) ?? String(d.meta.company);
      const log = parseLog(d.body);
      const last = log.at(-1)?.date ?? String(d.meta.applied ?? "");
      const days = last ? Math.round((now - Date.parse(last)) / 864e5) : 0;
      const next = parseOutreach(d.body).map((c) => c.next).filter(Boolean).sort()[0] ?? "";
      return { d, co, last, days, next, answers: parseAnswers(d.body).length };
    })
    .filter((r) => words.every((w) => `${r.co} ${r.d.meta.title} ${r.d.path}`.toLowerCase().includes(w)))
    .sort((a, b) => a.last.localeCompare(b.last));
  for (const r of rows) {
    const flagTxt = [r.d.meta.status === "applied" && r.days >= GHOST_DAYS && "ghost?", r.next && r.next <= today() && `follow up ${r.next}`].filter(Boolean).join(" · ");
    console.log(`${String(r.d.meta.status).padEnd(12)} ${String(r.d.meta.applied ?? "").padEnd(10)} ${String(r.days).padStart(3)}d  ${r.co} · ${r.d.meta.title}${flagTxt ? `  [${flagTxt}]` : ""}\n             ${r.d.path}  answers ${r.answers}${r.d.meta.resume ? `  resume ${r.d.meta.resume}` : "  no resume"}`);
  }
  console.log(`\n${rows.length} postings · days since the last log line · ghost? = applied ${GHOST_DAYS}+ days with no event`);
}

// The next steps for this folder: the same list as the app's home page (src/lib/prompts.ts).
function next() {
  const steps = nextSteps(buildIndex());
  if (!steps.length) return console.log("Nothing is waiting on you.");
  steps.forEach((s, i) => console.log(`${i + 1}. ${s.why}${s.path ? `\n   ${s.path}` : ""}\n   ${s.prompt ? `Ask: ${s.prompt.text}` : `In the app: ${s.href}`}\n`));
}

// The work-evidence prompt for one role, to paste into a coding agent on the work computer.
function workPrompt() {
  const ix = buildIndex();
  const id = positional()[0];
  const roles = ix.contexts.filter((c) => c.kind === "role");
  const ctx = roles.find((c) => c.id === id);
  if (!ctx) return console.log(`Usage: jh work-prompt <role>. Roles: ${roles.map((c) => c.id).join(", ")}`);
  console.log(workEvidence(ctx, ix.claims.filter((c) => c.context === ctx.id)));
}

// `jh length <posting>`: the resume length for a posting: the setting, or its one saved random draw.
// `jh length`: the test so far, by drawn length. `--csv [path]` also writes one row per draw.
function length() {
  const setting = lengthSetting();
  if (positional().length) {
    const p = postingArg();
    if (!p.startsWith("postings/")) throw new Error("Give a posting path");
    const had = loadDraws().find((d) => d.posting === p);
    if (!had && setting !== "random") return console.log(`pages: ${setting}  (resume_length in profile/target.md; not randomized)`);
    const postings = loadDocs(["postings"]);
    const meta = postings.find((d) => d.path === p)!.meta;
    // One job saved under two company slugs. Inside one company, a shared URL is a careers page that lists many jobs.
    const job = (u: unknown) => String(u ?? "").replace(/#.*$/, "").replace(/\/+$/, "").toLowerCase();
    const twins = postings.filter((d) => dirname(d.path) !== dirname(p) && job(meta.url) && job(d.meta.url) === job(meta.url));
    const sent = postings.filter((d) => d.path === p).concat(twins).find((d) => d.meta.applied || SENT.includes(String(d.meta.status)));
    if (!had && sent) throw new Error(`${sent.path === p ? p : `${p} is the same job as ${sent.path}, which`} is already applied; a draw comes before the resume`);
    const d = had ?? drawLength(p, today(), twins.map((d) => d.path));
    return console.log(`pages: ${d.pages}  (${had ? `drawn ${d.drawn}` : `drawn now, saved in ${DRAWS}`}; final for this posting)`);
  }
  const docs = loadDocs(["postings"]);
  const rows = lengthRows([...docs, ...loadDocs(["resumes"])], loadDraws(), today());
  if (has("csv")) {
    const out = flag("csv") || "tmp/resume-length.csv";
    const inode = (f: string) => (existsSync(resolve(ROOT, f)) ? statSync(resolve(ROOT, f)).ino : f);
    if (inode(out) === inode(DRAWS) || resolve(ROOT, out) === resolve(ROOT, DRAWS)) throw new Error(`${DRAWS} holds the draws. Export to another path.`);
    const cols: [string, (r: Row) => string | number][] = [
      ["posting", (r) => r.posting], ["company", (r) => r.company], ["via", (r) => r.via], ["drawn", (r) => r.drawn],
      ["block", (r) => r.block + 1], ["pages_drawn", (r) => r.pages], ["generic", (r) => Number(r.generic)], ["pages_sent", (r) => r.sentPages || ""], ["applied", (r) => r.applied], ["status", (r) => r.status],
      ["window_closed", (r) => Number(r.mature)], ["positive", (r) => Number(!!r.positive)], ["days_to_positive", (r) => (r.positive ? daysBetween(r.applied, r.positive) : "")],
      ["rejected", (r) => Number(!!r.rejected)], ["days_to_rejection", (r) => (r.rejected ? daysBetween(r.applied, r.rejected) : "")],
    ];
    const cell = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replaceAll('"', '""')}"` : String(v));
    mkdirSync(dirname(resolve(ROOT, out)), { recursive: true });
    writeFileSync(resolve(ROOT, out), [cols.map(([n]) => n), ...rows.map((r) => cols.map(([, f]) => cell(f(r))))].map((l) => l.join(",")).join("\n") + "\n");
    console.log(`wrote ${rows.length} rows to ${out}\n`);
  }
  const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
  const median = (xs: number[]) => {
    const s = xs.sort((a, b) => a - b);
    return s.length ? String((s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2) : "-";
  };
  const arm = (pages: Pages) => {
    const all = rows.filter((r) => r.pages === pages);
    const sent = all.filter((r) => r.applied && !r.generic);
    const done = sent.filter((r) => r.mature);
    return { all, sent, done, open: sent.filter((r) => !r.mature), k: done.filter((r) => r.positive).length };
  };
  const [a, b] = [arm(1), arm(2)];
  const line = (name: string, f: (x: typeof a) => string | number) => console.log(`${name.padEnd(34)}${String(f(a)).padStart(16)}${String(f(b)).padStart(16)}`);
  console.log(`Resume length test · setting: ${setting} · window: ${WINDOW_DAYS} days after applying\n`);
  console.log(`${"".padEnd(34)}${"1 page".padStart(16)}${"2 pages".padStart(16)}`);
  line("Drawn", (x) => x.all.length);
  line("Sent", (x) => x.sent.length);
  line("Sent the public resume (left out)", (x) => x.all.filter((r) => r.applied && r.generic).length);
  line("Sent at the other length", (x) => x.sent.filter((r) => r.sentPages && r.sentPages !== r.pages).length);
  line("Sent with no PDF on record", (x) => x.sent.filter((r) => !r.sentPages).length);
  line("Window open (not compared yet)", (x) => x.open.length);
  line("  positive so far", (x) => x.open.filter((r) => r.positive).length);
  line("Window closed", (x) => x.done.length);
  line("  positive response", (x) => x.k);
  line("  rate", (x) => (x.done.length ? pct(x.k / x.done.length) : "-"));
  line("  95% interval", (x) => (x.done.length ? wilson(x.k, x.done.length).map(pct).join(" to ") : "-"));
  line("  rejected", (x) => x.done.filter((r) => r.rejected).length);
  line("  median days to positive", (x) => median(x.done.filter((r) => r.positive).map((r) => daysBetween(r.applied, r.positive))));
  line("  median days to rejection", (x) => median(x.done.filter((r) => r.rejected).map((r) => daysBetween(r.applied, r.rejected))));
  console.log("");
  if (a.done.length && b.done.length) {
    const [lo, hi] = newcombe(a.k, a.done.length, b.k, b.done.length);
    console.log(`Difference, 2 pages minus 1 page: ${pct(b.k / b.done.length - a.k / a.done.length)} (95% interval ${pct(lo)} to ${pct(hi)})`);
    console.log(`Exact test within draw blocks, two-sided: p = ${blockTest([...a.done, ...b.done]).toFixed(3)}`);
  } else console.log("No comparison yet: each length needs applications whose window has closed.");

  // How many applications the test needs, from the response rate of every application sent so far.
  const past = docs.map((d) => outcome(d, today())).filter((o) => o.applied);
  const closed = past.filter((o) => o.mature);
  const base = closed.length >= 100 ? closed : past;
  const k = base.filter((o) => o.positive).length;
  if (!k) return console.log("\nNo positive response on record yet, so the sample size cannot be estimated.");
  const p = k / base.length;
  console.log(`\nResponse rate of all applications${base === past ? " (many windows still open, so it can rise)" : ""}: ${k} of ${base.length}, ${pct(p)}`);
  console.log("Applications needed per length, for 80% power at the 5% level:");
  for (const m of [1.5, 2, 3]) if (p * m < 1) console.log(`  to detect ${pct(p)} against ${pct(p * m)} (${m}x): about ${perArm(p, p * m)}`);
}

const usage = `jh: Job Hunt CLI
  next                          what to do next, with the prompt to give an agent
  work-prompt <role>            the prompt that asks your work GitHub about a role's open questions
  check                         validate files and citations
  claims [text] [--skill a,b] [--theme x] [--status confirmed] [--ids ACME-01,ACME-04] [--brief]
  search "query" [--type posting|company|claim|research|source] [--limit 30]
  feeds pull [--budget n] [--all|--company a,b|--tag t]   refresh cache/feeds: the boards most likely to hold a new role, up to the budget
  feeds plan [--budget n] [--write]           print tonight's pull plan; --write rebuilds it from cache/feeds
  feeds scan <terms...> [--any] [--remote] [--us] [--company a,b] [--tag t] [--days n] [--limit 60] [--fit]
  feeds probe <slug...>                       find a company's ATS board
  feeds add "<Company>" <slug|workday-url> [--tag t]
  posting add <url> [--research run-slug]
  poor                          list poor-fit companies and postings
  fit [posting.md] [--sort score|fit] [--status new,shortlist] [--drafts]   weighted fit scores, best first; a path prints its rows
  triage [--research run] [--labelled] [--write] [--jev-limit 2000]   re-judge saved postings with Jev; --write updates fit fields
  triage --backtest             re-run decide() on saved Jev answers against fit checks, drops and canaries (no Jev calls)
  evidence <posting.md> [--write] | --all [--write] [--force] | --research <run> [--write]   Jev quick-pass fit table; --write saves it as ## Jev draft
  verify [resume.md...]                          check resume lines and suggest stronger claims (no path: all resumes and claim lines)
  verify --cited-only <resume.md>                send only this resume's cited lines and their own evidence to Jev
  resumes [--posting p.md]      list resumes with base, sent, and reviews
  resumes near <posting.md>     rank earlier resumes as a starting point for a posting
  length <posting.md>           the resume length for a posting; with resume_length: random, one saved draw per posting
  length [--csv [path]]         the resume-length test: responses by drawn length, with intervals and an exact test
  team clues <posting.md>       print hiring clues and search queries for the hiring-team skill
  logos [--force]               fetch company favicons into cache/logos
  apply <posting.md> --resume resumes/x.md --pdf resumes/applications/x.pdf [--via greenhouse] [--note "..."] [--date YYYY-MM-DD]   record an application
  form <posting.md...> | --pool [--min 80] [--write]   read application forms from Greenhouse or Ashby; --write saves them and closes dead postings
  answer ... --draft            save pre-written answers under ## Answer drafts instead of the sent record
  codex <posting.md> [--print]   open a Codex thread in the ChatGPT desktop app with the apply-and-log prompt ready; press Enter there
  qa [posting.md] [--pass [--note "..."]]   check logged applications; --pass records the review (qa: date)
  answer <posting.md> --q "question" --a "text sent" [--source ANS-04,ACME-01] | --file answers.json   save application answers
  status <posting.md> <stage> [--why "reason"] [--date]   change stage and log it (applied talking interviewing offer rejected ghosted ...)
  log <posting.md> "text" [--date]                        add a dated line to ## Log
  interview <posting.md> --date YYYY-MM-DD --round "Recruiter screen" [--when "YYYY-MM-DD 15:30-16:00 ET"] [--format "Google Meet"] [--with "Name · role · https://www.linkedin.com/in/x/"]... [--prep <run>] [--practice "research/<run>/sources/practice-<date>.md · verdict"]... [--outcome "..."] [--log]
  reach <posting.md> <drafted|sent|replied|note> --name "Jane Doe" [--role Recruiter] [--url https://...] [--channel linkedin] [--text "message"] [--next YYYY-MM-DD]
  batch [--n 40] [--date YYYY-MM-DD] [--all] [--paths]   eligible pool for the next application batch, one posting per company
  applied [words...] [--all]    the pipeline: stage, days since last event, follow-ups due; words match company and title`;

const run: Record<string, () => unknown> = { next, "work-prompt": workPrompt, batch, form, apply, answer, status, log, interview, reach, applied, qa, codex, check, claims, resumes, search: searchCmd, feeds, posting: postingAdd, poor, fit, length, triage, evidence, verify, logos, team };
try {
  await (run[cmd ?? ""] ?? (() => console.log(usage)))();
} catch (e) {
  console.error(`error  ${(e as Error).message}`);
  process.exit(1);
}
