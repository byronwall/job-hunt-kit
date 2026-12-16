import { StartHere } from "../../components/StartHere.tsx";
import { useSearchParams } from "@solidjs/router";
import { createMemo, For, Show } from "solid-js";
import { ReviewChips, sentWith } from "../../components/Application.tsx";
import { DocPane } from "../../components/DocPane.tsx";
import { CopyButton, Empty } from "../../components/ui.tsx";
import { fmtDate, ofKind, statusOf, store } from "../../lib/client.ts";
import type { Item } from "../../lib/types.ts";

// Resumes and the reviews of them. A review (reviews/*.md) is one reviewer's read of one or more resumes;
// its checkbox items are what still needs folding into the resume, the claims, or the skill.
export default function Resumes() {
  const [params, setParams] = useSearchParams();
  const tab = () => ((params.tab as string) === "reviews" ? "reviews" : "resumes");
  const showRetired = () => params.retired === "1";
  const items = () => store.index()?.items ?? [];
  const resumes = createMemo(() => items().filter((i) => i.kind === "resume").sort((a, b) => b.date.localeCompare(a.date) || b.path.localeCompare(a.path)));
  const reviews = createMemo(() => items().filter((i) => i.kind === "review").sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title)));
  const list = () => (tab() === "reviews" ? reviews() : resumes().filter((r) => showRetired() || statusOf(r) !== "retired"));
  const target = (path?: string) => (path ? items().find((x) => x.path === path) : undefined);
  // With no ?sel, show the newest row, but keep it when a newer one arrives live.
  const sel = createMemo<string>((prev) => (params.sel as string) || (list().some((i) => i.path === prev) ? prev : list()[0]?.path) || "", "");
  const retired = () => resumes().filter((r) => statusOf(r) === "retired").length;
  const openItems = () => reviews().reduce((n, r) => n + (r.todo?.open ?? 0), 0);

  const ResumeRow = (p: { i: Item }) => (
    <span class="row-main">
      <span>
        {target(p.i.target)?.companyName ?? ""} {target(p.i.target)?.title ?? p.i.slug}
      </span>
      <span class="muted small">{[fmtDate(p.i.date), p.i.angle, statusOf(p.i) !== "draft" && statusOf(p.i)].filter(Boolean).join(" · ")}</span>
      <span class="ap-chips row-chips">
        <Show when={sentWith(p.i.path)}>
          <span class="mini mini-good">Sent</span>
        </Show>
        <ReviewChips resume={p.i.path} />
      </span>
    </span>
  );
  const ReviewRow = (p: { i: Item }) => (
    <span class="row-main">
      <span>{p.i.title}</span>
      <span class="muted small">{[p.i.type, fmtDate(p.i.date), p.i.resumes?.length && `${p.i.resumes.length} resume${p.i.resumes.length > 1 ? "s" : ""}`].filter(Boolean).join(" · ")}</span>
      <span class="ap-chips row-chips">
        <Show when={p.i.score !== undefined}>
          <span class="mini">{p.i.score}/10</span>
        </Show>
        <Show when={p.i.todo?.total}>
          <span class={`mini ${p.i.todo!.open ? "mini-warn" : "mini-good"}`}>{p.i.todo!.open ? `${p.i.todo!.open} of ${p.i.todo!.total} open` : "all folded"}</span>
        </Show>
      </span>
    </span>
  );

  return (
    <div class="split">
      <section class="list-pane">
        <div class="list-head">
          <nav class="tabs">
            <button class="tab" classList={{ on: tab() === "resumes" }} onClick={() => setParams({ tab: undefined, sel: undefined })}>
              Resumes <span class="count">{resumes().length - (showRetired() ? 0 : retired())}</span>
            </button>
            <button class="tab" classList={{ on: tab() === "reviews" }} onClick={() => setParams({ tab: "reviews", sel: undefined })}>
              Reviews <span class="count">{reviews().length}</span>
              <Show when={openItems()}>
                <span class="mini mini-warn">{openItems()} open</span>
              </Show>
            </button>
          </nav>
          <Show when={tab() === "resumes" && retired()}>
            <button class="btn btn-sm" onClick={() => setParams({ retired: showRetired() ? undefined : "1" })}>
              {showRetired() ? "Hide" : "Show"} {retired()} retired
            </button>
          </Show>
        </div>
        <Show
          when={list().length}
          fallback={!ofKind("resume").length ? <StartHere page="resumes" /> : <Empty>{tab() === "reviews" ? "No reviews yet. Ask an agent to run the resume-eval skill on a resume." : "No drafts yet. Ask an agent to use the draft-resume skill for a posting."}</Empty>}
        >
          <ul class="rows">
            <For each={list()}>
              {(i) => (
                <li>
                  <button class="row-btn" classList={{ selected: sel() === i.path }} onClick={() => setParams({ sel: i.path })}>
                    <Show when={tab() === "reviews"} fallback={<ResumeRow i={i} />}>
                      <ReviewRow i={i} />
                    </Show>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </section>
      <section class="detail-pane">
        <Show when={sel()}>
          {(_p) => (
            <DocPane
              path={sel()}
              actions={() =>
                tab() === "reviews" ? (
                  <CopyButton class="btn" label="Copy fold prompt" text={() => `Fold the open items in ${sel()} into the resume, claims, gaps, and skill with the resume-eval skill. Check each item off when done.`} />
                ) : (
                  <CopyButton class="btn" label="Copy review prompt" text={() => `Review ${sel()} with the resume-eval skill.`} />
                )
              }
            />
          )}
        </Show>
      </section>
    </div>
  );
}
