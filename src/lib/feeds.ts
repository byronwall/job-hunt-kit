// Public ATS job feeds: Ashby, Greenhouse, Lever, Workday. Raw JSON is cached in cache/feeds/.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./store.ts";

export type Provider = "ashby" | "greenhouse" | "lever" | "workday";
// Workday feeds also need the host (wd1, wd5, ...) and the career site name.
export type Feed = { company: string; provider: Provider; slug: string; host?: string; site?: string; tags?: string[] };
export type Job = {
  id: string;
  company: string;
  provider: string;
  slug: string;
  title: string;
  location: string;
  remote: boolean;
  url: string;
  department: string;
  team?: string; // Ashby and Lever: the team under the department
  text: string;
  comp?: string;
  posted?: string; // YYYY-MM-DD the ATS first published it (Workday: from "Posted N Days Ago")
};

const CACHE = join(ROOT, "cache/feeds");
const UA = { "User-Agent": "personal-job-research/1.0", Accept: "application/json" };
const FEEDS = join(ROOT, "data/feeds.json");

const wdBase = (f: Feed) => `https://${f.slug}.${f.host ?? "wd5"}.myworkdayjobs.com`;

export const feedUrl = (f: Feed) =>
  ({
    ashby: `https://api.ashbyhq.com/posting-api/job-board/${f.slug}?includeCompensation=true`,
    greenhouse: `https://boards-api.greenhouse.io/v1/boards/${f.slug}/jobs?content=true`,
    lever: `https://api.lever.co/v0/postings/${f.slug}?mode=json`,
    workday: `${wdBase(f)}/wday/cxs/${f.slug}/${f.site}/jobs`,
  })[f.provider];

export const plain = (s = "") =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/<\/(p|li|h\d|div)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li>/gi, "- ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n\n")
    .trim();

// "$180K – $230K • Offers Equity" -> "$180K – $230K". Also finds a range in posting text.
export function compOf(summary?: string, text = ""): string {
  if (summary) return summary.split("•")[0].replace(/\s+/g, " ").trim();
  const m = text.match(/\$\s?\d{2,3}(?:,\d{3}|(?:\.\d+)?\s?[kK])\s*(?:-|–|—|to)\s*\$?\s?\d{2,3}(?:,\d{3}|(?:\.\d+)?\s?[kK])(?:\s*(?:USD|usd))?/);
  return m ? m[0].replace(/\s+/g, " ") : "";
}

export function loadFeeds(): Feed[] {
  return JSON.parse(readFileSync(FEEDS, "utf8"));
}

export function saveFeeds(feeds: Feed[]) {
  feeds.sort((a, b) => a.company.toLowerCase().localeCompare(b.company.toLowerCase()) || a.provider.localeCompare(b.provider));
  writeFileSync(FEEDS, `${JSON.stringify(feeds, null, 1)}\n`);
}

async function getJson(url: string, init?: RequestInit) {
  const res = await fetch(url, { ...init, headers: { ...UA, ...(init?.headers ?? {}) } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function fetchFeed(f: Feed): Promise<any> {
  if (f.provider !== "workday") return getJson(feedUrl(f));
  // Workday pages 20 at a time. Stop at 1,000 postings.
  const all: any[] = [];
  let total = 0; // Workday sends the total only on the first page.
  for (let offset = 0; offset < 1000; offset += 20) {
    const page = await getJson(feedUrl(f), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ appliedFacets: {}, limit: 20, offset, searchText: "" }),
    });
    all.push(...(page.jobPostings ?? []));
    if (offset === 0) total = page.total ?? 0;
    if (offset + 20 >= total || !(page.jobPostings ?? []).length) break;
  }
  return { jobPostings: all };
}

export async function pullFeed(f: Feed): Promise<Job[]> {
  const data = await fetchFeed(f);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(join(CACHE, `${f.provider}-${f.slug}.json`), JSON.stringify({ feed: f, fetched: new Date().toISOString(), data }));
  return normalize(f, data);
}

// Pull plan. Most boards never list a remote or US software role (89% in December 2026), so only "hot" boards
// pull every night: a software role seen in the last HOT_DAYS, a board the user saved postings from, or a board
// never pulled. Quiet boards pull one ROTATION-th a night, so each is at most ROTATION days stale.
// State lives in cache/ (ignored), so a lost cache only means one full pull.
export const HOT_DAYS = 60;
export const ROTATION = 7;
const STATE = join(ROOT, "cache/feed-state.json");
export type FeedState = Record<string, { checked: string; seen?: string }>;
export const feedKey = (f: Pick<Feed, "provider" | "slug">) => `${f.provider}:${f.slug}`.toLowerCase();
export const loadFeedState = (): FeedState => (existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {});
export function saveFeedState(s: FeedState) {
  mkdirSync(join(ROOT, "cache"), { recursive: true });
  writeFileSync(STATE, JSON.stringify(s));
}

