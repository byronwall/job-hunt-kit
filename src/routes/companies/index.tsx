import { StartHere } from "../../components/StartHere.tsx";
import { useSearchParams } from "@solidjs/router";
import { createEffect, createMemo, createSignal, For, on, Show, untrack } from "solid-js";
import { DocPane } from "../../components/DocPane.tsx";
import { FactChips } from "../../components/Facts.tsx";
import { Popover } from "../../components/Popover.tsx";
import { COMPANY_STAGES, StageSelect } from "../../components/Triage.tsx";
import { Dot, Empty, Hit, Logo } from "../../components/ui.tsx";
import { FIT_ORDER, ofKind, statusOf } from "../../lib/client.ts";
import { reachFirst } from "../../lib/rank.ts";
import type { Item, Reach } from "../../lib/types.ts";
import "../../components/filters.css";
import "../../components/companies.css";

// Where the user stands with a company, from its postings. The first that applies wins.
type Stand = "live" | "applied" | "open" | "closed" | "none";
const STANDS: { id: Stand; tab: string; head: string }[] = [
  { id: "live", tab: "Live", head: "Live application" },
  { id: "applied", tab: "Applied", head: "Applied, awaiting reply" },
  { id: "open", tab: "Open", head: "Open postings" },
  { id: "closed", tab: "Closed", head: "Closed only" },
  { id: "none", tab: "No posts", head: "No postings" },
];
const LIVE = ["offer", "interviewing", "talking"];
const OPEN = ["new", "shortlist"];
// Furthest stage first: an application row shows the best one the company has reached.
const APPLICATION_STAGES = [...LIVE, "applied", "ghosted", "rejected"];
const STAGE_RANK = [...APPLICATION_STAGES, "closed", "dropped"];

const REACHES = ["checked", "snapshot", "none", "unchecked"] as const;
const REACH_LABEL: Record<string, string> = { checked: "Checked", snapshot: "Snapshot", none: "No route", unchecked: "To check" };
const reachKey = (r?: Reach) => r || "unchecked";

const UNTAGGED = "untagged";
const BATCH = 150; // rows rendered at a time; more arrive as the list scrolls

type Row = {
  c: Item; // a plain copy: reads through the store proxy cost about 40x
  stand: Stand;
  open: number;
  applications: number;
  latest: string;
  tags: string[];
  people: string[]; // names with a route in
  text: string;
};

const fmt = new Intl.NumberFormat("en-US");
// A count that keeps room for the largest value it can show, so nothing moves when it changes.
function Count(props: { n: number; max: number }) {
  return (
    <span class="cos-n" style={{ "min-width": `${fmt.format(props.max).length}ch` }}>
      {fmt.format(props.n)}
    </span>
  );
}

