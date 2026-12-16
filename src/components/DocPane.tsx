import { createEffect, createSignal, For, on, Show, untrack } from "solid-js";
import { changed, fmtDate, getDoc, postToday, store } from "../lib/client.ts";
import type { DocView, Task } from "../lib/types.ts";
import { ApplicationPanel, CompanyLog } from "./Application.tsx";
import { ResumeBody, ResumeHead, ReviewHead, taskGroupId, taskGroups } from "./ResumePane.tsx";
import { CompanyHover } from "./CompanyHover.tsx";
import { CompanyBody, CompanyHead } from "./CompanyPane.tsx";
import { PostingHead, PostingReqs, PostingText, PostingWhy } from "./PostingPane.tsx";
import { FitBreakdown } from "./FitBreakdown.tsx";
import { teamsFor } from "./HiringTeam.tsx";
import { reqText } from "../lib/fit-score.ts";
import { ClaimLinks, Dot, Logo, tone } from "./ui.tsx";

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

const DB_LABEL: Record<string, string> = { remote: "Remote", fulltime: "Full-time", ic: "IC track", location: "Location" };

// An audit's checkbox lines, grouped by their "## " section. Ticking one writes "- [x]" back to the file.
// Open items come before done ones in each group.
function TaskList(props: { path: string; tasks: Task[]; onChanged: () => void }) {
  const groups = () => taskGroups(props.tasks).map(([s, ts]) => [s, [...ts.filter((t) => !t.done), ...ts.filter((t) => t.done)]] as const);
  const toggle = (t: Task, done: boolean) => postToday({ path: props.path, line: t.line, done }).then(props.onChanged);
  return (
    <div class="task-groups">
      <For each={groups()}>
        {([section, tasks], i) => (
          <section id={taskGroupId(i())}>
            <h2 class="section">
              {section || "Actions"} <span class="muted count">{tasks.filter((t) => t.done).length} of {tasks.length} done</span>
            </h2>
            <ul class="actions">
              <For each={tasks}>
                {(t) => (
                  <li classList={{ done: t.done }}>
                    <label class="action-row task-row">
                      <input type="checkbox" checked={t.done} onChange={(e) => toggle(t, e.currentTarget.checked)} />
                      <span class="action-text" innerHTML={t.html ?? t.text} />
                    </label>
                  </li>
                )}
              </For>
            </ul>
          </section>
        )}
      </For>
    </div>
  );
}

