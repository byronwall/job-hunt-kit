import { StartHere } from "../../components/StartHere.tsx";
import { useSearchParams } from "@solidjs/router";
import { createEffect, createMemo, For, onCleanup, onMount, Show } from "solid-js";
import { DocPane } from "../../components/DocPane.tsx";
import { payBrief, PLACE, ReqBar, ScoreNum } from "../../components/FitBreakdown.tsx";
import { APPLIED_STAGES, askWhy, TriageButtons } from "../../components/Triage.tsx";
import { showError } from "../../components/Toast.tsx";
import { CopyButton, Dot, Empty, Hit, Logo, PlaceIcon, tone } from "../../components/ui.tsx";
import { appliedHereDays, fmtDate, FIT_ORDER, ofKind, postStatus, statusOf, store, today } from "../../lib/client.ts";
import { byFit, payMax, ratio, score } from "../../lib/rank.ts";
import type { Item } from "../../lib/types.ts";

const TABS: [string, string, string[] | null][] = [
  ["new", "New", ["new"]],
  ["shortlist", "Shortlist", ["shortlist"]],
  ["active", "In process", ["applied", "talking", "interviewing", "offer"]],
  ["closed", "Closed", ["rejected", "ghosted", "dropped", "closed"]],
  ["all", "All", null],
];
// Search result groups follow the pipeline, furthest along first, then the closed stages.
const STAGE_ORDER = ["offer", "interviewing", "talking", "applied", "shortlist", "new", "rejected", "ghosted", "dropped", "closed"];
const FITS = ["strong", "maybe", "unchecked", "poor"];
const DEFAULT_FITS = ["strong", "maybe", "unchecked"];
const SORTS: [string, string][] = [
  ["fit", "Posting"],
  ["score", "Score"],
  ["reqs", "Reqs"],
  ["pay", "Base"],
  ["place", ""],
];
const AGES: [string, string][] = [
  ["", "Any"],
  ["3", "3d"],
  ["7", "7d"],
];
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// The last date anything happened on a posting: its newest `## Log` line or its applied date.
const updated = (i: Item) => [i.applied ?? "", ...(i.log ?? []).map((l) => l.date)].reduce((a, b) => (b > a ? b : a), "");
// Relative-time group for a YYYY-MM-DD date, so the In process tab reads as recent progress first.
function bucket(d: string) {
  if (!d) return "No updates";
  const n = Math.round((Date.parse(today()) - Date.parse(d)) / 864e5);
  return n <= 0 ? "Today" : n === 1 ? "Yesterday" : n <= 7 ? "Last 7 days" : n <= 30 ? "Last 30 days" : "Older";
}

const PLACE_ORDER = { remote: 0, hybrid: 1, unknown: 2, onsite: 3 };
const fitKey = (f: string) => (f === "unknown" ? "unchecked" : f);

const BY: Record<string, (a: Item, b: Item) => number> = {
  fit: byFit,
  reqs: (a, b) => ratio(b) - ratio(a) || (FIT_ORDER[a.fit] ?? 3) - (FIT_ORDER[b.fit] ?? 3),
  score: (a, b) => score(b) - score(a) || BY.fit(a, b),
  pay: (a, b) => payMax(b) - payMax(a),
  place: (a, b) => PLACE_ORDER[a.measures?.place ?? "unknown"] - PLACE_ORDER[b.measures?.place ?? "unknown"] || BY.fit(a, b),
  updated: (a, b) => updated(b).localeCompare(updated(a)) || BY.fit(a, b),
  found: (a, b) => b.date.localeCompare(a.date) || BY.fit(a, b),
};

