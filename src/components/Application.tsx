// Application tracking, notes, and resume links. Postings: resumes for it, Applied, and its log.
// Companies: their own log plus every posting's. Resumes: target, base, sent, and reviews.
import { A } from "@solidjs/router";
import { createSignal, For, Show } from "solid-js";
import { byPath, companyOf, fmtDate, ofKind, postLog, postStatus, statusOf, store, today } from "../lib/client.ts";
import type { AppAnswer, Contact, Interview, Item, LogEntry, Near } from "../lib/types.ts";
import { InterviewList } from "./Interviews.tsx";
import { inFolder, prompts } from "../lib/prompts.ts";
import { AskAgent } from "./AskAgent.tsx";
import { showError } from "./Toast.tsx";
import { StageSelect } from "./Triage.tsx";
import { CopyButton } from "./ui.tsx";

export const reviewsOf = (resume: string) => ofKind("review").filter((i) => i.resumes?.includes(resume));
export const resumesFor = (posting: string) =>
  ofKind("resume")
    .filter((i) => i.target === posting && i.status !== "retired")
    .sort((a, b) => b.path.localeCompare(a.path));
// The posting that sent this resume, if any.
export const sentWith = (resume: string) => ofKind("posting").find((i) => i.resume === resume);
// The exact PDF uploaded with an application, from the posting's Applied log line (jh apply --pdf).
export const sentPdf = (log?: LogEntry[]) => log?.map((l) => l.text.match(/\((?:\.\.\/)*(resumes\/[^)]+\.pdf)\)/)?.[1]).find(Boolean);
export const fileHref = (pdf: string) => `/api/file?path=${encodeURIComponent(pdf)}`;

// A PDF link that opens in a new tab. "sent": the exact uploaded file (a PDF path).
// "render": a fresh, clean PDF of a resume's current text, no claim ids (a resume .md path).
export function PdfLink(props: { kind: "sent" | "render"; path: string; class?: string }) {
  const sent = () => props.kind === "sent";
  return (
    <a
      class={`pdf-link ${props.class ?? ""}`}
      href={sent() ? fileHref(props.path) : `/api/resume-pdf?path=${encodeURIComponent(props.path)}`}
      target="_blank"
      rel="noreferrer"
      title={sent() ? `The file uploaded with the application: ${props.path}` : "Render this resume's current text as a clean PDF"}
    >
      <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
        <path d="M9.5 1.75H4.25a1 1 0 0 0-1 1v10.5a1 1 0 0 0 1 1h7.5a1 1 0 0 0 1-1V5z" />
        <path d="M9.5 1.75V5h3.25" />
        <path d={sent() ? "M5.75 10l1.6 1.6 3-3.2" : "M5.75 8.25h4.5M5.75 10.75h3"} />
      </svg>
      {sent() ? "Sent PDF" : "PDF"}
    </a>
  );
}
export const resumeHref = (p: string) => `/resumes?sel=${encodeURIComponent(p)}`;
export const postingHref = (p: string) => `/postings?status=all&fit=all&sel=${encodeURIComponent(p)}`;
const ACTIVE = ["applied", "talking", "interviewing", "offer", "rejected", "ghosted"];
export const RESUME_STAGES = ["draft", "final", "retired"];

// Scores and open review items for one resume, as compact chips.
export function ReviewChips(props: { resume: string }) {
  const revs = () => reviewsOf(props.resume);
  const scores = () => revs().map((r) => r.score).filter((s): s is number => typeof s === "number");
  const open = () => revs().reduce((n, r) => n + (r.todo?.open ?? 0), 0);
  return (
    <Show when={revs().length}>
      <span class="mini" title={`${revs().length} reviews${scores().length ? `; screen scores ${scores().join(", ")}` : ""}`}>
        {revs().length} review{revs().length > 1 ? "s" : ""}
        <Show when={scores().length}> · {scores().join("/")}</Show>
      </span>
      <Show when={open()}>
        <span class="mini mini-warn" title="Review items not yet folded into the resume, claims, or skill">
          {open()} open
        </span>
      </Show>
    </Show>
  );
}

