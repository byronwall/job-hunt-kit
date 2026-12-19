// Groups of texts that say the same thing. The meaning comes from a local embedding model
// (lib/embed.ts, server only); this file holds the grouping, which works on any unit vectors, plus two
// plain-text helpers: the words a group shares (TF-IDF) and the sentences repeated word for word.

export type Doc = { id: string; text: string; drop?: string }; // drop: words to ignore, such as the company name

const STOP = new Set(
  (
    "a an the and or but if then than so as of at by for from in into on onto to with without about over under " +
    "is are was were be been being am do does did done have has had having can could will would shall should may might must " +
    "i me my mine we us our ours you your yours he him his she her it its they them their this that these those there here " +
    "not no yes all any each some such own same just also very more most much many other only too again further once " +
    "up down out off what which who whom whose when where while please e g etc eg ie via per one two"
  ).split(" "),
);
// Words that ask the same thing in application questions.
const SAME: Record<string, string> = {
  interested: "interest",
  interesting: "interest",
  interests: "interest",
  additional: "else",
  excite: "interest",
  excited: "interest",
  exciting: "interest",
  excites: "interest",
  appeal: "interest",
  appeals: "interest",
  drawn: "interest",
  attract: "interest",
  attracts: "interest",
  motivate: "interest",
  motivates: "interest",
  motivated: "interest",
  want: "interest",
  position: "role",
  job: "role",
  opportunity: "role",
  describe: "tell",
  share: "tell",
  explain: "tell",
  walk: "tell",
  example: "time",
  situation: "time",
  instance: "time",
  github: "link",
  portfolio: "link",
  website: "link",
  url: "link",
  links: "link",
};