export default function Postings() {
  const [params, setParams] = useSearchParams();
  const p = (k: string) => ((params[k] as string) ?? "").trim();
  const all = createMemo(() => (store.index()?.items ?? []).filter((i) => i.kind === "posting"));

  // `status` is a tab id or a single stage (Today links to ?status=applied).
  const tab = () => p("status") || "new";
  const stages = () => TABS.find((t) => t[0] === tab())?.[2] ?? (tab() === "all" ? null : [tab()]);
  // A search spans every stage and fit: the tab and the fit toggles do not limit it. Found still does.
  const searching = () => !!p("q");
  const inStages = (i: Item, st: string[] | null) => !st || st.includes(statusOf(i));
  const inTab = (i: Item) => searching() || inStages(i, stages());
  const fits = () => (p("fit") === "all" || p("poor") === "1" ? FITS : p("fit") ? p("fit").split(",") : DEFAULT_FITS);
  const toggleFit = (f: string) => {
    const cur = fits();
    const next = cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f];
    setParams({ fit: next.length === FITS.length ? "all" : next.join(",") || undefined, poor: undefined });
  };
  const inFits = (i: Item) => searching() || fits().includes(fitKey(i.fit));

  const inScope = createMemo(() => {
    const q = p("q").toLowerCase();
    const since = p("age") ? daysAgo(Number(p("age"))) : "";
    return all().filter((i) => (!q || `${i.companyName} ${i.title} ${i.why} ${i.remote} ${i.comp}`.toLowerCase().includes(q)) && (!since || i.date >= since));
  });
  // In process sorts by the last update and groups rows by relative time. Other tabs and search sort by fit.
  const defSort = () => (!searching() && tab() === "active" ? "updated" : "fit");
  const sort = () => p("sort") || defSort();
  // The header over a row: its stage in a search, else its relative time when sorted by last update.
  const groupOf = (i: Item) => (searching() ? cap(statusOf(i)) : sort() === "updated" ? bucket(updated(i)) : "");
  const list = createMemo(() => {
    const by = BY[sort()] ?? BY.fit;
    const stage = (i: Item) => STAGE_ORDER.indexOf(statusOf(i));
    const rows = inScope().filter((i) => inTab(i) && inFits(i));
    return rows.sort(searching() ? (a, b) => stage(a) - stage(b) || by(a, b) : by);
  });
  const groupCount = createMemo(() => {
    const m = new Map<string, number>();
    for (const i of list()) m.set(groupOf(i), (m.get(groupOf(i)) ?? 0) + 1);
    return m;
  });
  // Search, Found, and fit toggles other than the default. "Clear all filters" puts all three back.
  const filtered = () => !!p("q") || !!p("age") || !!p("fit") || p("poor") === "1";
  const clearFilters = () => setParams({ q: undefined, age: undefined, fit: undefined, poor: undefined });
  const hiddenCount = () => all().filter((i) => inTab(i) && DEFAULT_FITS.includes(fitKey(i.fit))).length - list().length;
  const tabCount = (t: string[] | null) => inScope().filter((i) => inStages(i, t) && inFits(i)).length;
  const fitCount = (f: string) => inScope().filter((i) => inTab(i) && fitKey(i.fit) === f).length;

  const sel = () => p("sel") || list()[0]?.path || "";
  const selItem = () => all().find((i) => i.path === sel());
  const unchecked = () => list().filter((i) => !i.measures?.reqs.total && i.fit !== "poor").slice(0, 10);

  // After a triage move, step to the next row if this one leaves the tab.
  const advance = (status: string) => {
    const cur = sel();
    if (!searching() && stages() && !stages()!.includes(status)) {
      const at = list().findIndex((i) => i.path === cur);
      const next = list()[at + 1] ?? list()[at - 1];
      setParams({ sel: next?.path });
    } else setParams({ sel: cur });
  };
  const move = (d: number) => {
    const at = list().findIndex((i) => i.path === sel());
    const next = list()[Math.min(Math.max(at + d, 0), list().length - 1)];
    if (next) setParams({ sel: next.path });
  };
  const triage = async (s: string) => {
    const i = selItem();
    if (!i || APPLIED_STAGES.includes(statusOf(i))) return;
    const next = statusOf(i) === s ? "new" : s;
    const r = await askWhy(i.path, next);
    if (!r) return;
    advance(next);
    postStatus(i.path, next, r.why).catch((err) => showError(err.message));
  };

  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || t.closest("input, select, textarea")) return;
    const k = e.key.toLowerCase();
    if (k === "j" || e.key === "ArrowDown") move(1);
    else if (k === "k" || e.key === "ArrowUp") move(-1);
    else if (k === "s") triage("shortlist");
    else if (k === "x") triage("dropped");
    else if (k === "a") triage("applied");
    else if (k === "o" && selItem()?.url) window.open(selItem()!.url, "_blank");
    else return;
    e.preventDefault();
  };
  onMount(() => window.addEventListener("keydown", onKey));
  onCleanup(() => typeof window !== "undefined" && window.removeEventListener("keydown", onKey));
  createEffect(() => {
    const s = sel();
    if (s) requestAnimationFrame(() => document.querySelector(`[data-path="${CSS.escape(s)}"]`)?.scrollIntoView({ block: "nearest" }));
  });

  return (
    <div class="desk">
      <section class="desk-list">
        <div class="desk-head">
          <nav class="tabs">
            <For each={TABS}>
              {([id, label, st]) => (
                <button class="tab" classList={{ on: !searching() && (tab() === id || (!TABS.some((t) => t[0] === tab()) && !!st?.includes(tab()))) }} onClick={() => setParams({ status: id === "new" ? undefined : id, q: undefined, sel: undefined, sort: undefined })}>
                  {label} <span class="count">{tabCount(st)}</span>
                </button>
              )}
            </For>
            <span class="muted small age-label">Found</span>
            <span class="seg-group age" role="group" aria-label="Found within">
              <For each={AGES}>
                {([v, label]) => (
                  <button class="seg" classList={{ on: p("age") === v }} onClick={() => setParams({ age: v || undefined })}>
                    {label}
                  </button>
                )}
              </For>
            </span>
          </nav>
          <div class="desk-filters">
            <span class="filter-wrap">
              <input class="filter-input" classList={{ active: !!p("q") }} placeholder="Filter postings" value={p("q")} onInput={(e) => setParams({ q: e.currentTarget.value || undefined })} />
              <Show when={p("q")}>
                <button class="filter-x" aria-label="Clear search" title="Clear search" onClick={() => setParams({ q: undefined })}>
                  ×
                </button>
              </Show>
            </span>
            <span class="fit-toggles">
              <For each={FITS}>
                {(f) => (
                  <button class="link-toggle" classList={{ on: fits().includes(f) }} disabled={searching()} title={searching() ? "Search shows every fit" : undefined} onClick={() => toggleFit(f)}>
                    <Dot tone={tone(f)} /> {cap(f)} <span class="muted">{fitCount(f)}</span>
                  </button>
                )}
              </For>
            </span>
          </div>
        </div>
        <div class="desk-scroll">
        <Show
          when={list().length}
          fallback={
            !ofKind("posting").length ? <StartHere page="postings" /> :
            <Empty>
              {searching() ? `No postings match "${p("q")}"${p("age") ? ` in the last ${p("age")} days` : " in any status"}.` : "No postings in this tab with the selected fits."}{" "}
              <Show when={filtered()}>
                <button class="text-btn" onClick={clearFilters}>
                  Clear all filters
                </button>
              </Show>
            </Empty>
          }
        >
          <table class="table grid">
            <thead>
              <tr>
                <th />
                <For each={SORTS}>
                  {([k, label]) => (
                    <th classList={{ sorted: sort() === k, num: k === "pay" || k === "score" }} onClick={() => setParams({ sort: k === defSort() ? undefined : k })}>
                      {label}
                    </th>
                  )}
                </For>
              </tr>
            </thead>
            <tbody>
              <For each={list()}>
                {(i, n) => {
                  const pay = () => payBrief(i.measures);
                  const st = () => statusOf(i);
                  const head = () => (n() === 0 || groupOf(list()[n() - 1]) !== groupOf(i) ? groupOf(i) : "");
                  return (
                    <>
                    <Show when={head()}>
                      <tr class="bucket-row">
                        <td colspan={6}>
                          {head()} <span class="count">{groupCount().get(head())}</span>
                        </td>
                      </tr>
                    </Show>
                    <tr data-path={i.path} classList={{ selected: sel() === i.path, dim: i.fit === "poor" || st() === "dropped" }} onClick={() => setParams({ sel: i.path })}>
                      <td class="c-logo">
                        <Logo slug={i.company} name={i.companyName} size={28} fit={i.fit} />
                      </td>
                      <td>
                        <div class="r-title">
                          <Hit text={i.title} q={p("q")} />
                        </div>
                        <div class="muted small">
                          <Hit text={i.companyName ?? ""} q={p("q")} />
                          <Show when={!i.applied && appliedHereDays(i.company, i.path) !== null}>
                            {" · "}
                            <span class="applied-here" title="You applied to another posting at this company">
                              applied here {appliedHereDays(i.company, i.path)}d ago
                            </span>
                          </Show>
                          <Show when={st() !== "new"}>
                            {" · "}
                            <span class={`stage-tag st-${st()}`}>{st()}</span>
                          </Show>
                          <Show when={(searching() || sort() === "updated") && updated(i)}>
                            {" · "}
                            <span class="nowrap" title={i.log?.at(-1)?.text}>{fmtDate(updated(i))}</span>
                          </Show>
                        </div>
                      </td>
                      <td class="num">
                        <ScoreNum s={i.measures?.score} />
                      </td>
                      <td>
                        <ReqBar m={i.measures} width={52} />
                      </td>
                      <td class={`nowrap num tone-${pay().tone}`}>{pay().text}</td>
                      <td class="c-place">
                        <PlaceIcon place={i.measures?.place} where={i.remote} />
                      </td>
                    </tr>
                    </>
                  );
                }}
              </For>
            </tbody>
          </table>
          <Show when={filtered()}>
            <div class="filter-note">
              <span>
                <Show
                  when={searching()}
                  fallback={hiddenCount() > 0 ? `Filters hide ${hiddenCount()} ${hiddenCount() === 1 ? "posting" : "postings"} in this tab` : "Filters are on"}
                >
                  Searching all statuses and fits · {list().length} {list().length === 1 ? "match" : "matches"} for “{p("q")}”
                  <Show when={p("age")}> · found in the last {p("age")} days</Show>
                </Show>
              </span>
              <button class="btn btn-sm" onClick={clearFilters}>
                Clear all filters
              </button>
            </div>
          </Show>
        </Show>
        </div>
        <div class="desk-foot">
          <span class="muted small">
            <kbd>J</kbd>
            <kbd>K</kbd> move <kbd>S</kbd> shortlist <kbd>X</kbd> drop <kbd>A</kbd> applied <kbd>O</kbd> open
          </span>
          <Show when={unchecked().length}>
            <CopyButton
              class="btn small-btn"
              label={`Copy fit-check prompt (${unchecked().length})`}
              text={() => `Use the fit-check skill on these postings, in order. Run \`pnpm jh check\` after each.\n${unchecked().map((i) => `- ${i.path}`).join("\n")}`}
            />
          </Show>
        </div>
      </section>
      <section class="detail-pane">
        <Show when={sel()} fallback={<Empty>Select a posting.</Empty>}>
          {(_p) => (
            <DocPane
              path={sel()}
              actions={() => (
                <Show when={selItem()}>
                  {(i) => (
                    <TriageButtons path={sel()} status={statusOf(i())} keys onDone={advance} />
                  )}
                </Show>
              )}
            />
          )}
        </Show>
      </section>
    </div>
  );
}