function ResumeRow(props: { r: Item; sent?: boolean }) {
  return (
    <li>
      <A href={resumeHref(props.r.path)} class="wrap-link">
        {props.r.angle || fmtDate(props.r.date)}
      </A>
      <span class="muted small">{props.r.angle ? fmtDate(props.r.date) : props.r.slug.replace(/^\d{4}-\d{2}-\d{2}-/, "")}</span>
      <span class="ap-chips">
        <Show when={props.sent}>
          <span class="mini mini-good">Sent</span>
        </Show>
        <Show when={props.r.status === "final"}>
          <span class="mini">Final</span>
        </Show>
        <ReviewChips resume={props.r.path} />
        <PdfLink kind="render" path={props.r.path} class="small" />
      </span>
    </li>
  );
}

// A repo path from a Markdown link, resolved against the folder of the file that holds it.
const resolveRel = (base: string, href: string) => {
  const out = base.split("/").slice(0, -1);
  for (const part of href.split("/")) {
    if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
  }
  return out.join("/");
};

// Where a log link goes in the app: web pages open in a new tab, resumes and postings open their pane,
// PDFs under resumes/ open from /api/file. Anything else stays text.
function logHref(base: string, href: string): { href: string; external: boolean } | null {
  if (/^https?:\/\//.test(href)) return { href, external: true };
  const p = href.startsWith("/") ? href.slice(1) : resolveRel(base, href);
  if (/^resumes\/.+\.pdf$/.test(p)) return { href: fileHref(p), external: true };
  if (/^resumes\/[^/]+\.md$/.test(p)) return { href: resumeHref(p), external: false };
  if (/^postings\/.+\.md$/.test(p)) return { href: postingHref(p), external: false };
  return null;
}

// One log line with its Markdown links made clickable.
function LogText(props: { text: string; base: string }) {
  const parts = () => props.text.split(/(\[[^\]]+\]\([^)\s]+\))/g);
  return (
    <For each={parts()}>
      {(part) => {
        const m = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
        const to = m ? logHref(props.base, m[2]) : null;
        if (!m) return part;
        if (!to) return m[1];
        return to.external ? (
          <a href={to.href} target="_blank" rel="noreferrer">
            {m[1]}
          </a>
        ) : (
          <A href={to.href}>{m[1]}</A>
        );
      }}
    </For>
  );
}