export default function Companies() {
  const [params, setParams] = useSearchParams();
  const param = (k: string) => createMemo(() => ((params[k] as string) ?? "").trim());
  const q = param("q");
  const poor = param("poor");
  const people = param("people");
  const stand = param("stand");
  const tagParam = param("tags");
  const selParam = param("sel");
  const showPoor = () => poor() === "1";
  const picked = createMemo(() => new Set(tagParam().split(",").filter(Boolean)));

  // One pass over postings and one over companies per index change.
  const data = createMemo(() => {
    const byCompany = new Map<string, { open: number; stages: string[]; applications: string[] }>();
    for (const p of ofKind("posting")) {
      const slug = p.company;
      if (!slug) continue;
      const at = byCompany.get(slug) ?? byCompany.set(slug, { open: 0, stages: [], applications: [] }).get(slug)!;
      const status = statusOf(p);
      at.stages.push(status);
      if (OPEN.includes(status)) at.open++;
      if (p.applied || APPLICATION_STAGES.includes(status)) at.applications.push(status);
    }
    const rows: Row[] = ofKind("company").map((item) => {
      const c = { ...item };
      const at = byCompany.get(c.slug);
      const stages = at?.stages ?? [];
      const at_ = (list: string[]) => stages.some((s) => list.includes(s));
      return {
        c,
        stand: at_(LIVE) ? "live" : at_(["applied"]) ? "applied" : at_(OPEN) ? "open" : stages.length ? "closed" : "none",
        open: at?.open ?? 0,
        applications: at?.applications.length ?? 0,
        latest: [...(at?.applications ?? [])].sort((a, b) => STAGE_RANK.indexOf(a) - STAGE_RANK.indexOf(b))[0] ?? "",
        tags: [...(c.tags ?? [])],
        people: (c.routes ?? []).filter((r) => r.route !== "none").map((r) => r.name),
        text: `${c.title} ${c.why} ${c.flags.join(" ")}`.toLowerCase(),
      };
    });
    const order = (s: Stand) => STANDS.findIndex((x) => x.id === s);
    rows.sort(
      (a, b) =>
        order(a.stand) - order(b.stand) ||
        Number(statusOf(b.c) === "pursue") - Number(statusOf(a.c) === "pursue") ||
        (FIT_ORDER[a.c.fit] ?? 3) - (FIT_ORDER[b.c.fit] ?? 3) ||
        reachFirst(a.c, b.c) ||
        a.c.title.localeCompare(b.c.title),
    );

    // Unfiltered totals: they fix the tag order and the width of every count.
    const standTotal = Object.fromEntries(STANDS.map((s) => [s.id, 0])) as Record<Stand, number>;
    const tagTotal = new Map<string, number>([[UNTAGGED, 0]]);
    const reachTotal = Object.fromEntries(REACHES.map((r) => [r, 0])) as Record<string, number>;
    let poorTotal = 0;
    for (const r of rows) {
      standTotal[r.stand]++;
      reachTotal[reachKey(r.c.reach)]++;
      if (r.c.fit === "poor") poorTotal++;
      for (const t of r.tags.length ? r.tags : [UNTAGGED]) tagTotal.set(t, (tagTotal.get(t) ?? 0) + 1);
    }
    const tagOrder = [...tagTotal.keys()].sort((a, b) => Number(b === UNTAGGED) - Number(a === UNTAGGED) || tagTotal.get(b)! - tagTotal.get(a)! || a.localeCompare(b));
    return { rows, byPath: new Map(rows.map((r) => [r.c.path, r])), standTotal, reachTotal, tagTotal, tagOrder, poorTotal };
  });

  // The rows on screen and every count, in one pass. Each count applies all filters except its own.
  const view = createMemo(() => {
    const text = q().toLowerCase();
    const tags = picked();
    const list: Row[] = [];
    const standCount = Object.fromEntries(STANDS.map((s) => [s.id, 0])) as Record<Stand, number>;
    const tagCount = new Map<string, number>();
    const reachCount = Object.fromEntries(REACHES.map((r) => [r, 0])) as Record<string, number>;
    let allStands = 0;
    let allReach = 0;
    let poorCount = 0;
    for (const r of data().rows) {
      if (text && !r.text.includes(text)) continue;
      const reach = reachKey(r.c.reach);
      const inStand = !stand() || r.stand === stand();
      const inPeople = !people() || reach === people();
      const inTags = !tags.size || (r.tags.length ? r.tags.some((t) => tags.has(t)) : tags.has(UNTAGGED));
      if (r.c.fit === "poor") {
        if (inStand && inPeople && inTags) poorCount++;
        if (!showPoor()) continue;
      }
      if (inPeople && inTags) (standCount[r.stand]++, allStands++);
      if (inStand && inPeople) for (const t of r.tags.length ? r.tags : [UNTAGGED]) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
      if (inStand && inTags) (reachCount[reach]++, allReach++);
      if (inStand && inPeople && inTags) list.push(r);
    }
    return { list, paths: list.map((r) => r.c.path), standCount, tagCount, reachCount, allStands, allReach, poorCount };
  });

  const filtered = () => !!(q() || stand() || people() || tagParam() || showPoor());
  const clear = () => setParams({ q: undefined, stand: undefined, people: undefined, tags: undefined, poor: undefined });
  const toggleTag = (tag: string) => {
    const next = new Set(picked());
    next.has(tag) ? next.delete(tag) : next.add(tag);
    setParams({ tags: [...next].join(",") || undefined });
  };

  const sel = () => selParam() || view().paths[0] || "";

  // Render the list in batches, so a filter click stays fast with 1,000+ companies.
  let scroller!: HTMLDivElement;
  const [limit, setLimit] = createSignal(BATCH);
  const shown = createMemo(() => view().paths.slice(0, limit()));
  const onScroll = () => {
    if (limit() < view().paths.length && scroller.scrollTop + scroller.clientHeight > scroller.scrollHeight - 800) setLimit((n) => n + BATCH);
  };
  const filterKey = createMemo(() => JSON.stringify([q(), poor(), people(), stand(), tagParam()]));
  createEffect(
    on(
      filterKey,
      () => {
        setLimit(BATCH);
        scroller.scrollTop = 0;
      },
      { defer: true },
    ),
  );
  // A link or a reload with ?sel= brings that row into view, once.
  let located = false;
  createEffect(() => {
    const paths = view().paths;
    if (located || !paths.length) return;
    located = true;
    const path = untrack(selParam);
    const at = paths.indexOf(path);
    if (at < 0) return;
    if (at >= untrack(limit)) setLimit(at + BATCH);
    requestAnimationFrame(() => scroller.querySelector(`[data-path="${CSS.escape(path)}"]`)?.scrollIntoView({ block: "center" }));
  });

  return (
    <div class="split cos-split">
      <section class="list-pane cos-list">
        <div class="cos-head">
          <nav class="tabs cos-tabs" aria-label="Where I stand">
            <button class="tab" classList={{ on: !stand() }} onClick={() => setParams({ stand: undefined, sel: undefined })}>
              All <Count n={view().allStands} max={data().rows.length} />
            </button>
            <For each={STANDS}>
              {(s) => (
                <button class="tab" classList={{ on: stand() === s.id }} title={s.head} onClick={() => setParams({ stand: s.id, sel: undefined })}>
                  {s.tab} <Count n={view().standCount[s.id]} max={data().standTotal[s.id]} />
                </button>
              )}
            </For>
          </nav>
          <div class="cos-filters">
            <span class="filter-wrap">
              <input class="filter-input" classList={{ active: !!q() }} aria-label="Filter companies" placeholder="Filter companies" value={q()} onInput={(e) => setParams({ q: e.currentTarget.value || undefined })} />
              <Show when={q()}>
                <button class="filter-x" aria-label="Clear search" onClick={() => setParams({ q: undefined })}>
                  ×
                </button>
              </Show>
            </span>
            <Filters
              order={data().tagOrder}
              totals={data().tagTotal}
              counts={view().tagCount}
              picked={picked()}
              toggle={toggleTag}
              total={data().rows.length}
              peopleTotals={data().reachTotal}
              people={people()}
              peopleCounts={view().reachCount}
              peopleAll={view().allReach}
              setPeople={(r) => setParams({ people: r || undefined, sel: undefined })}
              poor={showPoor()}
              poorCount={view().poorCount}
              poorTotal={data().poorTotal}
              setPoor={(on) => setParams({ poor: on ? "1" : undefined })}
              clear={() => setParams({ tags: undefined, people: undefined, poor: undefined })}
            />
          </div>
        </div>

        <div class="cos-scroll" ref={scroller} onScroll={onScroll}>
          <div class="cos-cols">
            <span class="cos-summary">
              <span>
                <strong>{fmt.format(view().list.length)}</strong> of {fmt.format(data().rows.length)} companies
              </span>
              <Show when={filtered()}>
                <button class="text-btn" onClick={clear}>
                  Clear filters
                </button>
              </Show>
            </span>
            <span class="cos-num">Open</span>
            <span>Applications</span>
            <span>People</span>
          </div>
          <Show
            when={view().list.length}
            fallback={
              !ofKind("company").length ? <StartHere page="companies" /> :
              <Empty>
                No companies match.{" "}
                <Show when={filtered()}>
                  <button class="text-btn" onClick={clear}>
                    Clear filters
                  </button>
                </Show>
              </Empty>
            }
          >
            <ul class="rows">
              <For each={shown()}>
                {(path, n) => {
                  const row = createMemo((prev?: Row) => data().byPath.get(path) ?? prev!);
                  const c = () => row().c;
                  const find = () => q().toLowerCase();
                  const inWhy = () => !!find() && c().why.toLowerCase().includes(find());
                  // Concerns are searched but not shown, so a row that matched only there says which one.
                  const concern = () => (find() && !inWhy() && !c().title.toLowerCase().includes(find()) ? c().flags.find((f) => f.toLowerCase().includes(find())) : undefined);
                  const st = () => statusOf(c());
                  const head = () => !stand() && (n() === 0 || data().byPath.get(shown()[n() - 1])?.stand !== row().stand);
                  return (
                    <>
                      <Show when={head()}>
                        <li class="cos-group">
                          {STANDS.find((s) => s.id === row().stand)!.head} <span class="count">{fmt.format(view().standCount[row().stand])}</span>
                        </li>
                      </Show>
                      <li class="cos-item">
                        <button class="row-btn cos-row" data-path={path} classList={{ selected: sel() === path, dim: c().fit === "poor" }} onClick={() => setParams({ sel: path })}>
                          <Logo slug={c().slug} name={c().title} size={28} fit={c().fit} />
                          <span class="cos-main">
                            <span class="cos-line">
                              <span class="cos-name">
                                <Hit text={c().title} q={q()} />
                              </span>
                              <Show when={st() !== "watch"}>
                                <span class={`stage-tag cos-stage st-${st()}`}>{st()}</span>
                              </Show>
                              <FactChips facts={c().facts} size={c().size} stage={c().stage} />
                            </span>
                            <span class="muted small cos-why" classList={{ full: inWhy() }}>
                              <Hit text={c().why} q={q()} />
                            </span>
                            <Show when={concern()}>
                              {(text) => (
                                <span class="muted small">
                                  Concern: <Hit text={text()} q={q()} />
                                </span>
                              )}
                            </Show>
                          </span>
                          <span class="cos-num">
                            <Show when={row().open} fallback={<span class="faint">–</span>}>
                              <strong>{row().open}</strong>
                            </Show>
                          </span>
                          <span class="cos-apps">
                            <Show when={row().applications} fallback={<span class="faint">–</span>}>
                              applied {row().applications}
                              <Show when={row().latest !== "applied"}>
                                {" · "}
                                <span class={`stage-tag st-${row().latest}`}>{row().latest}</span>
                              </Show>
                            </Show>
                          </span>
                          <span class="cos-route">
                            <Show
                              when={row().people.length}
                              fallback={<span class="faint">{c().reach === "none" ? "no route" : "–"}</span>}
                            >
                              <span class={`route-tag rt-${c().reach === "checked" ? "good" : "warn"}`} title={`${c().reach === "checked" ? "" : "Old snapshot: "}${row().people.join(", ")}`}>
                                {row().people.length} {row().people.length === 1 ? "person" : "people"}
                              </span>
                            </Show>
                          </span>
                        </button>
                      </li>
                    </>
                  );
                }}
              </For>
            </ul>
          </Show>
        </div>
      </section>
      <section class="detail-pane">
        <Show when={sel()}>
          {(_p) => (
            <DocPane
              path={sel()}
              actions={() => (
                <Show when={data().byPath.get(sel())}>{(r) => <StageSelect path={sel()} status={statusOf(r().c)} stages={COMPANY_STAGES} />}</Show>
              )}
            />
          )}
        </Show>
      </section>
    </div>
  );
}

