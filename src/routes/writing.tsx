// Recent writing: compare the answers saved across applications and keep review notes apart from them.
// Reads /api/writing; notes go to data/writing-review.md. Nothing here changes a posting.
import { A, useSearchParams } from "@solidjs/router";
import { createEffect, createMemo, createResource, createSignal, For, on, onCleanup, onMount, Show } from "solid-js";
import { ClaimRef } from "../components/ClaimPop.tsx";
import { postingHref } from "../components/Application.tsx";
import { showError } from "../components/Toast.tsx";
import { CopyButton, Hit } from "../components/ui.tsx";
import { byPath, fmtDate, statusOf, store } from "../lib/client.ts";
import type { Block, Decision, Kind, Note, WritingView } from "../lib/writing.ts";
import "../components/writing.css";

const PROSE: Kind[] = ["letter", "email", "written", "uncertain"];
const KIND_LABEL: Record<Kind, string> = {
  letter: "Letter",
  email: "Email body",
  written: "Written answer",
  uncertain: "Uncertain",
  contact: "Contact",
  links: "Links",
  pay: "Pay",
  eligibility: "Location and authorization",
  survey: "Self-identification",
  consent: "Consent",
  attachment: "File",
  history: "Employment or education",
  source: "Referral source",
  skills: "Skills",
  logistics: "Timing",
  screening: "Choice",
  challenge: "Anti-bot check",
};
const DEC_LABEL: Record<Decision, string> = { keep: "Keep", revise: "Revise next time", check: "Check facts" };
const DEC_TONE: Record<Decision, string> = { keep: "good", revise: "warn", check: "bad" };
const TYPES = [
  ["writing", "Writing"],
  ["letter", "Letters"],
  ["email", "Emails"],
  ["written", "Answers"],
  ["uncertain", "Uncertain"],
  ["all", "All answers"],
] as const;
const DECS = [
  ["any", "Any"],
  ["open", "Unreviewed"],
  ["keep", "Keep"],
  ["revise", "Revise"],
  ["check", "Check facts"],
] as const;
const PATHS_KEY = "jh.writing.paths";