// Any engineer or developer title except plainly non-software disciplines. Narrower rules missed "Senior Staff
// Engineer" (Madison Reed) and "Integrations Engineer" (Runlayer) on 2026-12-16.
const SOFTWARE = /engineer|developer/i;
const NOT_SOFTWARE = /structural|geotechnical|civil|mechanical|electrical|power systems|transmission|interconnection|process engineer|chemical|manufacturing|quality engineer|field engineer|sales engineer|solutions engineer|support engineer|hardware|rf |firmware/i;
const US_OR_REMOTE = /\b(US|USA|U\.S\.?|United States|Americas|North America|Anywhere)\b|remote/i;
// A software role a US remote worker could hold. Loose on purpose: a false hit only keeps a board hot.
export const hasSoftwareRole = (jobs: Job[]) => jobs.some((j) => SOFTWARE.test(j.title) && !NOT_SOFTWARE.test(j.title) && (j.remote || US_OR_REMOTE.test(j.location)));

export function noteFeed(state: FeedState, f: Feed, jobs: Job[], day: string) {
  const k = feedKey(f);
  state[k] = { checked: day, seen: hasSoftwareRole(jobs) ? day : state[k]?.seen };
}

const dayNum = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 864e5);
const bucket = (k: string) => {
  let h = 2166136261;
  for (const c of k) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) % ROTATION;
};

// keep: feed keys to pull every night whatever they show (boards with saved postings).
export function pullPlan(feeds: Feed[], state: FeedState, keep: Set<string>, day: string) {
  const hot: Feed[] = [], due: Feed[] = [], quiet: Feed[] = [];
  for (const f of feeds) {
    const k = feedKey(f), s = state[k];
    if (!s || keep.has(k) || (s.seen && dayNum(day) - dayNum(s.seen) <= HOT_DAYS)) hot.push(f);
    else if (bucket(k) === dayNum(day) % ROTATION || dayNum(day) - dayNum(s.checked) > ROTATION) due.push(f);
    else quiet.push(f);
  }
  return { hot, due, quiet };
}

const day = (v: unknown) => (v ? new Date(v as string | number).toISOString().slice(0, 10) : undefined);
// Workday lists "Posted Today", "Posted Yesterday", "Posted 3 Days Ago", "Posted 30+ Days Ago".
const wdPosted = (s = "", from: number) => {
  const n = /today/i.test(s) ? 0 : /yesterday/i.test(s) ? 1 : Number(s.match(/(\d+)/)?.[1] ?? NaN);
  return Number.isNaN(n) ? undefined : day(from - n * 864e5);
};

export function normalize(f: Feed, data: any, fetched = Date.now()): Job[] {
  const base = { company: f.company, provider: f.provider, slug: f.slug };
  if (f.provider === "ashby")
    return (data.jobs ?? []).map((j: any) => ({
      ...base,
      id: j.id ?? "",
      title: j.title,
      location: [j.location, ...(j.secondaryLocations ?? []).map((l: any) => l.location ?? l)].filter(Boolean).join("; "),
      remote: !!j.isRemote || /remote/i.test(j.workplaceType ?? ""),
      url: j.jobUrl ?? "",
      department: j.department ?? "",
      team: j.team && j.team !== j.department ? j.team : undefined,
      text: j.descriptionPlain ?? plain(j.descriptionHtml),
      comp: compOf(j.compensation?.compensationTierSummary),
      posted: day(j.publishedAt),
    }));
  if (f.provider === "greenhouse")
    return (data.jobs ?? []).map((j: any) => {
      const text = plain(plain(j.content ?? ""));
      return {
        ...base,
        id: String(j.id ?? ""),
        title: j.title,
        location: j.location?.name ?? "",
        remote: /remote/i.test(j.location?.name ?? ""),
        url: j.absolute_url ?? "",
        department: (j.departments ?? []).map((d: any) => d.name).join(", "),
        text,
        comp: compOf(undefined, text),
        posted: day(j.first_published ?? j.updated_at),
      };
    });
  if (f.provider === "workday")
    return (data.jobPostings ?? []).map((j: any) => ({
      ...base,
      id: (j.bulletFields ?? [])[0] ?? j.externalPath,
      title: j.title,
      location: j.locationsText ?? "",
      remote: /remote/i.test(`${j.locationsText} ${j.title}`),
      url: `${wdBase(f)}/${f.site}${j.externalPath}`,
      department: "",
      text: "", // The list has no text. `posting add` fetches it.
      posted: wdPosted(j.postedOn, fetched),
    }));
  return (Array.isArray(data) ? data : []).map((j: any) => {
    const text = [j.descriptionPlain, ...(j.lists ?? []).map((l: any) => `${l.text}\n${plain(l.content)}`), j.additionalPlain].filter(Boolean).join("\n\n");
    const range = j.salaryRange;
    return {
      ...base,
      id: j.id ?? "",
      title: j.text,
      location: [j.categories?.location, ...(j.categories?.allLocations ?? [])].filter(Boolean).join("; "),
      remote: /remote/i.test(`${j.workplaceType} ${j.categories?.location}`),
      url: j.hostedUrl ?? "",
      department: j.categories?.team ?? "",
      text,
      posted: day(j.createdAt),
      comp: range?.min ? `$${Math.round(range.min / 1000)}K – $${Math.round(range.max / 1000)}K` : compOf(undefined, text),
    };
  });
}

