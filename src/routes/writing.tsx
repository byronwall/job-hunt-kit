// Recent writing: compare the answers saved across applications and keep review notes apart from them.
// Reads /api/writing; notes go to data/writing-review.md. Nothing here changes a posting.
import { A, useSearchParams } from "@solidjs/router";
import { createEffect, createMemo, createResource, createSignal, For, type JSX, on, onCleanup, onMount, Show, untrack } from "solid-js";
import { ClaimRef } from "../components/ClaimPop.tsx";
import { postingHref } from "../components/Application.tsx";
import { Popover } from "../components/Popover.tsx";
import { showError } from "../components/Toast.tsx";
import { CopyButton, Hit } from "../components/ui.tsx";
import { byPath, fmtDate, statusOf, store } from "../lib/client.ts";
import { repeats, SENTENCE, sentenceKey } from "../lib/similar.ts";
import type { Block, Decision, Kind, Note, WritingView } from "../lib/writing.ts";
import "../components/filters.css";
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
  ["all", "All"],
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
type Row = Block & { company: string; role: string; status: string; applied: string; note?: Note; stale: Note[]; included: boolean };

export default function Writing() {
  const [params, setParams] = useSearchParams();
  const p = (k: string, d = "") => ((params[k] as string) ?? d) || d;
  // Scope: the newest record date (default), all dates, a date range, or a list of posting paths (kept in this browser).
  const [pathsText, setPathsText] = createSignal("");
  onMount(() => setPathsText(localStorage.getItem(PATHS_KEY) ?? ""));
  const scopeReq = createMemo(() => {
    const mode = p("scope", "newest");
    if (mode === "range" && p("from") && p("to")) return { mode: "date", from: p("from"), to: p("to") };
    if (mode === "all") return { mode };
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

  const toRows = (data: WritingView, blocks: Block[]): Row[] => {
    const byBlock = new Map<string, Note>();
    const stale = new Map<string, Note[]>();
    for (const n of data.notes) {
      if (n.state === "current" && n.block) byBlock.set(n.block, n);
      else if (n.state) {
        const k = `${n.path}|${n.section}|${n.question}`;
        stale.set(k, [...(stale.get(k) ?? []), n]);
      }
    }
    return blocks.map((b) => {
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
  };
  const rows = createMemo<Row[]>(() => (v() ? toRows(v()!, v()!.blocks) : []));
  const others = createMemo<Row[]>(() => (v() ? toRows(v()!, v()!.others) : []));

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
  const passAll = (r: Row) => passType(r) && passSec(r) && passDec(r) && passQ(r);
  // Similar questions or answers: groups by meaning from a local embedding model on the server
  // (lib/embed.ts). Asked for once per mode, type and scope, not per filter, so marking an answer never
  // regroups the list. The first request in a new scope embeds its new texts (about 50 a second).
  const simMode = () => (group() === "question" || group() === "answer" ? group() : null) as "question" | "answer" | null;
  const simKey = createMemo(() => (simMode() ? `${simMode()}\n${rows().filter((r) => passType(r)).map((r) => r.id).join("\n")}` : ""));
  const [simRes] = createResource(simKey, async (k) => {
    const [mode, ...ids] = k.split("\n") as ["question" | "answer", ...string[]];
    const byId = new Map(untrack(rows).map((r) => [r.id, r]));
    const list = ids.map((id) => byId.get(id)!).filter(Boolean);
    const out = await call<{ groups: { key: string; ids: string[]; terms: string[] }[] }>({
      op: "similar",
      mode,
      items: list.map((r) => ({ id: r.id, text: mode === "question" ? r.question : r.answer, company: r.company, role: r.role })),
    });
    const of = new Map<string, string>();
    const terms = new Map<string, string[]>();
    const names = new Map<string, string>();
    const doc = (r: Row) => ({ id: r.id, text: r.answer, drop: r.company });
    const real = (x: string) => x.trim().split(/\s+/).length > 4 && !/^(hi|hello|dear)\b/i.test(x.trim());
    // How many answers in scope use each sentence, so a group is named by what sets it apart.
    const everywhere = new Map(mode === "answer" ? repeats(list.map(doc)).map((x) => [x.key, x.ids.length]) : []);
    for (const g of out.groups) {
      terms.set(g.key, g.terms);
      for (const id of g.ids) of.set(id, g.key);
      // An answer group is named by its most telling shared sentence: used often in the group and rarely
      // outside it. A sentence most of whose uses fall outside the group (a stock closing line) does not
      // name it. With none, the lead's first real sentence does.
      if (mode === "answer") {
        const shared = repeats(g.ids.map((id) => doc(byId.get(id)!))).filter((x) => real(x.text) && x.ids.length * 2 >= everywhere.get(x.key)!);
        const best = shared.sort((x, y) => y.ids.length ** 2 / everywhere.get(y.key)! - x.ids.length ** 2 / everywhere.get(x.key)!)[0];
        const lead = byId.get(g.key)!.answer.split(SENTENCE).find(real);
        names.set(g.key, best?.text ?? lead ?? words(byId.get(g.key)!.answer, 12));
      }
    }
    return { mode, of, terms, names };
  });
  // Only groups for the mode on screen; while a new mode loads, the list waits under one "Grouping…" head.
  const sim = () => (simRes.state === "ready" || simRes.state === "refreshing" ? simRes.latest : undefined)?.mode === simMode() ? simRes.latest : undefined;
  const keyOf = (r: Row) => (simMode() ? (sim() ? (sim()!.of.get(r.id) ?? r.id) : "") : group() === "opening" ? opening(r.answer) : "");
  const shown = createMemo(() => {
    const list = rows().filter(passAll);
    if (group() === "none") return list;
    const size = new Map<string, number>();
    for (const r of list) size.set(keyOf(r), (size.get(keyOf(r)) ?? 0) + 1);
    // Repeated groups first, largest first; one-offs after. The sort is stable, so file order holds inside a group.
    const rank = (r: Row) => (size.get(keyOf(r))! > 1 ? size.get(keyOf(r))! : 0);
    return [...list].sort((a, b) => rank(b) - rank(a) || (rank(a) ? keyOf(a).localeCompare(keyOf(b)) : 0));
  });
  // A group of one is not a pattern: one-offs share a single "Other" group at the end.
  const keySize = createMemo(() => {
    const m = new Map<string, number>();
    for (const r of shown()) m.set(keyOf(r), (m.get(keyOf(r)) ?? 0) + 1);
    return m;
  });
  const OTHER = "\u0000other";
  const groupOf = (r: Row) => (keyOf(r) && keySize().get(keyOf(r))! > 1 ? keyOf(r) : OTHER);
  const groupSize = createMemo(() => {
    const m = new Map<string, number>();
    for (const r of shown()) m.set(groupOf(r), (m.get(groupOf(r)) ?? 0) + 1);
    return m;
  });
  const byId = createMemo(() => new Map(rows().map((r) => [r.id, r])));
  // A similar group is named by its lead: the question itself, or the opening of the answer.
  const groupLabel = (g: string) => {
    if (g === OTHER && simMode() && simRes.error) return `Could not group: ${(simRes.error as Error).message}`;
    if (g === OTHER && simMode() && !sim()) return "Grouping by meaning…";
    if (g === OTHER) return group() === "opening" ? "Unique openings" : group() === "answer" ? "Unique answers" : "Other questions";
    if (group() === "opening") return `“${g}…”`;
    const lead = byId().get(g);
    if (!lead) return g;
    return group() === "question" ? lead.question : `“${sim()?.names.get(g) ?? words(lead.answer, 12)}”`;
  };
  const members = (g: string) => shown().filter((r) => groupOf(r) === g);
  const grp = () => (group() !== "none" && p("grp") && p("grp") !== OTHER && members(p("grp")).length ? p("grp") : "");
  const openGroup = (g: string) => setParams({ grp: g, view: undefined });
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
  const go = (id?: string) => setParams({ sel: id, view: undefined, grp: undefined });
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
      else if (e.key === "g" && sel() && group() !== "none" && groupOf(sel()!) !== OTHER) openGroup(groupOf(sel()!));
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
    if (s.mode === "all") return "All dates";
    if (s.mode === "paths") return `${s.paths.length} listed paths`;
    return s.from === s.to ? `${fmtDate(s.from)}${p("scope", "newest") === "newest" ? " · newest" : ""}` : `${fmtDate(s.from)} – ${fmtDate(s.to)}`;
  };
  // "All dates" keeps the open answer; the other scopes may not hold it.
  const setMode = (m: string) =>
    setParams({ scope: m === "newest" ? undefined : m, ...(m === "all" ? {} : { sel: undefined }), ...(m === "range" && !p("from") && v() ? { from: v()!.newest, to: v()!.newest } : {}) });
  // The line above the list: which dates it covers, and how many pieces that pass the same filters it leaves out.
  const covers = () => {
    const s = v()!.scope;
    if (s.mode === "paths") return "Only the listed postings are shown";
    if (s.mode === "date" && !s.to) return "Nothing with a date yet.";
    if (s.mode === "date") return `Only ${s.from === s.to ? fmtDate(s.from) : "this range"} is shown.`;
    return "Every date is shown";
  };
  const span = () => {
    const d = shown().map((x) => x.date).filter(Boolean).sort();
    return [...new Set([d[0], d.at(-1)])].filter(Boolean).map((x) => fmtDate(x!)).join(" – ");
  };
  const r = () => v()?.report;
  const staleNotes = () => (v()?.notes ?? []).filter((n) => n.state && n.state !== "current");

  // Problems with the scope, named once: they sit in the scope popover, flagged by a count on its button.
  const issues = () => {
    const rep = r();
    if (!rep) return [];
    return [
      v()?.file.error && "review file error",
      rep.empty.length && `${rep.empty.length} empty`,
      rep.undated && `${rep.undated} undated`,
      rep.unreadable.length && `${rep.unreadable.length} unreadable`,
      rep.rejected.length && `${rep.rejected.length} rejected`,
      rep.missing.length && `${rep.missing.length} not found`,
      rep.gaps.length && `${rep.gaps.length} parse gaps`,
      staleNotes().length && `${staleNotes().length} stale notes`,
    ].filter(Boolean) as string[];
  };
  // Decisions in scope, for the progress bar: keep, revise and check facts in their own colors.
  const tally = createMemo(() => {
    const t = { keep: 0, revise: 0, check: 0 } as Record<Decision, number>;
    for (const x of writing()) if (x.note?.decision) t[x.note.decision]++;
    return t;
  });
  const pct = (n: number) => `${writing().length ? (100 * n) / writing().length : 0}%`;
  // Counts keep room for their widest value (the unfiltered total), so a filter never moves a tab.
  const digits = (n: number) => `${String(n).length}ch`;

  return (
    <div class="wr-wrap">
      <div class="split wr" classList={{ "wr-open": narrowOpen() }}>
        <section class="list-pane wr-list">
          <div class="wr-top">
            <div class="wr-head">
              <h2>Writing</h2>
              <ScopePicker
                label={scopeLabel()}
                issues={issues()}
                mode={p("scope", "newest")}
                from={p("from", v()?.newest ?? "")}
                to={p("to", v()?.newest ?? "")}
                paths={pathsText()}
                setMode={setMode}
                setRange={(from, to) => setParams({ scope: "range", from, to, sel: undefined })}
                setPaths={(t) => {
                  localStorage.setItem(PATHS_KEY, t);
                  setPathsText(t);
                  setParams({ scope: "paths", sel: undefined });
                }}
                openStale={() => setParams({ view: "stale" })}
              >
                <Show when={r()}>
                  {(rep) => (
                    <>
                      <p class="wr-sc-stats small">
                        {rep().postings} postings · {rep().withAnswers} with recorded answers · {rep().blocks} blocks · {rep().drafts} drafts
                      </p>
                      <Show when={issues().length}>
                        <ul class="wr-issue-list small">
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
                        </ul>
                      </Show>
                    </>
                  )}
                </Show>
              </ScopePicker>
              <span class="wr-prog" title={`${done()} of ${writing().length} pieces of writing have a decision: ${tally().keep} keep, ${tally().revise} revise, ${tally().check} check facts`}>
                <span class="wr-bar">
                  <span class="wr-bar-keep" style={{ width: pct(tally().keep) }} />
                  <span class="wr-bar-revise" style={{ width: pct(tally().revise) }} />
                  <span class="wr-bar-check" style={{ width: pct(tally().check) }} />
                </span>
                <span class="num small" style={{ "min-width": `${String(writing().length).length * 2 + 1}ch` }}>
                  {done()}/{writing().length}
                </span>
              </span>
              <button class="btn btn-sm" classList={{ on: p("view") === "handoff" }} aria-pressed={p("view") === "handoff"} onClick={() => setParams({ view: p("view") === "handoff" ? undefined : "handoff" })}>
                Handoff
              </button>
            </div>
            <nav class="tabs wr-tabs" aria-label="Writing type">
              <For each={TYPES}>
                {([k, label]) => (
                  <button class="tab" classList={{ on: type() === k }} aria-pressed={type() === k} onClick={() => setParams({ type: k === "writing" ? undefined : k })}>
                    {label}{" "}
                    <span class="count" style={{ "min-width": digits(count((x) => passType(x, k))) }}>
                      {count((x) => passType(x, k) && passSec(x) && passDec(x) && passQ(x))}
                    </span>
                  </button>
                )}
              </For>
            </nav>
            <div class="wr-filters">
              <input
                ref={search}
                class="filter-input"
                placeholder="Search company, role, question"
                aria-label="Search company, role, question"
                value={q()}
                onInput={(e) => setParams({ q: e.currentTarget.value || undefined }, { replace: true })}
              />
              <FilterMenu
                dec={dec()}
                sec={sec()}
                group={group()}
                total={rows().length}
                decCount={(k) => count((x) => passType(x) && passSec(x) && passDec(x, k) && passQ(x))}
                secCount={(k) => count((x) => passType(x) && passSec(x, k) && passDec(x) && passQ(x))}
                set={(k, val, dflt) => setParams({ [k]: val === dflt ? undefined : val })}
                clear={() => setParams({ sec: undefined, dec: undefined, group: undefined })}
              />
            </div>
            <div class="wr-more">
              <Show when={v()}>
                {(d) => (
                  <>
                    <span>
                      {covers()}
                      <Show when={d().scope.mode === "date"}>
                        {" "}
                        <b>{others().filter(passAll).length} more</b> {d().newest ? "on other dates" : "without one"}
                      </Show>
                      <Show when={d().scope.mode === "all" && span()}>
                        , <b>{span()}</b>
                      </Show>
                    </span>
                    <button class="text-btn" onClick={() => setMode(d().scope.mode === "all" ? "newest" : "all")}>
                      {d().scope.mode === "all" ? "Newest date only" : "Show all dates"}
                    </button>
                  </>
                )}
              </Show>
            </div>
          </div>
          <div class="wr-scroll" ref={listEl}>
            <Show when={!view.error} fallback={<p class="pad error-text">{String(view.error?.message ?? view.error)}</p>}>
              <Show when={v()} fallback={<p class="pad muted">Reading postings…</p>}>
                <Show
                  when={shown().length}
                  fallback={
                    <p class="pad muted">
                      Nothing matches.{" "}
                      <Show when={filtered()}>
                        <button class="text-btn" onClick={reset}>
                          Reset the filters
                        </button>
                      </Show>
                    </p>
                  }
                >
                  <ul class="rows wr-rows" aria-label="Answers">
                    <For each={shown()}>
                      {(row, i) => (
                        <>
                          <Show when={group() !== "none" && (i() === 0 || groupOf(shown()[i() - 1]) !== groupOf(row))}>
                            <li class="wr-group-li" role="presentation">
                              <Show
                                when={groupOf(row) !== OTHER}
                                fallback={
                                  <span class="wr-group">
                                    <span class="wr-group-label">{groupLabel(OTHER)}</span>
                                    <span class="num">{groupSize().get(OTHER)}</span>
                                  </span>
                                }
                              >
                                <button
                                  class="wr-group"
                                  classList={{ quote: group() !== "question", on: grp() === groupOf(row) }}
                                  aria-pressed={grp() === groupOf(row)}
                                  title="Read every answer in this group together (g)"
                                  onClick={() => openGroup(groupOf(row))}
                                >
                                  <span class="wr-group-label">{groupLabel(groupOf(row)) || "(no text)"}</span>
                                  <span class="num">{groupSize().get(groupOf(row))}</span>
                                </button>
                              </Show>
                            </li>
                          </Show>
                          <li>
                            <button
                              id={`wr-${row.id}`}
                              class={`row-btn wr-row${row.note?.decision ? ` wr-rail-${DEC_TONE[row.note.decision]}` : ""}`}
                              classList={{ selected: selId() === row.id }}
                              aria-current={selId() === row.id}
                              onClick={() => openRow(row.id)}
                            >
                              <span class="wr-q">
                                <Hit text={row.question} q={q()} />
                              </span>
                              <span class="wr-when num muted small">
                                <Show when={p("pin") === row.id}>
                                  <PinIcon />
                                </Show>
                                {row.date ? fmtDate(row.date) : "no date"}
                              </span>
                              <span class="muted small wr-meta">
                                <Hit text={row.company} q={q()} /> · <Hit text={row.role} q={q()} />
                              </span>
                              <span class="wr-state small">
                                <Show when={row.note?.decision} fallback={<Show when={row.stale.length}><span class="muted" title="An earlier note no longer matches this text">Stale note</span></Show>}>
                                  {(d) => <span class={`wr-tone-${DEC_TONE[d()]}`}>{DEC_LABEL[d()]}</span>}
                                </Show>
                                <Show when={row.section === "drafts"}>
                                  <span class="wr-tone-warn">Draft</span>
                                </Show>
                              </span>
                              <span class="small wr-open-words">
                                <Show when={row.included} fallback={<span class="faint">{KIND_LABEL[row.kind]} · text hidden</span>}>
                                  {words(row.answer, 16)}…
                                </Show>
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
          </div>
          <p class="wr-keys muted" title="Keyboard: j or k moves, 1 2 3 decides, ⌘Enter saves and moves on, n jumps to the next unreviewed answer, p pins, g opens the group of the selected answer, / searches">
            <kbd>j</kbd> <kbd>k</kbd> move · <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> decide · <kbd>⌘↵</kbd> save · <kbd>n</kbd> next open · <kbd>p</kbd> pin · <kbd>/</kbd> find
          </p>
        </section>
        <section class="detail-pane wr-detail">
          <Show when={p("view") === "handoff"}>
            <Handoff rows={rows()} />
          </Show>
          <Show when={p("view") === "stale"}>
            <StaleNotes notes={staleNotes()} onClose={() => setParams({ view: undefined })} />
          </Show>
          <Show when={!p("view") && grp()}>
            {(g) => (
              <GroupView
                label={groupLabel(g())}
                mode={group()}
                terms={sim()?.terms.get(g()) ?? []}
                rows={members(g())}
                sel={selId()}
                onOpen={(id) => go(id)}
                onClose={() => setParams({ grp: undefined })}
              />
            )}
          </Show>
          <Show when={!p("view") && !grp() && sel()} fallback={<Show when={!p("view") && !grp() && v()}><p class="muted wr-pick-one">Pick an answer on the left.</p></Show>}>
            <div class="wr-detail-in" classList={{ two: !!pin() && pin()!.id !== sel()!.id }}>
              <div class="wr-compare">
                <Show when={pin() && pin()!.id !== sel()!.id}>
                  <Piece row={pin()!} ids={claimIds()} pinned onPin={() => setParams({ pin: undefined })} />
                </Show>
                <Piece
                  row={sel()!}
                  ids={claimIds()}
                  pinned={p("pin") === sel()!.id}
                  onPin={togglePin}
                  onBack={back}
                  similar={group() !== "none" && groupOf(sel()!) !== OTHER ? groupSize().get(groupOf(sel()!)) : undefined}
                  onSimilar={() => openGroup(groupOf(sel()!))}
                />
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

const Caret = () => (
  <svg class="wr-caret" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
    <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);

const PinIcon = () => (
  <svg class="wr-pin-icon" width="11" height="11" viewBox="0 0 16 16" aria-label="Pinned" fill="currentColor">
    <path d="M9.8 1.2a1 1 0 0 1 1.4 0l3.6 3.6a1 1 0 0 1 0 1.4l-1.3 1.3a1 1 0 0 1-1 .25L10.6 9.6l.2 2.6a1 1 0 0 1-.3.8l-.6.6a1 1 0 0 1-1.4 0L6 11.1l-3.6 3.6H1.3v-1.1L4.9 10 2.4 7.5a1 1 0 0 1 0-1.4l.6-.6a1 1 0 0 1 .8-.3l2.6.2L8.3 3.5a1 1 0 0 1 .25-1z" />
  </svg>
);

// Review, section and grouping behind one fixed-size button that names what is on (the Companies pattern).
type FacetKey = "dec" | "sec" | "group";
function FilterMenu(props: {
  dec: string;
  sec: string;
  group: string;
  total: number;
  decCount: (k: string) => number;
  secCount: (k: string) => number;
  set: (k: FacetKey, v: string, dflt: string) => void;
  clear: () => void;
}) {
  const [open, setOpen] = createSignal(false);
  let root!: HTMLDivElement;
  let button!: HTMLButtonElement;
  const SECS = [
    ["all", "All"],
    ["answers", "Recorded"],
    ["drafts", "Drafts"],
  ] as const;
  const GROUPS = [
    ["none", "None"],
    ["question", "Similar questions"],
    ["answer", "Similar answers"],
    ["opening", "Same opening"],
  ] as const;
  const active = () =>
    [
      props.dec !== "any" && DECS.find(([k]) => k === props.dec)?.[1],
      props.sec !== "all" && SECS.find(([k]) => k === props.sec)?.[1],
      props.group !== "none" && `By ${GROUPS.find(([k]) => k === props.group)?.[1].toLowerCase()}`,
    ].filter(Boolean) as string[];
  const w = () => `${String(props.total).length}ch`;
  const Opt = (o: { on: boolean; label: string; n?: number; onClick: () => void }) => (
    <button type="button" class="cos-opt" classList={{ on: o.on, zero: o.n === 0 }} aria-pressed={o.on} onClick={o.onClick}>
      <span class="cos-opt-label">{o.label}</span>
      <Show when={o.n !== undefined}>
        <span class="cos-n num" style={{ "min-width": w() }}>
          {o.n}
        </span>
      </Show>
    </button>
  );
  return (
    <div class="wr-filter" ref={root}>
      <div class="cos-trigger" classList={{ on: !!active().length }}>
        <button ref={button} type="button" class="cos-trigger-main" aria-haspopup="dialog" aria-expanded={open()} onClick={() => setOpen(!open())}>
          <span class="cos-trigger-label">Filter</span>
          <span class="cos-trigger-names">{active().join(", ") || "review, section, group"}</span>
          <Caret />
        </button>
        <button type="button" class="cos-trigger-x" aria-label="Clear review, section and grouping" onClick={() => (props.clear(), button.focus())}>
          ×
        </button>
      </div>
      <Show when={open()}>
        <Popover class="wr-pop" role="dialog" aria-label="Filter" anchor={root} trigger={root} onClose={(why) => (setOpen(false), why === "esc" && button.focus())}>
          <div class="cos-pop-facets">
            <span class="cos-pop-label">Review</span>
            <span class="cos-choices" role="group" aria-label="Review">
              <For each={DECS}>{([k, label]) => <Opt on={props.dec === k} label={label} n={k === "any" ? undefined : props.decCount(k)} onClick={() => props.set("dec", k, "any")} />}</For>
            </span>
            <span class="cos-pop-label">Section</span>
            <span class="cos-choices" role="group" aria-label="Section">
              <For each={SECS}>{([k, label]) => <Opt on={props.sec === k} label={label} n={k === "all" ? undefined : props.secCount(k)} onClick={() => props.set("sec", k, "all")} />}</For>
            </span>
            <span class="cos-pop-label">Group</span>
            <span class="cos-choices" role="group" aria-label="Group">
              <For each={GROUPS}>{([k, label]) => <Opt on={props.group === k} label={label} onClick={() => props.set("group", k, "none")} />}</For>
            </span>
          </div>
        </Popover>
      </Show>
    </div>
  );
}

// The scope (newest date, a date range, or a list of paths) and its problems, behind one button in the head.
function ScopePicker(props: {
  label: string;
  issues: string[];
  mode: string;
  from: string;
  to: string;
  paths: string;
  setMode: (m: string) => void;
  setRange: (f: string, t: string) => void;
  setPaths: (t: string) => void;
  openStale: () => void;
  children: JSX.Element;
}) {
  const [open, setOpen] = createSignal(false);
  const [draft, setDraft] = createSignal(props.paths);
  createEffect(on(() => props.paths, (t) => setDraft(t)));
  let root!: HTMLDivElement;
  let button!: HTMLButtonElement;
  return (
    <div class="wr-scope" ref={root}>
      <button ref={button} type="button" class="wr-scope-btn" aria-haspopup="dialog" aria-expanded={open()} title={[props.label, ...props.issues].join(" · ")} onClick={() => setOpen(!open())}>
        <span class="wr-scope-label">{props.label || "Scope"}</span>
        <Show when={props.issues.length}>
          <span class="wr-scope-warn">{props.issues.length}</span>
        </Show>
        <Caret />
      </button>
      <Show when={open()}>
        <Popover class="wr-pop wr-scope-pop" role="dialog" aria-label="Scope" anchor={root} trigger={root} onClose={(why) => (setOpen(false), why === "esc" && button.focus())}>
          <div class="seg-group" role="group" aria-label="Scope">
            <For each={[["newest", "Newest date"], ["all", "All dates"], ["range", "Date range"], ["paths", "Path list"]] as const}>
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
          {props.children}
          <Show when={props.issues.some((x) => x.endsWith("stale notes"))}>
            <button class="text-btn" onClick={() => (setOpen(false), props.openStale())}>
              Show the notes that no longer match their block
            </button>
          </Show>
        </Popover>
      </Show>
    </div>
  );
}

// One answer in full: a sticky head with the question, its facts and actions; the text; then kind and source on one line.
function Piece(props: { row: Row; ids: Set<string>; pinned: boolean; onPin: () => void; onBack?: () => void; similar?: number; onSimilar?: () => void }) {
  const [reveal, setReveal] = createSignal(false);
  createEffect(on(() => props.row.id, () => setReveal(false)));
  const r = () => props.row;
  const refs = () => [...new Set(r().source.match(IDS) ?? [])];
  // The head clamps a long question to three lines; when it is cut, the body shows it in full.
  const [cut, setCut] = createSignal(false);
  let qEl!: HTMLHeadingElement;
  onMount(() => {
    const check = () => setCut(qEl.scrollHeight > qEl.clientHeight + 1);
    const ro = new ResizeObserver(check);
    ro.observe(qEl);
    createEffect(on(() => r().question, () => queueMicrotask(check)));
    onCleanup(() => ro.disconnect());
  });
  // Show the raw source only when it says more than its claim IDs.
  const extra = () => /\p{L}{2,}/u.test(r().source.replace(IDS, ""));
  const facts = () =>
    [
      r().company,
      r().role,
      r().date ? fmtDate(r().date) : "no date",
      `${r().section === "drafts" ? "Draft" : "Answer"} #${r().n}`,
      r().applied ? `applied ${fmtDate(r().applied)}` : "no applied date",
      r().status && r().status !== "applied" && r().status,
    ]
      .filter(Boolean)
      .join(" · ");
  return (
    <article class="wr-piece" classList={{ pinned: props.pinned }}>
      <header class="wr-piece-head">
        <Show when={props.onBack}>
          <button class="btn btn-sm wr-back" onClick={props.onBack}>
            ← List
          </button>
        </Show>
        <h3 class="wr-question" ref={qEl}>
          {r().question}
        </h3>
        <span class="wr-piece-acts">
          <Show when={props.similar}>
            <button class="btn btn-sm" onClick={props.onSimilar} title="Read this answer with the others in its group (g)">
              Group <span class="count">{props.similar}</span>
            </button>
          </Show>
          <button class="btn btn-sm" classList={{ on: props.pinned }} aria-pressed={props.pinned} onClick={props.onPin} title="Pin this answer to compare others with it (p)">
            {props.pinned ? "Unpin" : "Pin"}
          </button>
          <A class="btn btn-sm" href={postingHref(r().path)}>
            Posting
          </A>
        </span>
        <p class="muted small wr-facts" title={facts()}>
          {facts()}
        </p>
      </header>
      <Show when={cut()}>
        <p class="wr-qfull">{r().question}</p>
      </Show>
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
      <p class="wr-src small muted">
        <span>
          {KIND_LABEL[r().kind]} · {r().why}
          <Show when={r().note?.include}> · set by hand to {r().note!.include === "yes" ? "writing" : "routine"}</Show>
        </span>
        <span class="wr-src-refs">
          Source
          <Show when={r().source} fallback={<span> none recorded</span>}>
            <For each={refs()}>
              {(id) => (
                <Show when={props.ids.has(id)} fallback={<span class="wr-tone-warn" title="No claim or answer has this ID">{id} unresolved</span>}>
                  <ClaimRef id={id} />
                </Show>
              )}
            </For>
            <Show when={extra() || !refs().length}>
              <span class="wr-raw">{r().source}</span>
            </Show>
          </Show>
        </span>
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
  const status = () =>
    state() === "saving" ? "Saving…" : state() === "error" ? "Not saved" : state() === "saved" && !dirty() ? (n() ? "Saved" : "Cleared") : dirty() ? "Unsaved changes" : n()?.saved ? `Saved ${fmtDate(n()!.saved)}` : "Not reviewed";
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
      <div class="wr-form-bar">
        <div class="seg-group wr-decide" role="group" aria-label="Decision">
          <For each={["keep", "revise", "check"] as Decision[]}>
            {(d, i) => (
              <button type="button" class={`seg wr-d-${DEC_TONE[d]}`} classList={{ on: decision() === d }} aria-pressed={decision() === d} onClick={() => setDecision(decision() === d ? undefined : d)}>
                <kbd>{i() + 1}</kbd> {DEC_LABEL[d]}
              </button>
            )}
          </For>
        </div>
        <span class="wr-status small" classList={{ "error-text": state() === "error", muted: state() !== "error", dirty: dirty() && state() !== "saving" }} role="status">
          {status()}
        </span>
      </div>
      <div class="wr-fields">
        <label class="wr-field">
          <span class="wr-field-label">Reason</span>
          <textarea class="input" rows="2" placeholder="Quote the smallest passage, then say what is wrong or worth keeping" value={reason()} onInput={(e) => setReason(e.currentTarget.value)} />
        </label>
        <label class="wr-field">
          <span class="wr-field-label">Proposed wording</span>
          <textarea class="input" rows="2" placeholder="Wording for next time, from the same evidence" value={proposed()} onInput={(e) => setProposed(e.currentTarget.value)} />
        </label>
      </div>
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
      <Show when={err() && !conflict()}>
        <p class="error-text small wr-err">{err()}</p>
      </Show>
      <div class="wr-form-acts">
        <button
          class="text-btn small wr-reclass"
          type="button"
          disabled={props.disabled}
          title="Fix a wrong classification; saved with your notes, not in the posting"
          onClick={() => save(false, { include: props.row.note?.include ? null : routine() ? "yes" : "no" })}
        >
          {props.row.note?.include ? "Undo reclassify" : routine() ? "Count as writing" : "Count as routine"}
        </button>
        <span class="grow" />
        <button
          class="btn btn-sm"
          type="button"
          disabled={props.disabled || state() === "saving" || !n()}
          onClick={() => {
            setDecision(undefined);
            setReason("");
            setProposed("");
            save(false, { decision: null });
          }}
        >
          Clear
        </button>
        <button class="btn btn-sm" type="button" disabled={props.disabled || state() === "saving" || !dirty()} onClick={() => save(false)}>
          Save
        </button>
        <button class="btn btn-sm primary" type="submit" disabled={props.disabled || state() === "saving"}>
          Save and next
        </button>
      </div>
    </form>
  );
}

// Every answer in one group, read together. Sentences that appear in two or more of them are tinted,
// so the information given again and again stands out. A header opens that answer for review.
function GroupView(props: { label: string; mode: string; terms: string[]; rows: Row[]; sel: string; onOpen: (id: string) => void; onClose: () => void }) {
  const reps = createMemo(() => repeats(props.rows.filter((r) => r.included).map((r) => ({ id: r.id, text: r.answer, drop: r.company }))));
  const reusedKeys = createMemo(() => new Set(reps().map((x) => x.key)));
  const reused = (x: string, r: Row) => reusedKeys().has(sentenceKey(x, r.company));
  const [more, setMore] = createSignal(false);
  const companies = () => new Set(props.rows.map((r) => r.company)).size;
  const dates = () => {
    const d = props.rows.map((r) => r.date).filter(Boolean).sort();
    return !d.length ? "" : d[0] === d.at(-1) ? fmtDate(d[0]) : `${fmtDate(d[0])} – ${fmtDate(d.at(-1)!)}`;
  };
  const done = () => props.rows.filter((r) => r.note?.decision).length;
  // Sentences with the spaces and line breaks between them kept as their own parts.
  const parts = (s: string) => s.split(/((?<=[.!?])\s+|\n+)/);
  return (
    <div class="wr-gv">
      <header class="wr-gv-head">
        <h3 class="wr-question">{props.label}</h3>
        <span class="wr-piece-acts">
          <button class="btn btn-sm" onClick={props.onClose}>
            Close
          </button>
        </span>
        <p class="muted small wr-facts">
          {[
            `${props.rows.length} ${props.mode === "question" ? "answers to similar questions" : props.mode === "answer" ? "similar answers" : "answers"}`,
            `${companies()} ${companies() === 1 ? "company" : "companies"}`,
            dates(),
            `${done()} reviewed`,
            reps().length ? `${reps().length} ${reps().length === 1 ? "sentence" : "sentences"} repeated (tinted)` : "no sentence repeated word for word",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <Show when={props.terms.length}>
          <p class="small wr-gv-terms">
            <span class="muted">Shared words</span> {props.terms.join(", ")}
          </p>
        </Show>
      </header>
      <Show when={reps().length}>
        <section class="wr-gv-reps">
          <h4 class="wr-field-label">Said most often</h4>
          <ol>
            <For each={more() ? reps() : reps().slice(0, 6)}>
              {(x) => (
                <li>
                  <span class="num wr-gv-n">{x.ids.length}×</span>
                  <span class="wr-gv-sent">{x.text}</span>
                </li>
              )}
            </For>
          </ol>
          <Show when={reps().length > 6}>
            <button class="text-btn small" onClick={() => setMore(!more())}>
              {more() ? "Show fewer" : `Show ${reps().length - 6} more`}
            </button>
          </Show>
        </section>
      </Show>
      <For each={props.rows}>
        {(r) => (
          <article class="wr-gv-item" classList={{ on: r.id === props.sel }}>
            <button class={`wr-gv-who${r.note?.decision ? ` wr-rail-${DEC_TONE[r.note.decision]}` : ""}`} title="Open this answer to review it" onClick={() => props.onOpen(r.id)}>
              <span class="wr-gv-co">{r.company}</span>
              <span class="muted wr-gv-meta">
                {r.role} · {r.date ? fmtDate(r.date) : "no date"}
                {r.section === "drafts" ? " · draft" : ""}
              </span>
              <span class="wr-state small">
                <Show when={r.note?.decision}>{(d) => <span class={`wr-tone-${DEC_TONE[d()]}`}>{DEC_LABEL[d()]}</span>}</Show>
                <span class="wr-gv-open">Review →</span>
              </span>
            </button>
            <Show when={props.mode !== "question" || props.label !== r.question}>
              <p class="muted small wr-gv-q">{r.question}</p>
            </Show>
            <div class="wr-text wr-gv-text">
              <Show when={r.included} fallback={<span class="muted">{KIND_LABEL[r.kind]} field. Text hidden.</span>}>
                <For each={parts(r.answer)}>{(x, i) => (i() % 2 ? x : <span classList={{ "wr-rep": reused(x, r) }}>{x}</span>)}</For>
              </Show>
            </div>
          </article>
        )}
      </For>
    </div>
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