type FilterProps = {
  order: string[];
  totals: Map<string, number>;
  counts: Map<string, number>;
  picked: Set<string>;
  toggle: (tag: string) => void;
  total: number;
  peopleTotals: Record<string, number>;
  people: string;
  peopleCounts: Record<string, number>;
  peopleAll: number;
  setPeople: (reach: string) => void;
  poor: boolean;
  poorCount: number;
  poorTotal: number;
  setPoor: (on: boolean) => void;
  clear: () => void;
};

// Tags, people route, and poor fit behind one button that names what is on.
// Tag order comes from the unfiltered totals, so an option never changes place.
function Filters(props: FilterProps) {
  const [open, setOpen] = createSignal(false);
  const [find, setFind] = createSignal("");
  let root!: HTMLDivElement;
  let button!: HTMLButtonElement;
  const active = () => [...props.picked, ...(props.people ? [`People: ${REACH_LABEL[props.people] ?? props.people}`] : []), ...(props.poor ? ["Poor fit"] : [])];
  const found = () => props.order.filter((t) => t.includes(find().trim().toLowerCase()));
  const close = () => (setOpen(false), button.focus());
  const clear = () => (props.clear(), button.focus());
  return (
    <div class="cos-filter" ref={root}>
      <div class="cos-trigger" classList={{ on: !!active().length }}>
        <button ref={button} type="button" class="cos-trigger-main" aria-haspopup="dialog" aria-expanded={open()} title={active().join(", ") || undefined} onClick={() => (setFind(""), setOpen(!open()))}>
          <span class="cos-trigger-label">Filters</span>
          <Show when={active().length}>
            <span class="cos-trigger-n">{active().length}</span>
          </Show>
          <span class="cos-trigger-names">{active().join(", ") || "tags, people, poor fit"}</span>
          <span class="cos-caret" aria-hidden="true">
            ▾
          </span>
        </button>
        <button type="button" class="cos-trigger-x" aria-label="Clear filters" title="Clear tags, people, and poor fit" onClick={clear}>
          ×
        </button>
      </div>
      <Show when={open()}>
        <Popover class="cos-pop" role="dialog" aria-label="Filters" anchor={root.parentElement!} trigger={root} onClose={(why) => (why === "esc" ? close() : setOpen(false))}>
          <div class="cos-pop-facets">
            <span class="cos-pop-label">People</span>
            <span class="cos-choices" role="group" aria-label="People route">
              <For each={["", ...REACHES]}>
                {(r) => (
                  <button type="button" class="cos-opt" classList={{ on: props.people === r }} aria-pressed={props.people === r} onClick={() => props.setPeople(r)}>
                    <span class="cos-opt-label">{r ? REACH_LABEL[r] : "Any"}</span>
                    <Count n={r ? props.peopleCounts[r] : props.peopleAll} max={r ? props.peopleTotals[r] : props.total} />
                  </button>
                )}
              </For>
            </span>
            <span class="cos-pop-label">Poor fit</span>
            <span class="cos-choices">
              <button type="button" class="cos-opt" classList={{ on: props.poor }} aria-pressed={props.poor} aria-label="Show poor fit" onClick={() => props.setPoor(!props.poor)}>
                <Dot tone="bad" />
                <span class="cos-opt-label">Show</span>
                <Count n={props.poorCount} max={props.poorTotal} />
              </button>
            </span>
          </div>
          <div class="cos-pop-top">
            <input ref={(el) => queueMicrotask(() => el.focus())} class="filter-input" aria-label="Find a tag" placeholder={`Find among ${fmt.format(props.order.length - 1)} tags`} value={find()} onInput={(e) => setFind(e.currentTarget.value)} />
          </div>
          <div class="cos-pop-list" role="group" aria-label="Sector tags">
            <For each={found()} fallback={<span class="muted small">No tag matches.</span>}>
              {(tag) => (
                <button type="button" class="cos-opt" classList={{ on: props.picked.has(tag), zero: !props.counts.get(tag) }} aria-pressed={props.picked.has(tag)} title={tag} onClick={() => props.toggle(tag)}>
                  <span class="cos-opt-label">
                    <Hit text={tag} q={find()} />
                  </span>
                  <Count n={props.counts.get(tag) ?? 0} max={props.totals.get(tag) ?? 0} />
                  <span class="cos-check" aria-hidden="true">
                    {props.picked.has(tag) ? "✓" : ""}
                  </span>
                </button>
              )}
            </For>
          </div>
          <div class="cos-pop-foot">
            <button type="button" class="btn btn-sm" disabled={!active().length} onClick={clear}>
              Clear filters
            </button>
          </div>
        </Popover>
      </Show>
    </div>
  );
}