export function cachedJobs(): Job[] {
  if (!existsSync(CACHE)) return [];
  return readdirSync(CACHE)
    .filter((n) => n.endsWith(".json"))
    .flatMap((n) => {
      const { feed, data, fetched } = JSON.parse(readFileSync(join(CACHE, n), "utf8"));
      return normalize(feed, data, fetched ? Date.parse(fetched) : undefined);
    });
}

// Try a slug on each provider. Returns the providers that answer with jobs.
export async function probe(slug: string): Promise<{ provider: Provider; count: number }[]> {
  const out: { provider: Provider; count: number }[] = [];
  for (const provider of ["ashby", "greenhouse", "lever"] as Provider[]) {
    try {
      const f = { company: slug, provider, slug };
      const n = normalize(f, await getJson(feedUrl(f))).length;
      if (n) out.push({ provider, count: n });
    } catch {
      // No board on this provider.
    }
  }
  return out;
}

// Parse a Workday career-site URL into a feed.
export function workdayFeed(url: string): Feed | null {
  const m = url.match(/https?:\/\/([^.]+)\.(wd\d+)\.myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/?#]+)/);
  return m ? { company: m[1], provider: "workday", slug: m[1], host: m[2], site: m[3] } : null;
}

const closed = (what: string) => new Error(`${what} not found. The posting may be closed.`);

// Fetch one posting from its public URL.
export async function fetchPosting(url: string): Promise<Job> {
  let m = url.match(/jobs\.ashbyhq\.com\/([^/]+)\/([0-9a-f-]{36})/i);
  if (m) {
    const f: Feed = { company: m[1], provider: "ashby", slug: m[1] };
    const job = normalize(f, await getJson(feedUrl(f))).find((j) => j.id === m![2] || j.url.includes(m![2]));
    if (!job) throw closed("Ashby posting");
    return job;
  }
  // Greenhouse: board URL, embed URL, or a company-domain URL with ?gh_jid=.
  m = url.match(/greenhouse\.io\/(?:embed\/job_app\?for=)?([^/?&]+)\/jobs\/(\d+)/i);
  const ghId = m?.[2] ?? url.match(/[?&]gh_jid=(\d+)/)?.[1];
  if (ghId) {
    let slug = m?.[1];
    if (!slug) slug = cachedJobs().find((j) => j.provider === "greenhouse" && j.id === ghId)?.slug;
    if (!slug) {
      const host = new URL(url).hostname.replace(/^(www|careers|jobs)\./, "").split(".")[0];
      slug = loadFeeds().find((f) => f.provider === "greenhouse" && (f.slug.includes(host) || f.company.toLowerCase().replace(/\W/g, "").includes(host)))?.slug;
    }
    if (!slug) throw new Error(`Greenhouse job ${ghId} is not in the cached feeds. Run \`pnpm jh feeds pull --company <name>\` first.`);
    const f: Feed = { company: slug, provider: "greenhouse", slug };
    try {
      return normalize(f, { jobs: [await getJson(`https://boards-api.greenhouse.io/v1/boards/${slug}/jobs/${ghId}?content=true`)] })[0];
    } catch {
      throw closed(`Greenhouse job ${ghId}`);
    }
  }
  m = url.match(/jobs\.lever\.co\/([^/]+)\/([0-9a-f-]{36})/i);
  if (m) {
    const f: Feed = { company: m[1], provider: "lever", slug: m[1] };
    try {
      return normalize(f, [await getJson(`https://api.lever.co/v0/postings/${m[1]}/${m[2]}?mode=json`)])[0];
    } catch {
      throw closed("Lever posting");
    }
  }
  const wd = workdayFeed(url);
  const path = url.match(/myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?[^/]+(\/job\/[^?#]+)/)?.[1];
  if (wd && path) {
    let j: any;
    try {
      j = (await getJson(`${wdBase(wd)}/wday/cxs/${wd.slug}/${wd.site}${path}`)).jobPostingInfo;
    } catch {
      throw closed("Workday posting");
    }
    const text = plain(j.jobDescription ?? "");
    return {
      id: j.jobReqId ?? "",
      company: wd.company,
      provider: "workday",
      slug: wd.slug,
      title: j.title,
      location: [j.location, ...(j.additionalLocations ?? [])].filter(Boolean).join("; "),
      remote: /remote/i.test(`${j.location} ${j.title} ${j.remoteType ?? ""}`),
      url: j.externalUrl ?? url,
      department: "",
      text,
      comp: compOf(undefined, text),
    };
  }
  throw new Error("Only Ashby, Greenhouse, Lever, and Workday URLs are supported. Write other postings by hand.");
}
