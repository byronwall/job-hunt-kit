// Builds the landing page into site/dist: the static page, with numbers and lists from the repo,
// plus a live demo, which is the real app built as static files. The demo answers /api/* from
// JSON that the app's own server code makes from the fictional example/ folder.
//   node site/scripts/build.ts            # base /job-hunt-kit/ (GitHub Pages)
//   SITE_BASE=/ node site/scripts/build.ts
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const kit = join(dirname(fileURLToPath(import.meta.url)), "../..");
const site = join(kit, "site");
const out = join(site, "dist");
const base = process.env.SITE_BASE ?? "/job-hunt-kit/";
const demoBase = `${base}demo/`;
// The demo's clock. The example data is dated around this day, so "2d ago" and "Tomorrow" read right.
const NOW = "2026-12-16T15:00:00";
const ROOT_LABEL = "~/job-search";

process.env.JH_ROOT = join(kit, "example");
const { buildIndex, buildDoc } = await import("../../src/lib/server.ts");
const { prompts } = await import("../../src/lib/prompts.ts");

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// 1. The app, as static files under <base>demo/.
execFileSync("pnpm", ["exec", "vinxi", "build", "--config", "site/scripts/demo.config.ts"], {
  cwd: kit,
  stdio: ["ignore", "ignore", "inherit"],
  env: { ...process.env, DEMO_BASE: demoBase.replace(/\/$/, "") },
});
cpSync(join(kit, ".output/public"), join(out, "demo"), { recursive: true, filter: (p) => !/\.(gz|br)$/.test(p) });
// SolidStart writes each route's absolute filePath into the bundle. Nothing reads it at run time;
// keep the path from the repo root only, so no machine path ships.
for (const f of readdirSync(join(out, "demo/_build/assets"))) {
  const p = join(out, "demo/_build/assets", f);
  if (f.endsWith(".js")) writeFileSync(p, readFileSync(p, "utf8").replaceAll(`${kit}/`, "/"));
}

// 2. Saved API answers. The root path becomes a neutral label, so no local path ships.
const scrub = (v: unknown) => JSON.parse(JSON.stringify(v).replaceAll(process.env.JH_ROOT!, ROOT_LABEL));
const index = scrub(buildIndex());
const api = join(out, "demo/api");
mkdirSync(api, { recursive: true });
writeFileSync(join(api, "store.json"), JSON.stringify(index));
const md = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? md(p) : f.endsWith(".md") ? [p] : [];
  });
let docs = 0;
for (const file of md(process.env.JH_ROOT!)) {
  const path = relative(process.env.JH_ROOT!, file);
  try {
    const doc = scrub(buildDoc(path));
    mkdirSync(dirname(join(api, "doc", path)), { recursive: true });
    writeFileSync(join(api, "doc", `${path}.json`), JSON.stringify(doc));
    docs++;
  } catch {
    // Not every Markdown file is a doc the app opens (agent notes, AGENTS.md).
  }
}
// A small corpus for the demo's search box: the demo has no server to run src/lib/search.ts.
const corpus = [
  ...index.items.map((i: any) => ({ type: i.kind, title: i.companyName ? `${i.companyName} · ${i.title}` : i.title, path: i.path, text: `${i.title} ${i.companyName ?? ""} ${i.why ?? ""}`, fit: i.fit })),
  ...index.claims.map((c: any) => ({ type: c.id.startsWith("ANS") || c.id.startsWith("GAP") ? "profile" : "claim", title: c.title, path: c.path, id: c.id, text: `${c.id} ${c.title} ${c.text}` })),
];
writeFileSync(join(api, "search.json"), JSON.stringify(corpus));

// 3. The shim goes first in the demo page, so it owns fetch and the clock before the app starts.
const shell = join(out, "demo/index.html");
cpSync(join(site, "demo-shim.js"), join(out, "demo/demo-shim.js"));
writeFileSync(
  shell,
  readFileSync(shell, "utf8")
    .replace("<head>", `<head><script>window.DEMO=${JSON.stringify({ base: demoBase, now: NOW })}</script><script src="${demoBase}demo-shim.js"></script>`)
    .replace('href="/favicon.svg"', `href="${demoBase}favicon.svg"`)
    .replace("<title>Job Hunt</title>", "<title>Job Hunt kit · live demo</title>"),
);
// Each top-level page of the app gets a copy of the shell, so …/demo/postings answers 200 on
// GitHub Pages. Deeper links (a research run) load the shell through 404.html.
for (const r of readdirSync(join(kit, "src/routes"))) {
  const name = r.replace(/\.tsx$/, "");
  if (name === "api" || name === "index" || r.startsWith("[")) continue;
  mkdirSync(join(out, "demo", name), { recursive: true });
  cpSync(shell, join(out, "demo", name, "index.html"));
}
writeFileSync(join(out, "404.html"), readFileSync(join(site, "404.html"), "utf8").replaceAll("{{base}}", base));