function stem(w: string): string {
  if (SAME[w]) return SAME[w];
  if (w.length > 5 && w.endsWith("ies")) return w.slice(0, -3) + "y";
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 4 && w.endsWith("es") && !w.endsWith("ses")) return w.slice(0, -1);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " link ")
    .replace(/[’']/g, "")
    .split(/[^\p{L}\p{N}%]+/u)
    .filter(Boolean);

// Stems and stem pairs; `seen` counts the words behind each stem, so labels can show a real word.
function terms(d: Doc, seen: Map<string, Map<string, number>>): string[] {
  const drop = new Set(words(d.drop ?? ""));
  const raw = words(d.text).filter((w) => !STOP.has(w) && !drop.has(w) && !/^\d{1,2}$/.test(w));
  const toks = raw.map((w) => {
    const t = stem(w);
    const m = seen.get(t) ?? seen.set(t, new Map()).get(t)!;
    m.set(w, (m.get(w) ?? 0) + 1);
    return t;
  });
  const out = [...toks];
  for (let i = 1; i < toks.length; i++) out.push(`${toks[i - 1]} ${toks[i]}`);
  return out;
}

// One unit vector per text: term ids ascending and their weights. Weights are (1 + log tf) * idf over
// the texts given, so a word every text uses counts for little and a rare shared word counts for a lot.
export type Vec = { ids: Int32Array; w: Float64Array };
export function vectors(docs: Doc[]): { vecs: Map<string, Vec>; names: string[] } {
  const seen = new Map<string, Map<string, number>>();
  const tf = docs.map((d) => {
    const m = new Map<string, number>();
    for (const t of terms(d, seen)) m.set(t, (m.get(t) ?? 0) + 1);
    return m;
  });
  const df = new Map<string, number>();
  for (const m of tf) for (const t of m.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  // A term only one text has cannot match anything; leave it out so lengths compare shared words.
  const stems = [...df].filter(([, c]) => c > 1).map(([t]) => t);
  const idOf = new Map(stems.map((t, i) => [t, i]));
  // Each stem's most common word ("reports" and "report" show as "report"); pairs keep their stems.
  const names = stems.map((t) => (seen.has(t) ? [...seen.get(t)!].sort((a, b) => b[1] - a[1])[0][0] : t));
  const n = docs.length;
  const vecs = new Map<string, Vec>();
  docs.forEach((d, i) => {
    const pairs: [number, number][] = [];
    let len = 0;
    for (const [t, c] of tf[i]) {
      const id = idOf.get(t);
      if (id === undefined) continue;
      const w = (1 + Math.log(c)) * Math.log(1 + n / df.get(t)!);
      pairs.push([id, w]);
      len += w * w;
    }
    pairs.sort((a, b) => a[0] - b[0]);
    len = Math.sqrt(len) || 1;
    vecs.set(d.id, { ids: Int32Array.from(pairs, (p) => p[0]), w: Float64Array.from(pairs, (p) => p[1] / len) });
  });
  return { vecs, names };
}

// The text the model reads: no greeting or sign-off line, and the company's own name becomes "the
// company", so "Why Acme?" and "Why Beta?" read the same and answers do not group by whom they went to.
const FRAME = /^(hi|hello|dear)\b.*,$|^(thanks|thank you|best|sincerely),?$|^byron wall$/i;
export function scrub(d: Doc): string {
  let t = d.text.split(SENTENCE).filter((x) => !FRAME.test(x.trim())).join(" ") || d.text;
  for (const w of (d.drop ?? "").split(/\s+/).filter((w) => w.length > 2))
    t = t.replace(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), "the company");
  return t;
}

// The words that carry a group: the heaviest single words in the sum of its members' TF-IDF vectors.
export function topTerms(vec: { vecs: Map<string, Vec>; names: string[] }, ids: string[], k = 4): string[] {
  const sum = new Map<number, number>();
  for (const id of ids) {
    const v = vec.vecs.get(id);
    v?.ids.forEach((t, m) => sum.set(t, (sum.get(t) ?? 0) + v.w[m]));
  }
  return [...sum].map(([t, w]) => [vec.names[t], w] as const).filter(([t]) => !t.includes(" ")).sort((x, y) => y[1] - x[1]).slice(0, k).map(([t]) => t);
}

// A way to compare texts: one vector per text, its similarity and its average, and the bars to clear.
export type Space<V> = { vs: V[]; dot: (a: V, b: V) => number; mean: (vs: V[]) => V; min: number; merge: number };

const dense = (a: Float32Array, b: Float32Array) => {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
};
// Model vectors (unit length) from lib/embed.ts.
export function denseSpace(vs: Float32Array[], min: number, merge: number): Space<Float32Array> {
  const mean = (xs: Float32Array[]) => {
    const c = new Float32Array(xs[0].length);
    for (const v of xs) for (let i = 0; i < c.length; i++) c[i] += v[i];
    const len = Math.sqrt(dense(c, c)) || 1;
    for (let i = 0; i < c.length; i++) c[i] /= len;
    return c;
  };
  return { vs, dot: dense, mean, min, merge };
}
// TF-IDF vectors from vectors() above: shared specific words.
export function wordSpace(vs: Vec[], min: number, merge: number): Space<Vec> {
  const dot = (a: Vec, b: Vec) => {
    let d = 0;
    for (let i = 0, j = 0; i < a.ids.length && j < b.ids.length; ) {
      if (a.ids[i] === b.ids[j]) d += a.w[i++] * b.w[j++];
      else if (a.ids[i] < b.ids[j]) i++;
      else j++;
    }
    return d;
  };
  const mean = (xs: Vec[]): Vec => {
    const m = new Map<number, number>();
    for (const v of xs) v.ids.forEach((id, k) => m.set(id, (m.get(id) ?? 0) + v.w[k]));
    const pairs = [...m].sort((a, b) => a[0] - b[0]);
    const len = Math.sqrt(pairs.reduce((t, p) => t + p[1] * p[1], 0)) || 1;
    return { ids: Int32Array.from(pairs, (p) => p[0]), w: Float64Array.from(pairs, (p) => p[1] / len) };
  };
  return { vs, dot, mean, min, merge };
}

// Tight groups. Two texts are close when they clear `min` in every space given (for answers: the same
// meaning and the same specific words). The text with the most close neighbors leads a group of those
// neighbors, then the next free text does the same; every member is close to its leader, so groups do
// not chain. Then the closest pair of groups merges while their averages clear `merge` in every space,
// so one story told two ways lands in one group. Texts with no close neighbor stay out. Groups come
// largest first; ids keep the order given.
export function group(ids: string[], spaces: Space<any>[]): { key: string; ids: string[] }[] {
  const n = ids.length;
  const near: number[][] = ids.map(() => []);
  const score = new Float64Array(n);
  const close = (i: number, j: number) => {
    let total = 0;
    for (const sp of spaces) {
      const s = sp.dot(sp.vs[i], sp.vs[j]);
      if (s < sp.min) return -1;
      total += s;
    }
    return total;
  };
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const s = close(i, j);
      if (s < 0) continue;
      near[i].push(j);
      near[j].push(i);
      score[i] += s;
      score[j] += s;
    }
  const order = ids.map((_, i) => i).sort((x, y) => near[y].length - near[x].length || score[y] - score[x]);
  const taken = new Uint8Array(n);
  type G = { lead: number; members: number[]; c: unknown[] };
  const centroids = (members: number[]) => spaces.map((sp) => sp.mean(members.map((j) => sp.vs[j])));
  const groups: G[] = [];
  for (const i of order) {
    if (taken[i]) continue;
    const members = [i, ...near[i].filter((j) => !taken[j])];
    if (members.length < 2) continue;
    for (const j of members) taken[j] = 1;
    groups.push({ lead: i, members, c: centroids(members) });
  }
  // Merge score: the lowest margin over the spaces' merge bars, so a pair merges only if every space agrees.
  const pairScore = (a: G, b: G) => Math.min(...spaces.map((sp, k) => sp.dot(a.c[k], b.c[k]) - sp.merge));
  const sim = groups.map((g) => groups.map((h) => (g === h ? -1 : pairScore(g, h))));
  const alive = groups.map(() => true);
  for (;;) {
    let best = 0;
    let pair: [number, number] | null = null;
    for (let a = 0; a < groups.length; a++)
      if (alive[a]) for (let b = a + 1; b < groups.length; b++) if (alive[b] && sim[a][b] >= best) [best, pair] = [sim[a][b], [a, b]];
    if (!pair) break;
    const [a, b] = pair;
    const members = [...groups[a].members, ...groups[b].members];
    groups[a] = { lead: groups[groups[a].members.length >= groups[b].members.length ? a : b].lead, members, c: centroids(members) };
    alive[b] = false;
    for (let o = 0; o < groups.length; o++) if (alive[o] && o !== a) sim[a][o] = sim[o][a] = pairScore(groups[a], groups[o]);
  }
  return groups
    .filter((_, k) => alive[k])
    .map((g) => ({ key: ids[g.lead], ids: g.members.sort((x, y) => x - y).map((j) => ids[j]) }))
    .sort((x, y) => y.ids.length - x.ids.length);
}

// Sentences said word for word in two or more texts, most-shared first. Case, punctuation and each
// text's `drop` words (its company) are ignored, so "at Acme" and "at Beta" match. Very short
// sentences ("Thanks,") are left out.
export type Repeat = { key: string; text: string; ids: string[] };
export const SENTENCE = /(?<=[.!?])\s+|\n+/;
export function sentenceKey(s: string, drop = ""): string {
  let t = s.toLowerCase();
  for (const w of drop.toLowerCase().split(/\s+/).filter((w) => w.length > 2)) t = t.split(w).join(" ");
  t = t.replace(/[^\p{L}\p{N}%]+/gu, " ").trim();
  return t.length < 24 ? "" : t;
}
export function repeats(docs: Doc[]): Repeat[] {
  const m = new Map<string, Repeat>();
  for (const d of docs)
    for (const s of d.text.split(SENTENCE)) {
      const key = sentenceKey(s, d.drop);
      if (!key) continue;
      const r = m.get(key) ?? m.set(key, { key, text: s.trim(), ids: [] }).get(key)!;
      if (!r.ids.includes(d.id)) r.ids.push(d.id);
    }
  return [...m.values()].filter((r) => r.ids.length > 1).sort((a, b) => b.ids.length - a.ids.length);
}
