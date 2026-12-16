// Jev (TypeSafe) calls for job postings: one request per job asks every question in jev-rules.ts.
// Answers are cached per job in cache/jev/, so a rescan is free.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Job } from "./feeds.ts";
import { location, MODEL, NOULS, owner, VERSION, noul, type Answers, type Home } from "./jev-rules.ts";
import { ROOT, targetMeta } from "./store.ts";

export { decide, why, VERSION, type Answers, type Decision } from "./jev-rules.ts";

const CACHE = join(ROOT, "cache/jev");

if (existsSync(join(ROOT, ".env"))) process.loadEnvFile(join(ROOT, ".env"));
export const jevKey = () => process.env.TYPESAFE_API_KEY;

// Ask Jev (or read the cache). `pay` is the band code read from the comp field or the posting text.
export async function judge(job: Job, floor: number, pay: string): Promise<Answers & { cached: boolean; tokens: number }> {
  const file = join(CACHE, `${VERSION}-${floor}-${job.provider}-${job.slug}-${job.id}.json`.replace(/[^\w.-]/g, "_"));
  if (existsSync(file)) return { ...JSON.parse(readFileSync(file, "utf8")), cached: true, tokens: 0 };
  const home = targetMeta().triage as Home | undefined;
  if (!home?.about || !home.home_city || !home.home_state) throw new Error("profile/target.md needs triage: { about, works_from, home_city, home_state } for Jev");
  const questions: Record<string, unknown> = { location: location(home), ...Object.fromEntries(Object.entries(NOULS).map(([k, v]) => [k, noul(v)])) };
  const resp = await post({
    model: MODEL,
    state: { owner: owner(home), floor_usd: floor, job: { company: job.company, title: job.title, location: job.location, pay: job.comp ?? "", text: job.text.slice(0, 8000) } },
    questions,
  });
  const a = resp.answers ?? {};
  const out: Answers = {
    location: a.location?.choice ?? "office_elsewhere",
    pay,
    n: Object.fromEntries(Object.keys(NOULS).map((k) => [k, Number(a[k]?.noul ?? 0.5)])) as Answers["n"],
  };
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, JSON.stringify(out));
  return { ...out, cached: false, tokens: resp.usage?.input_tokens ?? 0 };
}


async function post(body: unknown): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("https://api.typesafe.ai/v1/systemone", {
      method: "POST",
      headers: { Authorization: `Bearer ${jevKey()}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.ok) return res.json();
    const text = (await res.text()).slice(0, 300);
    if (![429, 500, 502, 503, 529].includes(res.status) || attempt >= 3) throw new Error(`Jev ${res.status}: ${text}`);
    await new Promise((r) => setTimeout(r, 2 ** attempt * 500));
  }
}