// 4. The page, with every number and list taken from the repo.
const skills = readdirSync(join(kit, "skills"))
  .filter((s) => existsSync(join(kit, "skills", s, "SKILL.md")))
  .map((s) => {
    const front = readFileSync(join(kit, "skills", s, "SKILL.md"), "utf8").match(/^---\n([\s\S]*?)\n---/)?.[1] ?? "";
    // Skill front matter is read by agents, not strict YAML (descriptions hold colons): read the
    // description line, or the indented lines under a folded `>` value.
    const m = front.match(/^description:[ \t]*(.*)(?:\n|$)((?:[ \t]+.*\n?)*)/m);
    const desc = (m ? (/^[>|]-?$/.test(m[1].trim()) ? m[2] : m[1]) : "").replace(/^"|"$/g, "").replace(/\s+/g, " ").trim();
    return { name: s, desc: desc.split(/(?<=\.)\s/)[0] };
  });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const tsLines = execFileSync("git", ["ls-files", "src", "scripts"], { cwd: kit, encoding: "utf8" })
  .split("\n")
  .filter((f) => /\.tsx?$/.test(f))
  .reduce((n, f) => n + readFileSync(join(kit, f), "utf8").split("\n").length, 0);
const help = execFileSync("node", ["scripts/jh.ts"], { cwd: kit, encoding: "utf8", env: process.env }).trim();
const posting = index.items.find((i: any) => i.kind === "posting" && i.status === "shortlist") ?? index.items.find((i: any) => i.kind === "posting");
const prompt = (p: { text: string }) => esc(p.text);
const counts = (kind: string) => index.items.filter((i: any) => i.kind === kind).length;
// The setup prompt is the README's, so the two never drift apart.
const setup = readFileSync(join(kit, "README.md"), "utf8").match(/## Start[\s\S]*?```text\n([\s\S]*?)```/)?.[1].trim();
if (!setup) throw new Error("README.md: no setup prompt under ## Start");
const vars: Record<string, string> = {
  base,
  setupPrompt: esc(setup),
  skills: String(skills.length),
  skillRows: skills.map((s) => `<tr id="skill-${s.name}"><th><a href="https://github.com/byronwall/job-hunt-kit/blob/main/skills/${s.name}/SKILL.md"><code>${s.name}</code></a></th><td>${esc(s.desc)}</td></tr>`).join("\n"),
  prompts: String(readdirSync(join(kit, "docs/prompts")).filter((f) => f.endsWith(".md")).length),
  tsLines: tsLines.toLocaleString("en-US"),
  help: esc(help),
  demoPostings: String(counts("posting")),
  demoCompanies: String(counts("company")),
  demoClaims: String(index.claims.filter((c: any) => !/^(ANS|GAP)/.test(c.id)).length),
  pSetup: prompt(prompts.setup(ROOT_LABEL)),
  pResearch: prompt(prompts.research(ROOT_LABEL)),
  pFit: prompt(prompts.fitCheck(ROOT_LABEL, posting.path)),
  pResume: prompt(prompts.resume(ROOT_LABEL, posting.path)),
  pApply: prompt(prompts.apply(ROOT_LABEL, posting.path)),
  pNext: prompt(prompts.next(ROOT_LABEL)),
  postingRoute: esc(`/postings?status=all&fit=all&sel=${encodeURIComponent(posting.path)}`),
  built: new Date().toISOString().slice(0, 10),
  commit: execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: kit, encoding: "utf8" }).trim(),
};
let html = readFileSync(join(site, "index.html"), "utf8").replace(/\{\{(\w+)\}\}/g, (m, k) => {
  if (!(k in vars)) throw new Error(`index.html: no value for ${m}`);
  return vars[k];
});
writeFileSync(join(out, "index.html"), html);
for (const f of ["site.css", "site.js", "favicon.svg", "og.png", "images", "llms.txt"]) if (existsSync(join(site, f))) cpSync(join(site, f), join(out, f), { recursive: true });
writeFileSync(join(out, "llms.txt"), readFileSync(join(site, "llms.txt"), "utf8").replace("{{skillList}}", skills.map((s) => `- [${s.name}](https://raw.githubusercontent.com/byronwall/job-hunt-kit/main/skills/${s.name}/SKILL.md): ${s.desc}`).join("\n")));

// 5. Nothing local may ship.
const leaks = spawnSync("grep", ["-rlE", "/Users/|/var/folders|/home/[a-z]", out], { encoding: "utf8" }).stdout.trim();
if (leaks) throw new Error(`Local paths in the build:\n${leaks}`);
console.log(`site/dist: ${docs} demo docs, ${skills.length} skills, ${vars.demoPostings} postings, base ${base}`);
