import { batch, createMemo, createResource, createRoot, createSignal } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import type { DocView, Hit, Index, Item } from "./types.ts";

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `Server returned ${res.status}`);
  return res.json() as Promise<T>;
}

// One shared index for every page. Refetch when the window regains focus, so agent edits show up.
// Pages read `latest`: it suspends only on the first load. A refetch keeps the old index on
// screen until the new one arrives, so the top <Suspense> never swaps the page for its fallback.
// The new index is reconciled into a store, so unchanged rows keep their objects and their DOM
// (scroll, focus, open popovers, the open doc).
const KEYS: Partial<Record<keyof Index, string>> = { items: "path", queue: "slug" };
// The paths in the last "jh:files" event. A new Set each time, so readers rerun.
export const [changed, setChanged] = createSignal(new Set<string>());
export const store = createRoot(() => {
  const [res, { refetch }] = createResource(() => getJson<Index>("/api/store"), {
    storage: (init) => {
      const [s, set] = createStore<{ v?: Index }>({ v: init });
      const put = (next: any) => {
        const v: Index | undefined = typeof next === "function" ? next(s.v) : next;
        if (!s.v || !v) set("v", v);
        else batch(() => (Object.keys(v) as (keyof Index)[]).forEach((k) => set("v", k as any, reconcile(v[k] as any, { key: KEYS[k] ?? "id" }))));
        return s.v;
      };
      return [() => s.v, put as any];
    },
  });
  if (typeof window !== "undefined") window.addEventListener("focus", () => refetch());
  // Live updates: the dev server sends "jh:files" over its WebSocket when a Markdown file changes
  // (see app.config.ts). Refetch the index in place and tell open docs which paths changed.
  import.meta.hot?.on("jh:files", (paths: string[]) => {
    setChanged(new Set(paths));
    refetch();
  });
  const index = Object.defineProperty(() => res.latest, "error", { get: () => res.error }) as (() => Index | undefined) & { error: unknown };
  // Lookups built in one pass per index change. Each read through the store proxy costs about 40x
  // a plain read, so a page that filters all items per row (once per run, per company) took 1s.
  const lookup = createMemo(() => {
    const byPath = new Map<string, Item>();
    const byKind = new Map<string, Item[]>();
    const company = new Map<string, Item>();
    const byRun = new Map<string, Item[]>();
    for (const i of index()?.items ?? []) {
      byPath.set(i.path, i);
      const k = i.kind;
      (byKind.get(k) ?? byKind.set(k, []).get(k)!).push(i);
      if (k === "company") company.set(i.slug, i);
      if (k !== "research") for (const r of i.research) (byRun.get(r) ?? byRun.set(r, []).get(r)!).push(i);
    }
    return { byPath, byKind, company, byRun };
  });
  return { index, refetch, lookup };
});

// Status changes show at once; the file write and refetch follow.
const [overrides, setOverrides] = createSignal<Record<string, string>>({});
export const statusOf = (i: { path: string; status: string }) => overrides()[i.path] ?? i.status;

export async function postStatus(path: string, status: string, why?: string) {
  const prev = overrides()[path];
  setOverrides((o) => ({ ...o, [path]: status }));
  const res = await fetch("/api/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path, status, why }) });
  if (!res.ok) {
    setOverrides((o) => ({ ...o, [path]: prev }));
    throw new Error((await res.json()).error ?? `Status write failed (${res.status})`);
  }
  store.refetch();
}

export async function postClaim(body: { path: string; id: string; status?: string; question?: string; answer?: string }) {
  const res = await fetch("/api/claim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json()).error ?? `Save failed (${res.status})`);
  await store.refetch();
}

// A note on a posting or company, or "applied" with the resume sent.
export async function postLog(body: { path: string; text?: string; apply?: { resume?: string; date?: string; note?: string } }) {
  const res = await fetch("/api/log", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error((await res.json()).error ?? `Save failed (${res.status})`);
  await store.refetch();
}

export const today = () => new Date().toLocaleDateString("en-CA");

export const getDoc = (path: string) => getJson<DocView>(`/api/doc?path=${encodeURIComponent(path)}`);
export type Draft = { rows: { requirement: string; status: string; claims: string[]; score: number }[]; lines: number };
export const getDraft = (path: string, run = false) => getJson<{ draft: Draft | null }>(`/api/evidence?path=${encodeURIComponent(path)}${run ? "&run=1" : ""}`);
export const getSearch = (q: string, type = "") => getJson<Hit[]>(`/api/search?q=${encodeURIComponent(q)}&type=${type}`);

export async function postToday(body: { path: string; line: number; done?: boolean; answer?: string }) {
  const res = await fetch("/api/today", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`Save failed (${res.status})`);
  await store.refetch();
}

export const FIT_ORDER: Record<string, number> = { strong: 0, maybe: 1, unchecked: 2, unknown: 2, "": 3, poor: 4 };

export async function copyText(text: string, el?: HTMLElement) {
  await navigator.clipboard.writeText(text);
  if (el) flashCopied(el);
}

// The clipboard takes the promise, so the click still counts as the user's action while the image is drawn.
export async function copyPng(png: Promise<Blob>, el: HTMLElement) {
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
  flashCopied(el);
}

function flashCopied(el: HTMLElement) {
  el.classList.remove("copied");
  void el.offsetWidth;
  el.classList.add("copied");
}

export const fmtDate = (d: string) => {
  if (!/^\d{4}-\d{2}-\d{2}/.test(d)) return d;
  return new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};

// Shared lookups over the index (see `lookup` in the store).
export const byPath = (p?: string) => (p ? store.lookup().byPath.get(p) : undefined);
export const ofKind = (k: Item["kind"]) => store.lookup().byKind.get(k) ?? [];
export const companyOf = (slug?: string) => (slug ? store.lookup().company.get(slug) : undefined);
export const inRun = (run: string) => store.lookup().byRun.get(run) ?? [];

// Days since the user last applied to another posting at this company, or null. Lists show it so the user can
// space out applications to one company instead of sending several at once.
export function appliedHereDays(company: string | undefined, self: string): number | null {
  if (!company) return null;
  const dates = ofKind("posting")
    .filter((i) => i.company === company && i.path !== self && i.applied)
    .map((i) => i.applied!)
    .sort();
  const last = dates.at(-1);
  return last ? Math.round((Date.parse(today()) - Date.parse(last)) / 864e5) : null;
}
