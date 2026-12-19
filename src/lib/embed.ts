// Server only. Local text embeddings for grouping similar writing: Xenova/bge-small-en-v1.5 (384 dims,
// 8-bit), the model x-bookmarks uses. It runs on this machine through transformers.js; the model file
// is downloaded once into node_modules. Vectors are cached in ~/.cache/job-hunt-kit by a hash of each
// text, outside both repositories, so a restart only embeds new text.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { denseSpace, group, scrub, topTerms, vectors, wordSpace } from "./similar.ts";

const MODEL = "Xenova/bge-small-en-v1.5";
const DIR = join(homedir(), ".cache", "job-hunt-kit");
const CACHE = join(DIR, "embeddings-bge-small.json");
const MAX_CHARS = 2000; // about the model's 512-token limit

type Extractor = (texts: string[], opts: object) => Promise<{ tolist(): number[][] }>;
let extractor: Promise<Extractor> | undefined;
let cache: Record<string, string> | undefined; // text hash -> base64 Float32Array

const model = () =>
  (extractor ??= import("@huggingface/transformers").then(({ pipeline }) => pipeline("feature-extraction", MODEL, { dtype: "q8" }) as unknown as Promise<Extractor>));
const hash = (s: string) => createHash("sha1").update(`${MODEL}\u0000${s}`).digest("hex").slice(0, 20);
const fromB64 = (s: string) => {
  // Buffer.from can return a view into a shared pool, so copy only its own bytes.
  const b = Buffer.from(s, "base64");
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};

// One unit vector per text, in order. Cached texts cost nothing; new ones run in batches of 16.
export async function embed(texts: string[]): Promise<Float32Array[]> {
  cache ??= existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
  const c = cache!;
  const keys = texts.map((t) => hash(t.slice(0, MAX_CHARS)));
  const todo = keys.flatMap((k, i) => (c[k] || keys.indexOf(k) < i ? [] : [i])); // uncached, first copy of each
  if (todo.length) {
    const ex = await model();
    for (let i = 0; i < todo.length; i += 16) {
      const batch = todo.slice(i, i + 16);
      const out = (await ex(batch.map((j) => texts[j].slice(0, MAX_CHARS)), { pooling: "cls", normalize: true })).tolist();
      batch.forEach((j, k) => (c[keys[j]] = Buffer.from(Float32Array.from(out[k]).buffer).toString("base64")));
    }
    mkdirSync(DIR, { recursive: true });
    writeFileSync(CACHE, JSON.stringify(c));
  }
  return keys.map((k) => fromB64(c[k]));
}

// Groups of similar questions or answers. Questions group by meaning alone. Answers must also share
// specific words: the model rates most cover letters as close, and the words keep one story told many
// ways apart from letters that only sound alike. Bars tuned on 829 saved answers (December 2026).
export type Item = { id: string; text: string; company: string; role: string };
export async function similar(mode: "question" | "answer", items: Item[]) {
  const vs = await embed(items.map((x) => scrub({ id: x.id, text: x.text, drop: x.company })));
  const words = vectors(items.map((x) => ({ id: x.id, text: x.text, drop: `${x.company} ${x.role}` })));
  const ids = items.map((x) => x.id);
  const spaces =
    mode === "question"
      ? [denseSpace(vs, 0.88, 0.85)]
      : [denseSpace(vs, 0.85, 0.88), wordSpace(ids.map((id) => words.vecs.get(id)!), 0.25, 0.4)];
  return group(ids, spaces).map((g) => ({ ...g, terms: topTerms(words, g.ids) }));
}
