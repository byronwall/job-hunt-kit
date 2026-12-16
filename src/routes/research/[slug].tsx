import { A, useParams, useSearchParams } from "@solidjs/router";
import { createMemo, createResource, For, Show } from "solid-js";
import { DocPane } from "../../components/DocPane.tsx";
import { payBrief, ReqBar } from "../../components/FitBreakdown.tsx";
import { TriageButtons } from "../../components/Triage.tsx";
import { Dot, Empty, Logo, tone } from "../../components/ui.tsx";
import { companyOf, fmtDate, FIT_ORDER, getDoc, inRun, ofKind, statusOf, store } from "../../lib/client.ts";
import { byFit } from "../../lib/rank.ts";
import type { Item } from "../../lib/types.ts";

const FITS = ["strong", "maybe", "poor"];
const fitKey = (f: string) => (f === "strong" || f === "maybe" || f === "poor" ? f : "unchecked");
const host = (u?: string) => {
  try {
    return u ? new URL(u).hostname.replace(/^www\./, "") : "";
  } catch {
    return "";
  }
};

type Group = { slug: string; company?: Item; name: string; fit: string; postings: Item[] };

export default function ResearchRun() {
  const route = useParams();
  const [params, setParams] = useSearchParams();
  const p = (k: string) => ((params[k] as string) ?? "").trim();
  const [readme] = createResource(() => `research/${route.slug}/README.md`, getDoc);
  const items = createMemo(() => inRun(route.slug ?? ""));
  const kinds = createMemo(() => {
    const m: Record<string, Item[]> = { company: [], posting: [], source: [] };
    for (const i of items()) m[i.kind]?.push(i);
    return m;
  });
  const of = (k: string) => kinds()[k] ?? [];
  // A run that saved only sources (an interview prep run) opens on its report, not on empty results.
  const tab = () => p("tab") || (store.index() && !of("company").length && !of("posting").length ? "report" : "results");
  // Memos on the raw strings, so a change to `sel` does not regroup the whole run.
  const fitParam = createMemo(() => p("fit"));
  const q = createMemo(() => p("q").toLowerCase());
  // Default hides poor fits, like the postings desk.
  const fits = createMemo(() => (fitParam() === "all" ? [...FITS, "unchecked"] : fitParam() ? fitParam().split(",") : ["strong", "maybe", "unchecked"]));
  // Postings per fit in this run, for the filter labels.
  const fitN = createMemo(() => {
    const m: Record<string, number> = {};
    for (const po of of("posting")) m[fitKey(po.fit)] = (m[fitKey(po.fit)] ?? 0) + 1;
    return m;
  });
  const toggleFit = (f: string) => {
    const cur = fits();
    const next = cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f];
    setParams({ fit: next.length === 4 ? "all" : next.join(",") || undefined });
  };
  const match = (i: Item) => !q() || `${i.title} ${i.companyName ?? ""} ${i.why} ${i.remote}`.toLowerCase().includes(q());

  // One row per company, its postings from this run nested under it, best fit first.
  const groups = createMemo(() => {
    const map = new Map<string, Group>();
    const get = (slug: string) => {
      if (!map.has(slug)) {
        const co = companyOf(slug);
        map.set(slug, { slug, company: co, name: co?.title ?? slug, fit: co?.fit ?? "unknown", postings: [] });
      }
      return map.get(slug)!;
    };
    for (const c of of("company")) get(c.slug);
    for (const po of of("posting")) if (po.company) get(po.company).postings.push(po);
    const out: Group[] = [];
    for (const g of map.values()) {
      const postings = g.postings.filter((x) => fits().includes(fitKey(x.fit)) && match(x)).sort(byFit);
      const coShown = fits().includes(fitKey(g.fit)) && (!g.company || match(g.company));
      if (postings.length || coShown) out.push({ ...g, postings });
    }
    const best = (g: Group) => Math.min(FIT_ORDER[g.fit] ?? 3, ...g.postings.map((x) => FIT_ORDER[x.fit] ?? 3));
    return out.sort((a, b) => best(a) - best(b) || b.postings.length - a.postings.length || a.name.localeCompare(b.name));
  });
  const sources = createMemo(() => of("source").filter(match));
  const shownPostings = () => groups().reduce((n, g) => n + g.postings.length, 0);
  const sel = () => p("sel");
  const pick = (path?: string) => setParams({ sel: path });
  const runItem = () => ofKind("research").find((i) => i.slug === route.slug);
  // A run that saved no companies, postings, or sources (communities, people) is just its report.
  const docOnly = () => !!store.index() && !items().length;
  const show = (t: string) => (docOnly() ? t === "report" : tab() === t);
  // Table of contents for doc-only runs: the report's h2 and h3 headings, in order.
  let article: HTMLElement | undefined;
  const toc = createMemo(() =>
    [...(readme()?.html ?? "").matchAll(/<h([23])[^>]*>([\s\S]*?)<\/h\1>/g)].map((m) => ({ level: Number(m[1]), text: m[2].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"') }))
  );
  const jump = (i: number) => article?.querySelectorAll("h2, h3")[i]?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div class="research" classList={{ "doc-only": docOnly() }}>
      <div class="research-main">
        <header class="run-head">
          <div class="rn-l1">
            <A href="/research" class="rn-crumb">
              Research
            </A>
            <span class="faint">/</span>
            <h1>{runItem()?.title ?? readme()?.meta.topic ?? route.slug}</h1>
            <span class={`run-status st-${runItem()?.status}`}>
              <Show when={runItem()?.status === "running"}>
                <span class="pulse" />
                Running ·{" "}
              </Show>
              {fmtDate(runItem()?.date ?? "")} · by {readme()?.meta.agent ?? "agent"}
            </span>
          </div>
          <Show when={runItem()?.summary}>
            <p class="rn-sum">{runItem()!.summary}</p>
          </Show>
          <Show when={!docOnly()}>
            <div class="rn-bar">
              <nav class="rn-tabs" aria-label="Views">
                <button class="ch-link" classList={{ here: tab() === "results" }} onClick={() => setParams({ tab: "results" })}>
                  <span class="ch-k">Results</span>
                  <span class="ch-n num">{groups().length}</span>
                  <span class="ch-hint">companies · {shownPostings()} postings</span>
                </button>
                <button class="ch-link" classList={{ here: tab() === "sources" }} onClick={() => setParams({ tab: "sources" })}>
                  <span class="ch-k">Sources</span>
                  <span class="ch-n num">{of("source").length || "–"}</span>
                </button>
                <button class="ch-link" classList={{ here: tab() === "report" }} onClick={() => setParams({ tab: "report" })}>
                  <span class="ch-k">Report</span>
                </button>
              </nav>
              <Show when={!show("report")}>
                <input class="filter-input" placeholder="Search this run" value={p("q")} onInput={(e) => setParams({ q: e.currentTarget.value || undefined })} />
              </Show>
              <Show when={tab() === "results"}>
                <span class="fit-toggles" aria-label="Fit of postings">
                  <For each={[...FITS, "unchecked"]}>
                    {(f) => (
                      <button class="link-toggle" classList={{ on: fits().includes(f) }} aria-pressed={fits().includes(f)} aria-label={`${f} fit`} onClick={() => toggleFit(f)}>
                        <Dot tone={tone(f)} /> <span class="ft-word">{f[0].toUpperCase() + f.slice(1)}</span> <span class="num faint">{fitN()[f] ?? 0}</span>
                      </button>
                    )}
                  </For>
                </span>
              </Show>
            </div>
          </Show>
        </header>

        <Show when={show("results")}>
          <Show when={groups().length} fallback={<Empty>{of("company").length || of("posting").length ? "Nothing matches. Turn on more fits or clear the search." : "This run saved no companies or postings. Its findings are in the report."}</Empty>}>
            <div class="groups">
              <For each={groups()}>
                {(g) => (
                  <section class="group" classList={{ dim: g.fit === "poor" && !g.postings.length }}>
                    <button class="group-head" classList={{ selected: !!g.company && sel() === g.company.path }} onClick={() => g.company && pick(g.company.path)}>
                      <Logo slug={g.slug} name={g.name} size={32} fit={g.fit} />
                      <span class="group-text">
                        <span class="group-name">
                          {g.name}
                          <Show when={g.company && statusOf(g.company) !== "watch"}>
                            <span class={`stage-tag st-${statusOf(g.company!)}`}> · {statusOf(g.company!)}</span>
                          </Show>
                        </span>
                        <Show when={g.company?.why}>
                          <span class="muted small">{g.company!.why}</span>
                        </Show>
                      </span>
                      <span class="muted small nowrap">{g.company?.remote}</span>
                    </button>
                    <Show when={g.postings.length}>
                      <ul class="group-postings">
                        <For each={g.postings}>
                          {(i) => {
                            const pay = () => payBrief(i.measures);
                            return (
                              <li classList={{ selected: sel() === i.path, dim: i.fit === "poor" || statusOf(i) === "dropped" }} onClick={() => pick(i.path)}>
                                <Dot tone={tone(i.fit)} title={`${i.fit} fit`} />
                                <span class="gp-title">{i.title}</span>
                                <ReqBar m={i.measures} width={48} />
                                <span class={`num small tone-${pay().tone}`}>{pay().text}</span>
                                <span onClick={(e) => e.stopPropagation()}>
                                  <TriageButtons path={i.path} status={statusOf(i)} small />
                                </span>
                              </li>
                            );
                          }}
                        </For>
                      </ul>
                    </Show>
                  </section>
                )}
              </For>
            </div>
          </Show>
        </Show>

        <Show when={show("sources")}>
          <Show when={sources().length} fallback={<Empty>This run saved no sources.</Empty>}>
            <ul class="sources">
              <For each={sources()}>
                {(s) => (
                  <li classList={{ selected: sel() === s.path }} onClick={() => pick(s.path)}>
                    <span class="src-kind">{s.status}</span>
                    <span class="src-main">
                      <span class="r-title">{s.title}</span>
                      <Show when={s.why}>
                        <span class="muted small">{s.why}</span>
                      </Show>
                    </span>
                    <Show when={s.url}>
                      <a href={s.url} target="_blank" rel="noreferrer" class="small" onClick={(e) => e.stopPropagation()}>
                        {host(s.url)} ↗
                      </a>
                    </Show>
                  </li>
                )}
              </For>
            </ul>
          </Show>
        </Show>

        <Show when={show("report")}>
          <Show when={readme()} fallback={<div class="muted pad">Loading…</div>}>
            <article ref={article} class="prose report" innerHTML={readme()!.html} />
          </Show>
        </Show>
      </div>
      <Show when={docOnly() && toc().length}>
        <nav class="run-toc" aria-label="Contents">
          <div class="run-toc-head">Contents</div>
          <For each={toc()}>
            {(h, i) => (
              <button class={`run-toc-item lvl-${h.level}`} title={h.text} onClick={() => jump(i())}>
                {h.text}
              </button>
            )}
          </For>
        </nav>
      </Show>
      <aside class="research-side detail-pane">
        <Show when={sel()} fallback={<Empty>Select a company, posting, or source to preview it here.</Empty>}>
          {(_p) => <DocPane path={sel()} highlight={p("q")} />}
        </Show>
      </aside>
    </div>
  );
}