async function call<T>(body: unknown): Promise<T> {
  const res = await fetch("/api/writing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({ error: `Server returned ${res.status}` }));
  if (!res.ok) throw new Error(out.error ?? `Server returned ${res.status}`);
  return out as T;
}

const words = (s: string, n: number) => s.replace(/\s+/g, " ").trim().split(" ").slice(0, n).join(" ");
// The first three words, so "I want to …" answers group together.
const opening = (s: string) => words(s.toLowerCase().replace(/[^\p{L}\p{N}\s'’]/gu, " ").replace(/’/g, "'"), 3);
const IDS = /\b[A-Z][A-Z0-9]*-\d+\b/g;
// Questions that ask the same thing in different words share a family; the rest group by their own text.
function family(q: string): string {
  const s = q.toLowerCase();
  if (/cover letter/.test(s)) return "Cover letter";
  if (/email body/.test(s)) return "Application email";
  if (/^why\b|why (do|are) you|why join|interest(ed)? in|your interest/.test(s)) return "Why this company";
  if (/anything else|additional information|elaborate|want us to know/.test(s)) return "Anything else";
  if (/open.?source|\blinks?\b|github/.test(s)) return "Open source and links";
  if (/describe a time|accomplishment|shipped|bullets|exceptional|match for|in your own words/.test(s)) return "Evidence of work";
  return q.replace(/\s+/g, " ").trim();
}

type Row = Block & { company: string; role: string; status: string; applied: string; note?: Note; stale: Note[]; included: boolean };

export default function Writing() {
  const [params, setParams] = useSearchParams();
  const p = (k: string, d = "") => ((params[k] as string) ?? d) || d;
  // Scope: the newest record date (default), a date range, or a list of posting paths (kept in this browser).
  const [pathsText, setPathsText] = createSignal("");
  onMount(() => setPathsText(localStorage.getItem(PATHS_KEY) ?? ""));
  const scopeReq = createMemo(() => {
    const mode = p("scope", "newest");
    if (mode === "range" && p("from") && p("to")) return { mode: "date", from: p("from"), to: p("to") };
    if (mode === "paths") return { mode: "paths", paths: pathsText().split(/[\s,]+/).filter(Boolean) };
    return undefined;
  });
  const [view, { refetch, mutate }] = createResource(
    () => JSON.stringify(scopeReq() ?? null),
    (k) => call<WritingView>({ op: "list", scope: JSON.parse(k) }),
  );
  // Reload on focus, as the rest of the app does, so agent edits show.
  onMount(() => {
    const f = () => refetch();
    window.addEventListener("focus", f);
    onCleanup(() => window.removeEventListener("focus", f));
  });
  const v = () => view.latest;
  const claimIds = createMemo(() => new Set([...(store.index()?.claims ?? []), ...(store.index()?.profile ?? [])].map((c) => c.id)));

  const rows = createMemo<Row[]>(() => {
    const data = v();
    if (!data) return [];
    const byBlock = new Map<string, Note>();
    const stale = new Map<string, Note[]>();
    for (const n of data.notes) {
      if (n.state === "current" && n.block) byBlock.set(n.block, n);
      else if (n.state) {
        const k = `${n.path}|${n.section}|${n.question}`;
        stale.set(k, [...(stale.get(k) ?? []), n]);
      }
    }
    return data.blocks.map((b) => {
      const it = byPath(b.path);
      const note = byBlock.get(b.id);
      return {
        ...b,
        company: it?.companyName ?? b.path.split("/")[1],
        role: it?.title ?? b.path.split("/").pop()!.replace(/\.md$/, ""),
        status: it ? statusOf(it) : "",
        applied: it?.applied ?? "",
        note,
        stale: stale.get(`${b.path}|${b.section}|${b.question}`) ?? [],
        included: note?.include === "yes" || (note?.include !== "no" && PROSE.includes(b.kind)),
      };
    });
  });

  // Filters. Each facet counts rows that pass the other facets.
  const type = () => p("type", "writing");
  const sec = () => p("sec", "all");
  const dec = () => p("dec", "any");
  const q = () => p("q");
  const group = () => p("group", "none");
  const passType = (r: Row, t = type()) => (t === "all" ? true : t === "writing" ? r.included : r.included && r.kind === t);
  const passSec = (r: Row, s = sec()) => s === "all" || r.section === s;
  const passDec = (r: Row, d = dec()) => d === "any" || (d === "open" ? !r.note?.decision : r.note?.decision === d);
  const passQ = (r: Row) => {
    const s = q().trim().toLowerCase();
    return !s || `${r.company} ${r.role} ${r.question}`.toLowerCase().includes(s);
  };
  const shown = createMemo(() => {
    const list = rows().filter((r) => passType(r) && passSec(r) && passDec(r) && passQ(r));
    if (group() === "none") return list;
    const key = group() === "question" ? (r: Row) => family(r.question) : (r: Row) => opening(r.answer);
    const size = new Map<string, number>();
    for (const r of list) size.set(key(r), (size.get(key(r)) ?? 0) + 1);
    // Repeated groups first, largest first; one-offs after. The sort is stable, so file order holds inside a group.
    const rank = (r: Row) => (size.get(key(r))! > 1 ? size.get(key(r))! : 0);
    return [...list].sort((a, b) => rank(b) - rank(a) || (rank(a) ? key(a).localeCompare(key(b)) : 0));
  });
  // A group of one is not a pattern: one-offs share a single "Other" group at the end.
  const keyOf = (r: Row) => (group() === "question" ? family(r.question) : group() === "opening" ? opening(r.answer) : "");
  const keySize = createMemo(() => {
    const m = new Map<string, number>();
    for (const r of shown()) m.set(keyOf(r), (m.get(keyOf(r)) ?? 0) + 1);
    return m;
  });
  const OTHER = "\u0000other";
  const groupOf = (r: Row) => (keySize().get(keyOf(r))! > 1 ? keyOf(r) : OTHER);
  const groupSize = createMemo(() => {
    const m = new Map<string, number>();
    for (const r of shown()) m.set(groupOf(r), (m.get(groupOf(r)) ?? 0) + 1);
    return m;
  });
  const groupLabel = (g: string) => (g === OTHER ? (group() === "opening" ? "Unique openings" : "Other questions") : group() === "opening" ? `“${g}…”` : g);
  const count = (f: (r: Row) => boolean) => rows().filter(f).length;
  const filtered = () => type() !== "writing" || sec() !== "all" || dec() !== "any" || !!q() || group() !== "none";
  const reset = () => setParams({ type: undefined, sec: undefined, dec: undefined, q: undefined, group: undefined });

  // Progress: decisions on the writing in scope.
  const writing = createMemo(() => rows().filter((r) => r.included));
  const done = () => writing().filter((r) => r.note?.decision).length;

  // Selection, pinning and keyboard moves. The list keeps its scroll; narrow screens restore it on Back.
  const selId = () => p("sel");
  const sel = createMemo(() => rows().find((r) => r.id === selId()));
  const pin = createMemo(() => rows().find((r) => r.id === p("pin")));
  const go = (id?: string) => setParams({ sel: id, view: undefined });
  createEffect(on(shown, (list) => !selId() && list.length && p("view") !== "handoff" && setParams({ sel: list[0].id }, { replace: true })));
  let listEl!: HTMLDivElement;
  let listTop = 0;
  const [narrowOpen, setNarrowOpen] = createSignal(false);
  const openRow = (id: string) => {
    listTop = listEl.scrollTop;
    go(id);
    setNarrowOpen(true);
  };
  const back = () => {
    setNarrowOpen(false);
    queueMicrotask(() => {
      listEl.scrollTop = listTop;
      document.getElementById(`wr-${selId()}`)?.focus({ preventScroll: true });
    });
  };
  const move = (d: number) => {
    const list = shown();
    const i = list.findIndex((r) => r.id === selId());
    const next = list[Math.max(0, Math.min(list.length - 1, i + d))];
    if (next) {
      go(next.id);
      queueMicrotask(() => document.getElementById(`wr-${next.id}`)?.scrollIntoView({ block: "nearest" }));
    }
  };
  const nextOpen = () => {
    const list = shown();
    const i = list.findIndex((r) => r.id === selId());
    const after = [...list.slice(i + 1), ...list.slice(0, Math.max(0, i))].find((r) => r.included && !r.note?.decision);
    if (after) {
      go(after.id);
      queueMicrotask(() => document.getElementById(`wr-${after.id}`)?.scrollIntoView({ block: "nearest" }));
    }
  };
  const togglePin = () => setParams({ pin: p("pin") === selId() ? undefined : selId() });
  let search!: HTMLInputElement;
  const [decide, setDecide] = createSignal<((d: Decision) => void) | null>(null);
  onMount(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || t.closest?.("input, textarea, select, [contenteditable]")) return;
      if (e.key === "j" || e.key === "ArrowDown") move(1);
      else if (e.key === "k" || e.key === "ArrowUp") move(-1);
      else if (e.key === "p") togglePin();
      else if (e.key === "n") nextOpen();
      else if (e.key === "/") search.focus();
      else if (e.key === "Escape" && narrowOpen()) back();
      else if (["1", "2", "3"].includes(e.key) && decide()) decide()!(["keep", "revise", "check"][Number(e.key) - 1] as Decision);
      else return;
      e.preventDefault();
    };
    document.addEventListener("keydown", key);
    onCleanup(() => document.removeEventListener("keydown", key));
  });

  // Saves change the one note in place, so the list keeps its order and position.
  const putNote = (r: Row, note: Note | null, hash: string) => {
    const data = v();
    if (!data) return;
    const notes = data.notes.filter((n) => !(n.state === "current" && n.block === r.id));
    mutate({ ...data, notes: note ? [...notes, note] : notes, file: { ...data.file, hash } });
  };

  const scopeLabel = () => {
    const s = v()?.scope;
    if (!s) return "";
    if (s.mode === "paths") return `${s.paths.length} listed paths`;
    return s.from === s.to ? `${fmtDate(s.from)}${p("scope", "newest") === "newest" ? " · newest" : ""}` : `${fmtDate(s.from)} – ${fmtDate(s.to)}`;
  };
  const r = () => v()?.report;
  const staleNotes = () => (v()?.notes ?? []).filter((n) => n.state && n.state !== "current");

  return (
    <div class="wr-wrap">
    <div class="split wr" classList={{ "wr-open": narrowOpen() }}>
      <section class="list-pane wr-list" ref={listEl}>
        <div class="list-head wr-head">
          <h2>Writing</h2>
          <span class="wr-prog" title={`${done()} of ${writing().length} pieces of writing have a decision`}>
            <span class="wr-bar">
              <span style={{ width: `${writing().length ? (100 * done()) / writing().length : 0}%` }} />
            </span>
            <span class="num small">
              {done()}/{writing().length} reviewed
            </span>
          </span>
          <button class="btn btn-sm" classList={{ on: p("view") === "handoff" }} onClick={() => setParams({ view: p("view") === "handoff" ? undefined : "handoff" })}>
            Handoff
          </button>
        </div>
        <ScopeBar
          mode={p("scope", "newest")}
          from={p("from", v()?.newest ?? "")}
          to={p("to", v()?.newest ?? "")}
          paths={pathsText()}
          setMode={(m) => setParams({ scope: m === "newest" ? undefined : m, sel: undefined, ...(m === "range" && !p("from") && v() ? { from: v()!.newest, to: v()!.newest } : {}) })}
          setRange={(from, to) => setParams({ scope: "range", from, to, sel: undefined })}
          setPaths={(t) => {
            localStorage.setItem(PATHS_KEY, t);
            setPathsText(t);
            setParams({ scope: "paths", sel: undefined });
          }}
        />
        <Show when={r()}>
          {(rep) => (
            <div class="wr-scope small">
              <span>
                <strong>{scopeLabel()}</strong> · {rep().postings} postings · {rep().withAnswers} with recorded answers · {rep().blocks} blocks
                {rep().drafts ? ` · ${rep().drafts} drafts` : " · 0 drafts"}
              </span>
              <Show when={rep().empty.length || rep().undated || rep().unreadable.length || rep().rejected.length || rep().missing.length || rep().gaps.length || staleNotes().length || v()?.file.error}>
                <details class="wr-issues">
                  <summary class="muted">
                    {[
                      rep().empty.length && `${rep().empty.length} empty`,
                      rep().undated && `${rep().undated} undated`,
                      rep().unreadable.length && `${rep().unreadable.length} unreadable`,
                      rep().rejected.length && `${rep().rejected.length} rejected`,
                      rep().missing.length && `${rep().missing.length} not found`,
                      rep().gaps.length && `${rep().gaps.length} parse gaps`,
                      staleNotes().length && `${staleNotes().length} stale notes`,
                      v()?.file.error && "review file error",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </summary>
                  <ul class="wr-issue-list">
                    <Show when={v()?.file.error}>
                      <li class="bad">
                        {v()!.file.path}: {v()!.file.error}. Saving is off until it is fixed.
                      </li>
                    </Show>
                    <For each={rep().empty}>{(x) => <li>No answers: <A href={postingHref(x)}>{x}</A></li>}</For>
                    <For each={rep().unreadable}>{(x) => <li class="bad">Unreadable: {x.path} ({x.error})</li>}</For>
                    <For each={rep().rejected}>{(x) => <li class="bad">Rejected, not under postings/: {x}</li>}</For>
                    <For each={rep().missing}>{(x) => <li class="bad">Not found: {x}</li>}</For>
                    <For each={rep().gaps}>{(x) => <li>{x.path}: {x.issue}</li>}</For>
                    <Show when={rep().undated}>
                      <li>{rep().undated} blocks have no date. They stay in the list, marked "no date".</li>
                    </Show>
                    <Show when={staleNotes().length}>
                      <li>
                        <button class="text-btn" onClick={() => setParams({ view: "stale" })}>
                          {staleNotes().length} notes no longer match their block
                        </button>
                      </li>
                    </Show>
                  </ul>
                </details>
              </Show>
            </div>
          )}
        </Show>
        <div class="wr-filters">
          <input
            ref={search}
            class="filter-input"
            placeholder="Search company, role, question  /"
            value={q()}
            onInput={(e) => setParams({ q: e.currentTarget.value || undefined }, { replace: true })}
          />
          <div class="seg-group" role="group" aria-label="Writing type">
            <For each={TYPES}>
              {([k, label]) => (
                <button class="seg" classList={{ on: type() === k }} aria-pressed={type() === k} onClick={() => setParams({ type: k === "writing" ? undefined : k })}>
                  {label} <span class="num muted">{count((x) => passType(x, k) && passSec(x) && passDec(x) && passQ(x))}</span>
                </button>
              )}
            </For>
          </div>
          <div class="wr-filter-line">
            <div class="seg-group" role="group" aria-label="Decision">
              <For each={DECS}>
                {([k, label]) => (
                  <button class="seg" classList={{ on: dec() === k }} aria-pressed={dec() === k} onClick={() => setParams({ dec: k === "any" ? undefined : k })}>
                    {label} <Show when={k !== "any"}><span class="num muted">{count((x) => passType(x) && passSec(x) && passDec(x, k) && passQ(x))}</span></Show>
                  </button>
                )}
              </For>
            </div>
            <select class="select small" aria-label="Section" value={sec()} onChange={(e) => setParams({ sec: e.currentTarget.value === "all" ? undefined : e.currentTarget.value })}>
              <option value="all">All sections</option>
              <option value="answers">Recorded {count((x) => passType(x) && passSec(x, "answers") && passDec(x) && passQ(x))}</option>
              <option value="drafts">Drafts {count((x) => passType(x) && passSec(x, "drafts") && passDec(x) && passQ(x))}</option>
            </select>
            <select class="select small" aria-label="Group" value={group()} onChange={(e) => setParams({ group: e.currentTarget.value === "none" ? undefined : e.currentTarget.value })}>
              <option value="none">No grouping</option>
              <option value="question">Similar questions</option>
              <option value="opening">Same opening</option>
            </select>
            <Show when={filtered()}>
              <button class="text-btn small" onClick={reset}>
                Reset
              </button>
            </Show>
          </div>
        </div>
        <Show when={!view.error} fallback={<p class="pad error-text">{String(view.error?.message ?? view.error)}</p>}>
          <Show when={v()} fallback={<p class="pad muted">Reading postings…</p>}>
            <Show when={shown().length} fallback={<p class="pad muted">Nothing matches. {filtered() ? "Reset the filters to see the whole scope." : ""}</p>}>
              <ul class="rows wr-rows" aria-label="Answers">
                <For each={shown()}>
                  {(row, i) => (
                    <>
                      <Show when={group() !== "none" && (i() === 0 || groupOf(shown()[i() - 1]) !== groupOf(row))}>
                        <li class="wr-group" classList={{ quote: group() === "opening" && groupOf(row) !== OTHER }} role="presentation">
                          <span>{groupLabel(groupOf(row)) || "(no text)"}</span>
                          <span class="num muted">{groupSize().get(groupOf(row))}</span>
                        </li>
                      </Show>
                      <li>
                        <button id={`wr-${row.id}`} class="row-btn wr-row" classList={{ selected: selId() === row.id, pinned: p("pin") === row.id }} aria-current={selId() === row.id} onClick={() => openRow(row.id)}>
                          <span class="row-main">
                            <span class="wr-q">
                              <Hit text={row.question} q={q()} />
                            </span>
                            <span class="muted small wr-meta">
                              <Hit text={row.company} q={q()} /> · <Hit text={row.role} q={q()} />
                            </span>
                            <span class="small wr-open-words">
                              <Show when={row.included} fallback={<span class="faint">{KIND_LABEL[row.kind]} · text hidden</span>}>
                                {words(row.answer, 14)}…
                              </Show>
                            </span>
                          </span>
                          <span class="wr-side">
                            <Show when={row.note?.decision} fallback={<Show when={row.stale.length}><span class="mini" title="An earlier note no longer matches this text">stale note</span></Show>}>
                              {(d) => <span class={`mini mini-${DEC_TONE[d()]}`}>{DEC_LABEL[d()]}</span>}
                            </Show>
                            <span class="num muted small">{row.date ? fmtDate(row.date) : "no date"}</span>
                            <span class="mini" classList={{ "mini-warn": row.section === "drafts" }}>
                              {row.section === "drafts" ? "Draft" : "Recorded"}
                            </span>
                          </span>
                        </button>
                      </li>
                    </>
                  )}
                </For>
              </ul>
            </Show>
          </Show>
        </Show>
        <p class="wr-keys muted small">j/k move · 1 2 3 decide · ⌘↵ save and next · n next unreviewed · p pin · / search</p>
      </section>
      <section class="detail-pane wr-detail">
        <Show when={p("view") === "handoff"}>
          <Handoff rows={rows()} />
        </Show>
        <Show when={p("view") === "stale"}>
          <StaleNotes notes={staleNotes()} onClose={() => setParams({ view: undefined })} />
        </Show>
        <Show when={!p("view") && sel()} fallback={<Show when={!p("view") && v()}><p class="muted">Pick an answer on the left.</p></Show>}>
          <div class="wr-detail-in">
            <div class="wr-back">
              <button class="btn btn-sm" onClick={back}>
                ← List
              </button>
            </div>
            <div class="wr-compare" classList={{ two: !!pin() && pin()!.id !== sel()!.id }}>
              <Show when={pin() && pin()!.id !== sel()!.id}>
                <Piece row={pin()!} ids={claimIds()} pinned onPin={() => setParams({ pin: undefined })} />
              </Show>
              <Piece row={sel()!} ids={claimIds()} pinned={p("pin") === sel()!.id} onPin={togglePin} />
            </div>
            <Show when={sel()!.id} keyed>
              {(_id) => (
                <ReviewForm
                  row={sel()!}
                  disabled={!!v()?.file.error}
                  register={(f) => setDecide(() => f)}
                  onSaved={(note, hash, next) => {
                    putNote(sel()!, note, hash);
                    if (next) nextOpen();
                  }}
                  onConflict={() => refetch()}
                />
              )}
            </Show>
          </div>
        </Show>
      </section>
    </div>
    </div>
  );
}

function ScopeBar(props: { mode: string; from: string; to: string; paths: string; setMode: (m: string) => void; setRange: (f: string, t: string) => void; setPaths: (t: string) => void }) {
  const [draft, setDraft] = createSignal(props.paths);
  createEffect(on(() => props.paths, (t) => setDraft(t)));
  return (
    <div class="wr-scopebar">
      <div class="seg-group" role="group" aria-label="Scope">
        <For each={[["newest", "Newest date"], ["range", "Date range"], ["paths", "Path list"]] as const}>
          {([k, label]) => (
            <button class="seg" classList={{ on: props.mode === k }} aria-pressed={props.mode === k} onClick={() => props.setMode(k)}>
              {label}
            </button>
          )}
        </For>
      </div>
      <Show when={props.mode === "range"}>
        <span class="wr-range">
          <input class="input" type="date" aria-label="From" value={props.from} onChange={(e) => props.setRange(e.currentTarget.value, props.to < e.currentTarget.value ? e.currentTarget.value : props.to)} />
          <span class="muted">to</span>
          <input class="input" type="date" aria-label="To" value={props.to} onChange={(e) => props.setRange(props.from > e.currentTarget.value ? e.currentTarget.value : props.from, e.currentTarget.value)} />
        </span>
      </Show>
      <Show when={props.mode === "paths"}>
        <form
          class="wr-paths"
          onSubmit={(e) => {
            e.preventDefault();
            props.setPaths(draft());
          }}
        >
          <textarea class="input" rows="3" placeholder="postings/acme/engineer.md, one per line" value={draft()} onInput={(e) => setDraft(e.currentTarget.value)} />
          <button class="btn btn-sm" type="submit">
            Use these paths
          </button>
        </form>
      </Show>
    </div>
  );
}

// One answer in full: the question stays above the text, then the source with its claim links.
function Piece(props: { row: Row; ids: Set<string>; pinned: boolean; onPin: () => void }) {
  const [reveal, setReveal] = createSignal(false);
  createEffect(on(() => props.row.id, () => setReveal(false)));
  const r = () => props.row;
  const refs = () => [...new Set(r().source.match(IDS) ?? [])];
  return (
    <article class="wr-piece" classList={{ pinned: props.pinned }}>
      <header class="wr-piece-head">
        <div class="wr-piece-top">
          <h3 class="wr-question">{r().question}</h3>
          <span class="wr-piece-acts">
            <button class="btn btn-sm" classList={{ on: props.pinned }} onClick={props.onPin} title="Pin this answer to compare others with it (p)">
              {props.pinned ? "Unpin" : "Pin"}
            </button>
            <A class="btn btn-sm" href={postingHref(r().path)}>
              Posting
            </A>
          </span>
        </div>
        <p class="muted small wr-facts">
          {[r().company, r().role, r().date ? fmtDate(r().date) : "no date", `${r().section === "drafts" ? "Answer drafts" : "Application answers"} #${r().n}`, r().applied ? `applied ${fmtDate(r().applied)}` : "no applied date", r().status && `status ${r().status}`]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </header>
      <Show
        when={r().included || reveal()}
        fallback={
          <p class="wr-hidden muted">
            {KIND_LABEL[r().kind]} field. Text hidden.{" "}
            <button class="text-btn" onClick={() => setReveal(true)}>
              Show
            </button>
          </p>
        }
      >
        <div class="wr-text">{r().answer || <span class="muted">(no text)</span>}</div>
      </Show>
      <div class="wr-source small">
        <span class="eyebrow inline">Source</span>
        <Show when={r().source} fallback={<span class="muted">none recorded</span>}>
          <span class="wr-raw">{r().source}</span>
          <Show when={refs().length}>
            <span class="wr-refs">
              <For each={refs()}>
                {(id) => (
                  <Show when={props.ids.has(id)} fallback={<span class="mini mini-warn" title="No claim or answer has this ID">{id} · unresolved</span>}>
                    <ClaimRef id={id} />
                  </Show>
                )}
              </For>
            </span>
          </Show>
        </Show>
      </div>
      <p class="muted small wr-kind">
        {KIND_LABEL[r().kind]} · {r().why}
        <Show when={r().note?.include}> · set by hand to {r().note!.include === "yes" ? "writing" : "routine"}</Show>
      </p>
    </article>
  );
}

function ReviewForm(props: { row: Row; disabled: boolean; register: (f: (d: Decision) => void) => void; onSaved: (n: Note | null, hash: string, next: boolean) => void; onConflict: () => void }) {
  const n = () => props.row.note;
  const [decision, setDecision] = createSignal<Decision | undefined>(n()?.decision);
  const [reason, setReason] = createSignal(n()?.reason ?? "");
  const [proposed, setProposed] = createSignal(n()?.proposed ?? "");
  const [state, setState] = createSignal<"" | "saving" | "saved" | "error">("");
  const [err, setErr] = createSignal("");
  const [conflict, setConflict] = createSignal(false);
  props.register((d) => setDecision((cur) => (cur === d ? undefined : d)));
  const dirty = () => decision() !== n()?.decision || reason().trim() !== (n()?.reason ?? "") || proposed().trim() !== (n()?.proposed ?? "");
  const save = async (next: boolean, op: Partial<{ decision: Decision | null; include: "yes" | "no" | null }> = {}) => {
    setState("saving");
    setErr("");
    try {
      const body = { op: "save", block: { path: props.row.path, section: props.row.section, n: props.row.n }, fp: props.row.fp, prev: props.row.note?.hash ?? "", decision: decision() ?? null, reason: reason(), proposed: proposed(), ...op };
      const out = await call<{ note: Note | null; hash: string }>(body);
      setState("saved");
      setConflict(false);
      props.onSaved(out.note, out.hash, next);
    } catch (e) {
      const msg = (e as Error).message;
      setState("error");
      setErr(msg);
      showError(`Not saved: ${msg}`);
      if (/changed elsewhere|changed during/.test(msg)) setConflict(true);
      if (/changed/.test(msg)) props.onConflict();
    }
  };
  const routine = () => !PROSE.includes(props.row.kind);
  return (
    <form
      class="wr-form"
      onSubmit={(e) => {
        e.preventDefault();
        save(true);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          save(true);
        }
      }}
    >
      <div class="wr-form-head">
        <h3 class="eyebrow">Your review</h3>
        <span class="small" classList={{ "error-text": state() === "error", muted: state() !== "error" }} role="status">
          {state() === "saving" ? "Saving…" : state() === "error" ? "Not saved" : state() === "saved" && !dirty() ? (n() ? "Saved" : "Cleared") : dirty() ? "Unsaved changes" : n()?.saved ? `Saved ${fmtDate(n()!.saved)}` : "Not reviewed"}
        </span>
      </div>
      <div class="seg-group wr-decide" role="group" aria-label="Decision">
        <For each={["keep", "revise", "check"] as Decision[]}>
          {(d, i) => (
            <button type="button" class={`seg wr-d-${DEC_TONE[d]}`} classList={{ on: decision() === d }} aria-pressed={decision() === d} onClick={() => setDecision(decision() === d ? undefined : d)}>
              <span class="num muted">{i() + 1}</span> {DEC_LABEL[d]}
            </button>
          )}
        </For>
      </div>
      <label class="wr-field">
        <span class="eyebrow inline">Reason</span>
        <textarea class="input" rows="2" placeholder="Quote the smallest passage, then say what is wrong or worth keeping" value={reason()} onInput={(e) => setReason(e.currentTarget.value)} />
      </label>
      <label class="wr-field">
        <span class="eyebrow inline">Proposed wording</span>
        <textarea class="input" rows="3" placeholder="Wording for next time, from the same evidence" value={proposed()} onInput={(e) => setProposed(e.currentTarget.value)} />
      </label>
      <Show when={err()}>
        <p class="error-text small">{err()}</p>
      </Show>
      <Show when={conflict()}>
        <div class="wr-conflict small">
          <strong>Saved elsewhere:</strong>{" "}
          <Show when={n()} fallback="the note was removed.">
            {(o) => <span>{[o().decision ? DEC_LABEL[o().decision!] : "no decision", o().reason && `reason: ${o().reason}`, o().proposed && `proposed: ${o().proposed}`].filter(Boolean).join(" · ")}</span>}
          </Show>
          <span class="wr-conflict-acts">
            <button
              type="button"
              class="btn btn-sm"
              onClick={() => {
                setDecision(n()?.decision);
                setReason(n()?.reason ?? "");
                setProposed(n()?.proposed ?? "");
                setConflict(false);
                setErr("");
                setState("");
              }}
            >
              Use that version
            </button>
            <span class="muted">or save again to replace it with yours.</span>
          </span>
        </div>
      </Show>
      <div class="wr-form-acts">
        <button class="btn primary" type="submit" disabled={props.disabled || state() === "saving"}>
          Save and next
        </button>
        <button class="btn" type="button" disabled={props.disabled || state() === "saving" || !dirty()} onClick={() => save(false)}>
          Save
        </button>
        <Show when={n()}>
          <button
            class="btn"
            type="button"
            disabled={props.disabled || state() === "saving"}
            onClick={() => {
              setDecision(undefined);
              setReason("");
              setProposed("");
              save(false, { decision: null });
            }}
          >
            Clear
          </button>
        </Show>
        <span class="grow" />
        <button
          class="text-btn small"
          type="button"
          disabled={props.disabled}
          title="Fix a wrong classification; saved with your notes, not in the posting"
          onClick={() => save(false, { include: props.row.note?.include ? null : routine() ? "yes" : "no" })}
        >
          {props.row.note?.include ? "Undo classification change" : routine() ? "Count as writing" : "Count as routine"}
        </button>
      </div>
    </form>
  );
}

// What to hand the next prompt: only the notes picked here. Full text and routine fields stay out
// unless asked for, and routine fields never go in.
function Handoff(props: { rows: Row[] }) {
  const reviewed = () => props.rows.filter((r) => r.note?.decision || r.note?.reason || r.note?.proposed);
  const [picked, setPicked] = createSignal<Set<string>>(new Set());
  createEffect(on(reviewed, (list) => setPicked(new Set(list.filter((r) => r.note?.decision !== "keep").map((r) => r.id))), { defer: false }));
  const [withText, setWithText] = createSignal(false);
  const text = () => {
    const list = reviewed().filter((r) => picked().has(r.id));
    if (!list.length) return "";
    return [
      `Review notes on saved application writing (${list.length}). The user's decisions, from data/writing-review.md. Use them for the next application prompt; do not edit the historical applications.`,
      "",
      ...list.flatMap((r, i) => [
        `${i + 1}. ${r.note?.decision ? DEC_LABEL[r.note.decision] : "Note"} · ${r.company} · ${r.role}`,
        `   Question: ${r.question}`,
        `   Block: ${r.path} · ${r.section === "drafts" ? "Answer drafts" : "Application answers"} #${r.n} · ${r.date || "no date"}`,
        ...(r.source ? [`   Source: ${r.source}`] : []),
        ...(r.note?.reason ? [`   Reason: ${r.note.reason.replace(/\n/g, "\n   ")}`] : []),
        ...(r.note?.proposed ? ["   Proposed wording:", ...r.note.proposed.split("\n").map((l) => `     ${l}`)] : []),
        ...(withText() && PROSE.includes(r.kind) ? ["   Text sent:", ...r.answer.split("\n").map((l) => `     ${l}`)] : []),
        "",
      ]),
    ].join("\n");
  };
  return (
    <div class="wr-handoff">
      <div class="wr-form-head">
        <h3>Handoff for the next prompt</h3>
        <CopyButton class="btn primary" label={`Copy ${picked().size} selected`} text={text} />
      </div>
      <p class="muted small">Only the notes checked below go in. Nothing is sent or saved anywhere; this copies text.</p>
      <label class="wr-check small">
        <input type="checkbox" checked={withText()} onChange={(e) => setWithText(e.currentTarget.checked)} /> Include the full text of each written answer (routine fields stay out)
      </label>
      <Show when={reviewed().length} fallback={<p class="muted">No notes in this scope yet.</p>}>
        <ul class="wr-pick">
          <For each={reviewed()}>
            {(r) => (
              <li>
                <label class="wr-check">
                  <input
                    type="checkbox"
                    checked={picked().has(r.id)}
                    onChange={(e) => {
                      const s = new Set(picked());
                      e.currentTarget.checked ? s.add(r.id) : s.delete(r.id);
                      setPicked(s);
                    }}
                  />
                  <Show when={r.note?.decision}>{(d) => <span class={`mini mini-${DEC_TONE[d()]}`}>{DEC_LABEL[d()]}</span>}</Show>
                  <span>
                    {r.company} · {r.question}
                  </span>
                </label>
              </li>
            )}
          </For>
        </ul>
        <pre class="wr-preview">{text() || "Nothing selected."}</pre>
      </Show>
    </div>
  );
}

function StaleNotes(props: { notes: Note[]; onClose: () => void }) {
  const why = { changed: "the text or source changed", missing: "the block is gone", ambiguous: "the block may have moved" } as Record<string, string>;
  return (
    <div class="wr-handoff">
      <div class="wr-form-head">
        <h3>Stale notes</h3>
        <button class="btn btn-sm" onClick={props.onClose}>
          Close
        </button>
      </div>
      <p class="muted small">These notes stay in data/writing-review.md. They are not attached to the current text. Review the current block to write a new note.</p>
      <ul class="wr-pick">
        <For each={props.notes}>
          {(n) => (
            <li class="wr-stale">
              <span>
                <A href={postingHref(n.path)}>{n.path}</A> · {n.question}
              </span>
              <span class="muted small">
                {n.decision ? DEC_LABEL[n.decision] : "Note"} · saved {fmtDate(n.saved)} · {why[n.state ?? ""] ?? n.state}
              </span>
              <Show when={n.reason}>
                <span class="small">{n.reason}</span>
              </Show>
            </li>
          )}
        </For>
      </ul>
    </div>
  );
}