// Dated notes, newest first, with a box to add one. `from` labels entries that came from another file.
export function LogPanel(props: { path: string; log: (LogEntry & { from?: string; href?: string; base?: string })[]; title?: string; id?: string; onChanged: () => void }) {
  const [text, setText] = createSignal("");
  const [err, setErr] = createSignal("");
  const save = async () => {
    if (!text().trim()) return;
    setErr("");
    try {
      await postLog({ path: props.path, text: text() });
      setText("");
      props.onChanged();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  // Newest first; entries on one day keep file order reversed, so the last one written leads.
  const rows = () => props.log.map((e, i) => ({ ...e, i })).sort((a, b) => b.date.localeCompare(a.date) || b.i - a.i);
  return (
    <section class="ap-log" id={props.id}>
      <h3 class="eyebrow">
        {props.title ?? "Notes"} <span class="count">{props.log.length || ""}</span>
      </h3>
      <form
        class="ap-add"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <input class="input" placeholder="Add a note: a call, a contact, a follow-up date…" value={text()} onInput={(e) => setText(e.currentTarget.value)} />
        <button class="btn" type="submit" disabled={!text().trim()}>
          Add
        </button>
      </form>
      <Show when={err()}>
        <p class="error-text">{err()}</p>
      </Show>
      <Show when={rows().length}>
        <ul class="log-list">
          <For each={rows()}>
            {(e) => (
              <li>
                <span class="num muted">{fmtDate(e.date)}</span>
                <span>
                  <LogText text={e.text} base={e.base ?? props.path} />
                  <Show when={e.from}>
                    {" "}
                    <A href={e.href!} class="muted small">
                      · {e.from}
                    </A>
                  </Show>
                </span>
              </li>
            )}
          </For>
        </ul>
      </Show>
    </section>
  );
}

// Posting pane: the resumes for it (or the best earlier ones to start from), the application, and notes.
export function ApplicationPanel(props: { path: string; meta: Record<string, any>; log: LogEntry[]; near: Near[]; answers: AppAnswer[]; drafts: AppAnswer[]; outreach: Contact[]; interviews?: Interview[]; onChanged: () => void }) {
  const own = () => resumesFor(props.path);
  const item = () => byPath(props.path);
  const status = () => (item() ? statusOf(item()!) : props.meta.status);
  const applied = () => ACTIVE.includes(status()) || !!props.meta.applied;
  const [form, setForm] = createSignal(false);
  const [date, setDate] = createSignal(today());
  const [resume, setResume] = createSignal("");
  const [note, setNote] = createSignal("");
  const [err, setErr] = createSignal("");
  const open = () => {
    setResume(own().find((r) => r.status === "final")?.path ?? own()[0]?.path ?? "");
    setDate(today());
    setNote("");
    setForm(true);
  };
  const apply = async () => {
    setErr("");
    try {
      await postLog({ path: props.path, apply: { resume: resume(), date: date(), note: note() } });
      setForm(false);
      props.onChanged();
    } catch (e) {
      setErr((e as Error).message);
    }
  };
  const root = () => store.index()?.root ?? "";
  const draftPrompt = (base?: string) =>
    inFolder(root(), `draft a resume for ${props.path} with the draft-resume skill.${base ? ` Start from ${base} (set base:), and carry over its open review items.` : ""}`);
  return (
    <div class="ap" id="po-app">
      <section class="ap-block">
        <div class="ap-head">
          <h3 class="eyebrow">Application</h3>
          <span class="ap-acts">
            <Show when={!applied()}>
              <AskAgent label="Apply with an agent" text={() => prompts.apply(root(), props.path).text} browserUrl={props.meta.url ? String(props.meta.url) : undefined} />
            </Show>
            <Show when={!applied() && !form()}>
              <button class="btn btn-sm" classList={{ primary: status() === "shortlist" }} onClick={open}>
                Mark applied…
              </button>
            </Show>
            <StageSelect path={props.path} status={status()} />
          </span>
        </div>
        <Show when={applied() && !form()}>
          <p class="ap-line">
            Applied {props.meta.applied ? fmtDate(String(props.meta.applied)) : "(no date)"}
            <Show when={props.meta.via}> via {props.meta.via}</Show>
            <Show when={props.meta.resume} fallback={<span class="muted"> · no resume recorded</span>}>
              {" with "}
              <A href={resumeHref(props.meta.resume)} class="wrap-link">
                {byPath(props.meta.resume)?.angle || String(props.meta.resume).replace(/^resumes\/|\.md$/g, "")}
              </A>
            </Show>
            <Show when={sentPdf(props.log)}>
              {(pdf) => (
                <>
                  {" · "}
                  <PdfLink kind="sent" path={pdf()} />
                </>
              )}
            </Show>
          </p>
        </Show>
        <Show when={form()}>
          <form
            class="ap-form"
            onSubmit={(e) => {
              e.preventDefault();
              apply();
            }}
          >
            <label>
              <span class="eyebrow inline">Date</span>
              <input class="input" type="date" value={date()} onInput={(e) => setDate(e.currentTarget.value)} />
            </label>
            <label>
              <span class="eyebrow inline">Resume sent</span>
              <select class="select" value={resume()} onChange={(e) => setResume(e.currentTarget.value)}>
                <For each={own()}>{(r) => <option value={r.path}>{`${fmtDate(r.date)}${r.angle ? ` · ${r.angle}` : ""}${r.status === "final" ? " · final" : ""}`}</option>}</For>
                <option value="">None or another file</option>
              </select>
            </label>
            <label class="grow">
              <span class="eyebrow inline">Note</span>
              <input class="input" placeholder="Where: Greenhouse, referral from…" value={note()} onInput={(e) => setNote(e.currentTarget.value)} />
            </label>
            <span class="ap-form-actions">
              <button class="btn primary" type="submit">
                Save
              </button>
              <button class="btn" type="button" onClick={() => setForm(false)}>
                Cancel
              </button>
            </span>
          </form>
          <Show when={err()}>
            <p class="error-text">{err()}</p>
          </Show>
        </Show>
      </section>

      <section class="ap-block">
        <div class="ap-head">
          <h3 class="eyebrow">
            Resumes <span class="count">{own().length || ""}</span>
          </h3>
          <AskAgent label={own().length ? "Revise resume" : "Draft resume"} text={() => (own().length ? inFolder(root(), `revise ${own()[0].path} with the draft-resume skill. Changes: `) : draftPrompt(props.near[0]?.path))} />
        </div>
        <Show
          when={own().length}
          fallback={
            <Show when={props.near.length} fallback={<p class="muted">No resumes yet.</p>}>
              <p class="muted small">None for this posting yet. Closest earlier resumes, by shared claims with its fit check:</p>
              <ul class="ap-resumes">
                <For each={props.near}>
                  {(n) => (
                    <li>
                      <A href={resumeHref(n.path)} class="wrap-link">
                        {byPath(n.target)?.title ?? byPath(n.path)?.angle ?? n.path.replace(/^resumes\/\d{4}-\d{2}-\d{2}-|\.md$/g, "")}
                      </A>
                      <span class="muted small ap-near-meta">
                        {[byPath(n.target)?.companyName, `${n.shared} shared ${n.shared === 1 ? "claim" : "claims"}`].filter(Boolean).join(" · ")}
                      </span>
                      <span class="ap-chips">
                        <ReviewChips resume={n.path} />
                        <AskAgent label="Start from this" text={() => draftPrompt(n.path)} />
                      </span>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
          }
        >
          <ul class="ap-resumes">
            <For each={own()}>{(r) => <ResumeRow r={r} sent={props.meta.resume === r.path} />}</For>
          </ul>
        </Show>
      </section>

      <Show when={props.interviews?.length}>
        <section class="ap-block" id="po-interviews">
          <div class="ap-head">
            <h3 class="eyebrow">
              Interviews <span class="count">{props.interviews!.length}</span>
            </h3>
          </div>
          <InterviewList interviews={props.interviews!} company={companyOf(props.meta.company)?.title} />
        </section>
      </Show>
      <Show when={props.answers.length}>
        <AnswersBlock answers={props.answers} />
      </Show>
      <Show when={props.drafts.length && !props.answers.length}>
        <AnswersBlock answers={props.drafts} draft />
      </Show>
      <OutreachBlock path={props.path} outreach={props.outreach} />
      <LogPanel path={props.path} log={props.log} title="Timeline" id="po-log" onChanged={props.onChanged} />
    </div>
  );
}

// Every question the application asked: one row each with the start of the answer; click for the full text sent.
// `draft`: answers written before the form opened (## Answer drafts), shown open so they are easy to review.
function AnswersBlock(props: { answers: AppAnswer[]; draft?: boolean }) {
  return (
    <section class="ap-block" id="po-answers">
      <div class="ap-head">
        <h3 class="eyebrow">
          {props.draft ? "Answer drafts" : "Answers sent"} <span class="count">{props.answers.length}</span>
        </h3>
        <Show when={props.draft}>
          <span class="mini mini-warn" title="Written ahead of time; Codex shows them to you in its chat before entering them">not sent</span>
        </Show>
      </div>
      <ul class="ap-qa">
        <For each={props.answers}>
          {(a) => (
            <li>
              <details open={props.draft}>
                <summary>
                  <span class="ap-q" title={a.question}>{a.question}</span>
                  <span class="ap-a muted">{a.answer.replace(/\s+/g, " ")}</span>
                  <span class="num muted small">{fmtDate(a.date)}</span>
                </summary>
                <div class="ap-full">
                  <p class="ap-text">{a.answer}</p>
                  <Show when={a.source}>
                    <p class="muted small">From {a.source}</p>
                  </Show>
                  <CopyButton class="btn btn-sm" label="Copy" text={() => a.answer} />
                </div>
              </details>
            </li>
          )}
        </For>
      </ul>
    </section>
  );
}

const reachPrompt = (path: string) =>
  `run the follow-up skill for ${path}: pick 1-3 people from the company's ## Hiring teams, draft a short message for each, and record each draft with \`pnpm jh reach\`.`;

// People the user reached (or plans to): one row each with the last event and the next follow-up date;
// click for every event and message.
function OutreachBlock(props: { path: string; outreach: Contact[] }) {
  const due = (c: Contact) => !!c.next && c.next <= today();
  return (
    <section class="ap-block" id="po-outreach">
      <div class="ap-head">
        <h3 class="eyebrow">
          Outreach <span class="count">{props.outreach.length || ""}</span>
        </h3>
        <AskAgent label="Draft follow-ups" text={() => inFolder(store.index()?.root ?? "", reachPrompt(props.path))} />
      </div>
      <Show when={props.outreach.length} fallback={<p class="muted small">No one yet.</p>}>
        <ul class="ap-qa">
          <For each={props.outreach}>
            {(c) => {
              const last = () => c.events.at(-1);
              return (
                <li>
                  <details>
                    <summary>
                      <span class="ap-q">
                        <Show when={c.url} fallback={c.name}>
                          <a href={c.url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                            {c.name}
                          </a>
                        </Show>
                        <Show when={c.role}>
                          <span class="muted small"> · {c.role}</span>
                        </Show>
                      </span>
                      <span class="ap-a muted">
                        <Show when={last()} fallback="No events">
                          {(e) => `${e().kind}${e().channel ? ` · ${e().channel}` : ""} · ${fmtDate(e().date)}`}
                        </Show>
                      </span>
                      <Show when={c.next}>
                        <span class="mini" classList={{ "mini-warn": due(c) }} title="Next follow-up">
                          next {fmtDate(c.next)}
                        </span>
                      </Show>
                    </summary>
                    <ul class="log-list ap-full">
                      <For each={c.events}>
                        {(e) => (
                          <li>
                            <span class="num muted">{fmtDate(e.date)}</span>
                            <span>
                              {e.kind}
                              <Show when={e.channel}>
                                <span class="muted"> · {e.channel}</span>
                              </Show>
                              <Show when={e.text}>
                                <span class="ap-text ap-msg">{e.text}</span>
                              </Show>
                            </span>
                          </li>
                        )}
                      </For>
                    </ul>
                  </details>
                </li>
              );
            }}
          </For>
        </ul>
      </Show>
    </section>
  );
}

// Company pane: the company's own notes plus each posting's, labeled.
export function CompanyLog(props: { path: string; slug: string; log: LogEntry[]; onChanged: () => void }) {
  const merged = () => [
    ...props.log,
    ...ofKind("posting")
      .filter((i) => i.company === props.slug)
      .flatMap((p) => (p.log ?? []).map((e) => ({ ...e, from: p.title, href: postingHref(p.path), base: p.path }))),
  ];
  return <LogPanel path={props.path} log={merged()} title="Notes" onChanged={props.onChanged} />;
}
