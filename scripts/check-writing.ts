// Checks the Writing page's reader and review notes on throwaway records in a temp folder.
// Run: node scripts/check-writing.ts
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "jh-writing-"));
process.env.JH_ROOT = root;
const { collect, saveNote, REVIEW_FILE } = await import("../src/lib/writing.ts");

const put = (p: string, s: string) => {
  mkdirSync(join(root, p, ".."), { recursive: true });
  writeFileSync(join(root, p), s);
};
const A = "postings/acme/engineer.md";
const B = "postings/beta/broken.md";
put(
  A,
  `---
title: Engineer
company: acme
status: applied
applied: 2026-12-17
---
Posting text.

## Answer drafts

### 2026-12-16 · Why Acme?

Draft reason.

## Application answers

### 2026-12-17 · Why Acme?
- source: PROJ-01, NOPE-99

I build tools.
Second line.

### 2026-12-17 · Email
- source: ANS-13

someone@example.com

### Anything else?

No date on this one.

### 2026-12-17 · Why Acme?

A repeat of the same question.

### 2026-12-17 · Additional Information

Hi Acme team,

I am applying.

Thanks,
Sam

## Log

- 2026-12-17 · Applied
`,
);
put(B, `---\ntitle: [unclosed\n---\n## Application answers\n\nloose text\n\n### 2026-12-17 · Cover Letter\n\nDear team,\n\n## Application answers\n\n### 2026-12-17 · Lost\n\nx\n`);
put("postings/gamma/empty.md", "---\ntitle: Empty\n---\nNothing here.\n");
put("postings/delta/locked.md", "---\ntitle: Locked\n---\n");
chmodSync(join(root, "postings/delta/locked.md"), 0o000);

// Date scope: the newest record date, with the undated block of a posting it reads.
const v = collect();
assert.equal(v.newest, "2026-12-17");
assert.deepEqual(v.scope, { mode: "date", from: "2026-12-17", to: "2026-12-17" });
const a = v.blocks.filter((b) => b.path === A);
assert.deepEqual(
  a.map((b) => [b.section, b.n, b.occ, b.date, b.question]),
  [
    ["answers", 1, 1, "2026-12-17", "Why Acme?"],
    ["answers", 2, 1, "2026-12-17", "Email"],
    ["answers", 3, 1, "", "Anything else?"],
    ["answers", 4, 2, "2026-12-17", "Why Acme?"],
    ["answers", 5, 1, "2026-12-17", "Additional Information"],
  ],
  "the 12-16 draft is outside the date scope; the undated block stays",
);
assert.deepEqual(v.others.map((b) => b.id), [`${A}#d1`], "what the scope leaves out");
const every = collect({ mode: "all" });
assert.deepEqual(every.blocks.map((b) => b.id).sort(), [...v.blocks, ...v.others].map((b) => b.id).sort(), "all dates holds the scope and what it left out");
assert.equal(every.others.length, 0);
assert.equal(a[0].answer, "I build tools.\nSecond line.");
assert.equal(a[0].source, "PROJ-01, NOPE-99", "raw source kept as written");
assert.deepEqual(a.map((b) => b.kind), ["written", "contact", "written", "written", "letter"]);
assert.equal(v.report.undated, 1);
assert.ok(v.report.gaps.some((g) => g.path === B && /2 "## Application answers"/.test(g.issue)), "duplicate section reported");
assert.ok(v.report.gaps.some((g) => g.path === B && /front matter/.test(g.issue)), "bad front matter reported");
assert.ok(v.report.gaps.some((g) => g.path === B && /before its first block/.test(g.issue)), "loose text reported");
assert.ok(v.report.unreadable.some((u) => u.path === "postings/delta/locked.md"), "unreadable path reported");

// Path scope: both sections, rejects paths outside postings/, reports missing and empty paths.
const ps = collect({ mode: "paths", paths: [A, "postings/gamma/empty.md", "postings/nope/x.md", "../profile/answers.md", "profile/answers.md", "postings/../profile/answers.md"] });
assert.deepEqual(ps.report.rejected, ["../profile/answers.md", "profile/answers.md", "postings/../profile/answers.md"]);
assert.deepEqual(ps.report.missing, ["postings/nope/x.md"]);
assert.deepEqual(ps.report.empty, ["postings/gamma/empty.md"]);
assert.equal(ps.report.drafts, 1);
assert.deepEqual(
  ps.blocks.filter((b) => b.question === "Why Acme?").map((b) => b.id),
  [`${A}#a1`, `${A}#a4`, `${A}#d1`],
  "a draft and recorded answers to one question are separate rows",
);

// Notes: save, reload, conflict, changed evidence, clear. The posting never changes.
const before = readFileSync(join(root, A), "utf8");
const blk = (id: string) => collect({ mode: "paths", paths: [A] }).blocks.find((b) => b.id === id)!;
const b1 = blk(`${A}#a1`);
const s1 = saveNote({ block: { path: A, section: "answers", n: 1 }, fp: b1.fp, prev: "", decision: "revise", reason: 'Opens with "I build".', proposed: "Line one\nLine two" });
assert.equal(s1.note?.decision, "revise");
let w = collect({ mode: "paths", paths: [A] });
let n1 = w.notes.find((n) => n.block === `${A}#a1`)!;
assert.equal(n1.state, "current");
assert.equal(n1.proposed, "Line one\nLine two");
assert.throws(() => saveNote({ block: { path: A, section: "answers", n: 1 }, fp: b1.fp, prev: "", decision: "keep" }), /changed elsewhere/, "a stale page cannot overwrite a note");
assert.throws(() => saveNote({ block: { path: A, section: "answers", n: 1 }, fp: "000000000000", prev: n1.hash, decision: "keep" }), /changed in the posting/);
assert.throws(() => saveNote({ block: { path: "profile/answers.md", section: "answers", n: 1 }, fp: b1.fp, prev: "" }), /postings/);
// The repeat of the question gets its own note.
const b4 = blk(`${A}#a4`);
saveNote({ block: { path: A, section: "answers", n: 4 }, fp: b4.fp, prev: "", decision: "keep" });
assert.equal(readFileSync(join(root, A), "utf8"), before, "saving notes leaves the posting byte-identical");
// Hand-edit an answer: its note goes stale and stays in the file, attached to nothing.
writeFileSync(join(root, A), before.replace("I build tools.", "I build better tools."));
w = collect({ mode: "paths", paths: [A] });
assert.equal(w.notes.find((n) => n.reason.startsWith("Opens"))!.state, "changed");
assert.ok(!w.notes.some((n) => n.block === `${A}#a1`), "a stale note is not attached to the new text");
assert.equal(w.notes.find((n) => n.decision === "keep")!.block, `${A}#a4`);
// Clearing the last field removes the entry.
const n4 = w.notes.find((n) => n.decision === "keep")!;
assert.equal(saveNote({ block: { path: A, section: "answers", n: 4 }, fp: b4.fp, prev: n4.hash, decision: null }).note, null);
w = collect({ mode: "paths", paths: [A] });
assert.equal(w.notes.length, 1);
// A note file someone broke by hand is reported, and saving stops.
writeFileSync(join(root, REVIEW_FILE), readFileSync(join(root, REVIEW_FILE), "utf8") + "\n### not an entry\n");
assert.match(collect({ mode: "paths", paths: [A] }).file.error ?? "", /does not parse/);
assert.throws(() => saveNote({ block: { path: A, section: "answers", n: 2 }, fp: blk(`${A}#a2`).fp, prev: "", decision: "keep" }), /does not parse/);

console.log(`writing checks passed (${root})`);
