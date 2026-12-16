import { StartHere } from "../../components/StartHere.tsx";
import { A } from "@solidjs/router";
import { createMemo, For, Show } from "solid-js";
import { FitMix, LogoStack } from "../../components/RunBits.tsx";
import { CopyButton, Empty } from "../../components/ui.tsx";
import { fmtDate, FIT_ORDER, inRun, ofKind, store } from "../../lib/client.ts";
import type { Item, Queued } from "../../lib/types.ts";

const PROMPT = "Use the research-run skill: research <topic> companies for product, full-stack, frontend, and data-viz engineering roles.";

export default function ResearchIndex() {
  const runs = createMemo(() =>
    ofKind("research")
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title))
      .map((r) => {
        const its = inRun(r.slug);
        const of = (k: string) => its.filter((i) => i.kind === k);
        const companies = of("company");
        return {
          r,
          companies: companies.length,
          postings: of("posting"),
          sources: of("source").length,
          top: companies.slice().sort((a, b) => (FIT_ORDER[a.fit] ?? 3) - (FIT_ORDER[b.fit] ?? 3) || a.title.localeCompare(b.title)).slice(0, 5) as Item[],
        };
      })
  );
  const queue = () => store.index()?.queue ?? [];
  const groups = createMemo(() => {
    const m = new Map<string, Queued[]>();
    for (const q of queue()) m.set(q.group, [...(m.get(q.group) ?? []), q]);
    return [...m].map(([name, items]) => ({ name, items }));
  });
  return (
    <div class="page research-index">
      <header class="ri-head">
        <h1>Research</h1>
        <span class="muted small">
          {runs().length} runs · each run is one agent search, with fit checked against your target
        </span>
        <CopyButton class="btn" label="Copy research prompt" text={() => PROMPT} />
      </header>
      <div class="ri-body">
        <section class="ri-runs" aria-label="Runs">
          <Show when={runs().length} fallback={<StartHere page="research" />}>
            <div class="ri-row ri-cols" aria-hidden="true">
              <span>Run</span>
              <span class="num">Companies</span>
              <span class="num">Postings</span>
              <span>Fit of postings</span>
              <span class="num">Date</span>
            </div>
            <For each={runs()}>
              {(x) => (
                <A href={`/research/${x.r.slug}`} class="ri-row">
                  <span class="ri-main">
                    <span class="ri-title">
                      {x.r.title}
                      <Show when={x.r.status === "running"}>
                        <span class="run-status st-running">
                          <span class="pulse" /> Running
                        </span>
                      </Show>
                    </span>
                    <Show when={x.r.summary || x.r.why}>
                      <span class="ri-sum">{x.r.summary || x.r.why}</span>
                    </Show>
                  </span>
                  <span class="num ri-co">
                    <LogoStack items={x.top} size={18} />
                    {x.companies || "–"}
                  </span>
                  <span class="num">{x.postings.length || "–"}</span>
                  <span>
                    <Show when={x.postings.length} fallback={<span class="faint small">{x.sources ? `${x.sources} source${x.sources === 1 ? "" : "s"}` : "report only"}</span>}>
                      <FitMix items={x.postings} />
                    </Show>
                  </span>
                  <span class="num muted">{fmtDate(x.r.date)}</span>
                </A>
              )}
            </For>
          </Show>
        </section>
        <Show when={queue().length}>
          <aside class="ri-queue" aria-label="Not yet run">
            <h2 class="eyebrow">
              Not yet run <span class="count">{queue().length}</span>
            </h2>
            <For each={groups()}>
              {(g) => (
                <>
                  <Show when={g.name !== "Queued"}>
                    <h3 class="queue-group">{g.name}</h3>
                  </Show>
                  <For each={g.items}>
                    {(q) => (
                      <div class="queue-item">
                        <div class="qi-main">
                          <strong>{q.title}</strong>
                          <p>{q.why}</p>
                        </div>
                        <CopyButton text={() => q.command || q.request || q.title} label={q.command ? "Copy command" : "Copy request"} />
                      </div>
                    )}
                  </For>
                </>
              )}
            </For>
          </aside>
        </Show>
      </div>
    </div>
  );
}
