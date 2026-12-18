import { A } from "@solidjs/router";
import { For, type JSX, Show } from "solid-js";
import { byPath, fmtDate, ofKind, postStatus, statusOf } from "../lib/client.ts";
import type { DocView, Task } from "../lib/types.ts";
import { postingHref, RESUME_STAGES, resumeHref, reviewsOf, sentWith } from "./Application.tsx";
import { type NavItem, StickyHead } from "./StickyHead.tsx";
import { showError } from "./Toast.tsx";
import { Logo } from "./ui.tsx";

// Resume and review detail. A sticky header holds the target, the status, and links to each
// section; the body holds the reviews (resumes) or the open items (reviews), then the text.

const reviewHref = (p: string) => `/resumes?tab=reviews&sel=${encodeURIComponent(p)}`;
const resumeName = (path: string) => {
  const r = byPath(path);
  const t = byPath(r?.target);
  return t ? `${t.companyName} · ${t.title}` : r?.angle || path.replace(/^resumes\/|\.md$/g, "");
};

export function ResumeHead(props: { d: DocView; actions?: JSX.Element }) {
  const m = () => props.d.meta;
  const self = () => byPath(props.d.path);
  const target = () => byPath(m().target);
  const sent = () => sentWith(props.d.path);
  // The exact file uploaded, from the posting's Applied log line (jh apply --pdf).
  const uploaded = () => sent()?.log?.map((l) => l.text.match(/\((?:\.\.\/)*(resumes\/[^)]+\.pdf)\)/)?.[1]).find(Boolean);
  const revs = () => reviewsOf(props.d.path);
  const open = () => revs().reduce((n, r) => n + (r.todo?.open ?? 0), 0);
  const scores = () => revs().map((r) => r.score).filter((s): s is number => typeof s === "number");
  const nav = (): NavItem[] => [
    { id: "rs-reviews", label: "Reviews", n: revs().length, hint: open() ? `${open()} open` : revs().length ? "all folded" : "", tone: open() ? "warn" : "" },
    { id: "rs-text", label: "Resume", n: "", hint: `${(m().claims ?? []).length} claims` },
  ];
  return (
    <StickyHead
      logo={<Logo slug={target()?.company ?? ""} name={target()?.companyName ?? "Resume"} size={40} />}
      l1={
        <div class="ch-l1">
          <h1 class="ch-name po-title">{target() ? `${target()!.companyName} · ${target()!.title}` : m().angle || props.d.path.replace(/^resumes\/|\.md$/g, "")}</h1>
        </div>
      }
      actions={
        <>
          <select class="select small" aria-label="Resume status" value={self() ? statusOf(self()!) : m().status ?? "draft"} onChange={(e) => postStatus(props.d.path, e.currentTarget.value).catch((err) => showError(err.message))}>
            <For each={RESUME_STAGES}>{(s) => <option value={s}>{s[0].toUpperCase() + s.slice(1)}</option>}</For>
          </select>
          {props.actions}
        </>
      }
      l2={
        <div class="ch-l2 po-l2">
          <span class="ch-parts">
            <Show when={sent()} fallback={<span class="ch-part faint">Not sent</span>}>
              {(s) => <span class="ch-part tone-good">Sent {s().applied ? fmtDate(s().applied!) : ""}</span>}
            </Show>
            <Show when={uploaded()}>
              {(pdf) => (
                <a class="ch-part" href={`/api/file?path=${encodeURIComponent(pdf())}`} target="_blank" rel="noreferrer" title={`The file uploaded with the application: ${pdf()}`}>
                  Sent PDF
                </a>
              )}
            </Show>
            <a class="ch-part" href={`/api/resume-pdf?path=${encodeURIComponent(props.d.path)}`} target="_blank" rel="noreferrer" title="Render this resume's current text as a clean PDF">
              PDF
            </a>
            <Show when={target()}>
              <A class="ch-part" href={postingHref(target()!.path)}>
                Open posting
              </A>
            </Show>
            <Show when={m().angle}>
              <span class="ch-part">{m().angle}</span>
            </Show>
            <Show when={scores().length}>
              <span class="ch-part num">Best screen {Math.max(...scores())}/10</span>
            </Show>
            <span class="ch-part faint">{fmtDate(String(m().date ?? ""))}</span>
          </span>
        </div>
      }
      nav={nav()}
    />
  );
}