// Detail view for a posting, company, source, resume, or audit.
export function DocPane(props: { path: string; highlight?: string; actions?: (meta: Record<string, any>) => any }) {
  // Plain signals, not a resource: a resource would hold the router's URL change until the
  // fetch ends, which made J/K feel slow. The previous doc stays (dimmed) until the next arrives.
  const [doc, setDoc] = createSignal<DocView>();
  const [err, setErr] = createSignal("");
  createEffect(() => {
    const p = props.path;
    setErr("");
    getDoc(p)
      .then((d) => p === props.path && setDoc(d))
      .catch((e: Error) => {
        if (p !== props.path) return;
        setDoc(undefined);
        setErr(e.message);
      });
  });
  // An agent edited the open file: reload it in place. The old doc stays until the new one arrives.
  createEffect(on(changed, (c) => {
    const p = untrack(() => props.path);
    if (c.has(p)) getDoc(p).then((d) => p === props.path && setDoc(d)).catch(() => {});
  }, { defer: true }));
  // After a write (a Jev draft), reload this doc and the shared index so lists and bars update.
  const reload = () => {
    const p = props.path;
    getDoc(p).then((d) => p === props.path && setDoc(d));
    store.refetch();
  };
  const html = () => {
    const h = doc()?.html ?? "";
    const q = props.highlight?.trim();
    if (!q) return h;
    const re = new RegExp(`(>[^<]*?)(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi");
    let out = h;
    for (let i = 0; i < 6; i++) out = out.replace(re, "$1<mark>$2</mark>");
    return out;
  };
  return (
    <Show
      when={doc()}
      keyed
      fallback={
        <Show when={err()} fallback={<div class="muted pad">Loading…</div>}>
          <div class="pad error-state">
            <strong>Could not open {props.path}</strong>
            <span class="muted">{err()}. The file may have been renamed or removed by an agent; refresh the list.</span>
          </div>
        </Show>
      }
    >
      {(d) => {
        const m = d.meta;
        const isPosting = d.path.startsWith("postings/");
        const isCompany = d.path.startsWith("companies/");
        const isResume = d.path.startsWith("resumes/");
        const isReview = d.path.startsWith("reviews/");
        // These kinds have their own sticky header and section layout.
        const own = isCompany || isPosting || isResume || isReview;
        const target = () => (isResume ? store.index()?.items.find((i) => i.path === m.target) : undefined);
        const co = () => store.index()?.items.find((i) => i.kind === "company" && i.slug === (isPosting ? m.company : d.path.replace(/^companies\/|\.md$/g, "")));
        return (
          <div class="doc" classList={{ stale: d.path !== props.path }}>
            <Show when={own} fallback={
            <div class="doc-head">
              <Show when={isPosting || d.path.startsWith("companies/")}>
                <Logo slug={isPosting ? m.company : d.path.replace(/^companies\/|\.md$/g, "")} name={m.name ?? m.company} size={36} />
              </Show>
              <div>
                <h1>{m.title ?? m.name ?? m.topic ?? (isResume ? `Resume · ${target()?.companyName ?? ""} ${target()?.title ?? d.path.replace(/^resumes\/|\.md$/g, "")}`.trim() : "")}</h1>
                <div class="muted doc-meta">
                  <Show when={isPosting}>
                    <CompanyHover slug={m.company} current={d.path}>
                      {store.index()?.items.find((i) => i.kind === "company" && i.slug === m.company)?.title ?? m.company}
                    </CompanyHover>
                    {" · "}
                  </Show>
                  <Show when={m.url}>
                    <a href={m.url} target="_blank" rel="noreferrer">
                      {isPosting ? "Open posting" : `Open ${hostOf(m.url)}`} ↗
                    </a>
                    <Show when={isPosting || m.website}>{" · "}</Show>
                  </Show>
                  <Show when={m.website}>
                    <a href={m.website} target="_blank" rel="noreferrer">
                      {hostOf(m.website)} ↗
                    </a>
                    {" · "}
                  </Show>
                  {[m.location ?? m.remote, m.comp, m.stage, m.size, m.found && `found ${fmtDate(String(m.found))}`].filter(Boolean).join(" · ")}
                </div>
              </div>
              <div class="doc-actions">{props.actions?.(m)}</div>
            </div>
            }>
              <Show when={isCompany}>
                <CompanyHead d={d} co={co()} actions={props.actions?.(m)} />
              </Show>
              <Show when={isPosting}>
                <PostingHead d={d} actions={props.actions?.(m)} />
              </Show>
              <Show when={isResume}>
                <ResumeHead d={d} actions={props.actions?.(m)} />
              </Show>
              <Show when={isReview}>
                <ReviewHead d={d} actions={props.actions?.(m)} />
              </Show>
            </Show>
            <Show when={isPosting}>
              <PostingWhy meta={m} />
            </Show>
            <Show when={isCompany}>
              <CompanyBody d={d} co={co()} reload={reload} />
            </Show>
            <Show when={!isCompany && !isPosting && m.fit}>
              <div class="verdict">
                <span class={`badge badge-${tone(m.fit)}`}>{m.fit === "unchecked" ? "Not checked" : `${m.fit[0].toUpperCase()}${m.fit.slice(1)} fit`}</span>
                <span>{m.fit_why || m.why}</span>
              </div>
            </Show>
            <Show when={d.measures}>{(ms) => <div id="po-fit"><FitBreakdown m={ms()} jev={m.jev?.p ? m.jev : undefined} reqs={d.reqs} draft={d.draft} meta={m} path={d.path} bigTech={co()?.tags?.includes("big-tech")} onChanged={reload} people={{ routes: co()?.routes, company: co()?.title ?? m.company, teams: teamsFor(co()?.teams, d.path.split("/").pop()!.replace(/\.md$/, "")) }} /></div>}</Show>
            <Show when={isPosting}>
              <PostingReqs d={d} />
              <ApplicationPanel path={d.path} meta={m} log={d.log ?? []} near={d.near ?? []} answers={d.answers ?? []} drafts={d.drafts ?? []} outreach={d.outreach ?? []} interviews={d.interviews} onChanged={reload} />
            </Show>
            <Show when={isResume}>
              <ResumeBody d={d} />
            </Show>
            <Show when={isReview && m.summary}>
              <p class="rs-lead">{m.summary}</p>
            </Show>
            <Show when={!d.measures && m.dealbreakers && Object.keys(m.dealbreakers).length}>
              <h3 class="eyebrow">Deal-breakers</h3>
              <div class="checks">
                <For each={Object.entries(m.dealbreakers as Record<string, string>)}>
                  {([k, v]) => (
                    <span class="check">
                      <Dot tone={tone(String(v))} /> {k === "salary" ? `Base ≥ $${Math.round((store.index()?.floor ?? 180000) / 1000)}K` : (DB_LABEL[k] ?? k)}: {String(v)}
                    </span>
                  )}
                </For>
              </div>
            </Show>
            <Show when={!isPosting && d.reqs.length}>
              <table class="table reqs">
                <thead>
                  <tr>
                    <th>Requirement</th>
                    <th>Status</th>
                    <th>Claims</th>
                    <th>Note</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={d.reqs}>
                    {(r) => (
                      <tr>
                        <td>{reqText(r.requirement)}</td>
                        <td class="nowrap">
                          <Dot tone={tone(r.status)} /> {r.status}
                        </td>
                        <td>
                          <ClaimLinks ids={r.claims} />
                        </td>
                        <td class="muted">{r.note}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </Show>
            <Show when={!isCompany && !isPosting && [m.red_flags ?? m.concerns].flat().filter(Boolean).length}>
              <h3 class="eyebrow">{isPosting ? "Red flags" : "Concerns"}</h3>
              <ul class="flags">
                <For each={[m.red_flags ?? m.concerns].flat().filter(Boolean)}>{(f) => <li>{String(f)}</li>}</For>
              </ul>
            </Show>
            <Show when={d.tasks?.length}>
              <TaskList path={d.path} tasks={d.tasks!} onChanged={reload} />
            </Show>
            <Show when={isPosting}>
              <PostingText html={html()} />
            </Show>
            <Show when={!isCompany && !isPosting}>
              <div class="prose" classList={{ "rs-sec": isResume || isReview }} id={isResume ? "rs-text" : isReview ? "rv-text" : undefined} innerHTML={html()} />
            </Show>
          </div>
        );
      }}
    </Show>
  );
}
