// Checks the resume length test on a throwaway data folder: node scripts/check-length.ts
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { blockTest, newcombe, wilson } from "../src/lib/resume-length.ts";

const root = mkdtempSync(join(tmpdir(), "jh-length-"));
const env = { ...process.env, JH_ROOT: root };
const cli = join(import.meta.dirname, "jh.ts");
const jh = (...args: string[]) => {
  const r = spawnSync(process.execPath, [cli, ...args], { env, encoding: "utf8" });
  return r.stdout + r.stderr;
};
const posting = (path: string, url: string, status = "new") => {
  mkdirSync(join(root, "postings", path, ".."), { recursive: true });
  writeFileSync(join(root, "postings", `${path}.md`), `---\ntitle: T\ncompany: ${path.split("/")[0]}\nurl: ${url}\nstatus: ${status}\nfit: maybe\n---\n`);
  return `postings/${path}.md`;
};
const saved = () => readFileSync(join(root, "data/resume-length.csv"), "utf8");
try {
  mkdirSync(join(root, "profile"));
  writeFileSync(join(root, "profile/target.md"), "---\nresume_length: random\n---\n");

  // Parallel workers: one draw per posting, two of each length in a block of four.
  const four = [1, 2, 3, 4].map((i) => posting(`acme/job${i}`, `https://jobs.example.com/${i}`));
  await Promise.all([...four, ...four].map((p) => promisify(execFile)(process.execPath, [cli, "length", p], { env })));
  const pages = saved().trim().split("\n").slice(1).map((r) => r.split(",")[1]);
  assert.deepEqual(pages.sort(), ["1", "1", "2", "2"]);

  // One job saved under two companies gets one draw, and none after an application.
  assert.match(jh("length", posting("acme-inc/job1", "https://jobs.example.com/1")), /same job as/);
  posting("beta/job9", "https://jobs.example.com/9", "applied");
  assert.match(jh("length", posting("beta-inc/job9", "https://jobs.example.com/9")), /already applied/);
  // Jobs that differ only after the ? are different jobs.
  assert.match(jh("length", posting("gamma/a", "https://jobs.example.com/job?id=1")), /drawn now/);
  assert.match(jh("length", posting("delta/b", "https://jobs.example.com/job?id=2")), /drawn now/);

  // The export never replaces the draws.
  const before = saved();
  assert.match(jh("length", "--csv", "data/resume-length.csv"), /holds the draws/);
  assert.equal(saved(), before);

  // 27 blocks with one response each, 19 of them on two pages: a fair coin, two-sided, gives 0.0522.
  const rows = Array.from({ length: 27 }, (_, block) => ([1, 2, 1, 2] as const).map((p, i) => ({ block, pages: p, positive: i === (block < 8 ? 0 : 1) ? "2026-01-01" : "" }))).flat();
  assert.equal(blockTest(rows).toFixed(4), "0.0522");
  // Published examples: Wilson 0 of 10; Newcombe (1998) 56/70 against 48/80.
  assert.deepEqual(wilson(0, 10).map((x) => x.toFixed(4)), ["0.0000", "0.2775"]);
  assert.deepEqual(newcombe(48, 80, 56, 70).map((x) => x.toFixed(4)), ["0.0524", "0.3339"]);
  console.log("resume length: ok");
} finally {
  rmSync(root, { recursive: true });
}