// Reviews of this resume, open items first, then where it came from and what it led to.
export function ResumeBody(props: { d: DocView }) {
  const revs = () => reviewsOf(props.d.path).sort((a, b) => (b.todo?.open ?? 0) - (a.todo?.open ?? 0) || b.date.localeCompare(a.date));
  const later = () => ofKind("resume").filter((i) => i.base === props.d.path);
  return (
    <section id="rs-reviews" class="rs-sec">
      <h2 class="eyebrow">
        Reviews <span class="count">{revs().length}</span>
      </h2>
      <Show when={revs().length} fallback={<p class="muted small">No reviews yet. Copy the review prompt above.</p>}>
        <ul class="rs-reviews">
          <For each={revs()}>
            {(r) => (
              <li>
                <A href={reviewHref(r.path)} class="wrap-link">
                  {r.title}
                </A>
                <span class="muted small">{[r.type, fmtDate(r.date), r.why].filter(Boolean).join(" · ")}</span>
                <span class="ap-chips">
                  <Show when={r.score !== undefined}>
                    <span class="num small">{r.score}/10</span>
                  </Show>
                  <Show when={r.todo?.open} fallback={<span class="small tone-good">folded</span>}>
                    <span class="small tone-warn">{r.todo!.open} open</span>
                  </Show>
                </span>
              </li>
            )}
          </For>
        </ul>
      </Show>
      <Show when={props.d.meta.base || later().length}>
        <p class="rs-lineage small muted">
          <Show when={props.d.meta.base}>
            Started from{" "}
            <A href={resumeHref(String(props.d.meta.base))}>{resumeName(String(props.d.meta.base))}</A>
            <Show when={later().length}>{" · "}</Show>
          </Show>
          <Show when={later().length}>
            Used as the base for{" "}
            <For each={later()}>
              {(r, i) => (
                <>
                  {i() ? ", " : ""}
                  <A href={resumeHref(r.path)}>{resumeName(r.path)}</A>
                </>
              )}
            </For>
          </Show>
        </p>
      </Show>
    </section>
  );
}

// Section ids for a review's checkbox groups, shared by the header links and the task list.
export const taskGroupId = (i: number) => `rv-${i}`;
export const taskGroups = (tasks: Task[]) => {
  const m = new Map<string, Task[]>();
  for (const t of tasks) m.set(t.section, [...(m.get(t.section) ?? []), t]);
  return [...m];
};

export function ReviewHead(props: { d: DocView; actions?: JSX.Element }) {
  const m = () => props.d.meta;
  const first = () => byPath((m().resumes ?? [])[0]);
  const target = () => byPath(first()?.target);
  const nav = (): NavItem[] => [
    ...taskGroups(props.d.tasks ?? []).map(([section, ts], i) => {
      const open = ts.filter((t) => !t.done).length;
      return { id: taskGroupId(i), label: section || "Actions", n: "", hint: open ? `${open} open` : "done", tone: open ? "warn" : "" };
    }),
    { id: "rv-text", label: "Findings", n: "", hint: "" },
  ];
  return (
    <StickyHead
      logo={<Logo slug={target()?.company ?? ""} name={target()?.companyName ?? m().title ?? "Review"} size={40} />}
      l1={
        <div class="ch-l1">
          <h1 class="ch-name po-title">{m().title}</h1>
        </div>
      }
      actions={props.actions}
      l2={
        <div class="ch-l2 po-l2">
          <span class="ch-parts">
            <span class="ch-part">{[m().type, fmtDate(String(m().date ?? ""))].filter(Boolean).join(" · ")}</span>
            <Show when={typeof m().score === "number"}>
              <span class="ch-part num">{m().score}/10</span>
            </Show>
            <Show when={m().verdict}>
              <span class="ch-part">{m().verdict}</span>
            </Show>
            <For each={(m().resumes ?? []) as string[]}>
              {(r) => (
                <A class="ch-part" href={resumeHref(r)}>
                  {resumeName(r)}
                </A>
              )}
            </For>
          </span>
        </div>
      }
      nav={nav()}
    />
  );
}
