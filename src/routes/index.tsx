import { A } from "@solidjs/router";
import { createMemo, createSignal, For, Show } from "solid-js";
import { teamsFor } from "../components/HiringTeam.tsx";
import { InterviewList, Prep, relDay, upcomingOf, whenOf, Who } from "../components/Interviews.tsx";
import { Empty, Logo } from "../components/ui.tsx";
import { AskAgent } from "../components/AskAgent.tsx";
import { PdfLink, sentPdf } from "../components/Application.tsx";
import { companyOf, fmtDate, ofKind, statusOf, store, today } from "../lib/client.ts";
import { nextSteps, prompts } from "../lib/prompts.ts";
import type { Item } from "../lib/types.ts";
import "../components/hub.css";

// Home: what is live in the search. The next interview first, then the applications past the
// application step, then the applications waiting for a reply. The app only reads here; agents
// record interviews, prep, and practice in chat (`pnpm jh interview`).

const LIVE = ["offer", "interviewing", "talking"];
const STAGE: Record<string, string> = { offer: "Offer", interviewing: "Interviewing", talking: "Talking" };
const AWAIT_ROWS = 14;

const open = (p: Item, sec = "") => `/postings?status=active&sel=${encodeURIComponent(p.path)}${sec ? `#${sec}` : ""}`;
const lastEvent = (p: Item) => p.log?.at(-1)?.date ?? p.applied ?? "";
const daysSince = (d: string) => (d ? Math.round((Date.parse(today()) - Date.parse(d)) / 864e5) : 0);
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

export default function Home() {
  const postings = () => ofKind("posting");
  const by = createMemo(() => {
    const out: Record<string, Item[]> = {};
    for (const p of postings()) (out[statusOf(p)] ??= []).push(p);
    return out;
  });
  const n = (s: string) => by()[s]?.length ?? 0;
  const live = createMemo(() => LIVE.flatMap((s) => by()[s] ?? []).sort((a, b) => lastEvent(b).localeCompare(lastEvent(a)) || a.path.localeCompare(b.path)));
  const upcoming = createMemo(() => upcomingOf(live()));
  const next = () => upcoming()[0];
  const awaiting = createMemo(() => [...(by().applied ?? [])].sort((a, b) => (b.applied ?? "").localeCompare(a.applied ?? "") || a.path.localeCompare(b.path)));
  const [more, setMore] = createSignal(false);
  const shown = () => (more() ? awaiting() : awaiting().slice(0, AWAIT_ROWS));

  // Applications so far: the interview and application sections wait until there is one.
  const started = () => ["applied", "talking", "interviewing", "offer", "rejected", "ghosted"].some((s) => n(s));

  return (
    <Show when={!store.index()?.setup} fallback={<Welcome />}>
    <div class="today hub">
      <div class="today-main hub-main">
        <header class="hub-head">
          <h1 class="hub-title">Pipeline</h1>
          <Show when={started()}>
            <p class="hub-sum num">
              {[n("offer") && plural(n("offer"), "offer"), `${n("interviewing")} interviewing`, `${n("talking")} talking`, `${n("applied").toLocaleString()} awaiting reply`].filter(Boolean).join(" · ")}
            </p>
          </Show>
        </header>

        <NextSteps />

        <Show when={started()}>
        <section class="hub-sec" aria-labelledby="hub-next">
          <h2 class="hub-h" id="hub-next">
            Next interview
            <Show when={upcoming().length > 1}>
              <span class="hub-n">{upcoming().length} booked</span>
            </Show>
          </h2>
          <Show when={next()} fallback={<p class="muted">No interview booked. When an email books one, an agent adds it here.</p>}>
            {(x) => {
              const co = () => companyOf(x().p.company);
              const w = () => whenOf(x().iv);
              return (
                <div class="hub-next">
                  <div class="hn-when">
                    <span class="hn-day">{w().day}</span>
                    <span class="hn-time num">{w().time || "time not set"}</span>
                    <span class="iv-soon">{relDay(x().iv.date)}</span>
                  </div>
                  <div class="hn-body">
                    <div class="hn-l1">
                      <Logo slug={x().p.company} name={x().p.companyName} size={20} />
                      <A href={open(x().p)} class="hn-co">
                        {x().p.companyName}
                      </A>
                      <span class="muted">{x().p.title.trim()}</span>
                    </div>
                    <div class="hn-l2">
                      <span class="iv-round">{x().iv.round}</span>
                      <Show when={x().iv.format}>
                        <span class="muted"> · {x().iv.format}</span>
                      </Show>
                    </div>
                    <div class="hn-l2">
                      <Show when={x().iv.with.length} fallback={<span class="muted">Interviewer not named</span>}>
                        <For each={x().iv.with}>{(p) => <Who w={p} company={co()?.title ?? x().p.companyName} />}</For>
                      </Show>
                    </div>
                    <div class="hn-l2">
                      <Prep iv={x().iv} />
                    </div>
                  </div>
                </div>
              );
            }}
          </Show>
          <Show when={upcoming().length > 1}>
            <ul class="hub-later">
              <For each={upcoming().slice(1)}>
                {(x) => {
                  const w = () => whenOf(x.iv);
                  return (
                    <li>
                      <span class="num hx-when">
                        {w().day} · {w().time || "time not set"}
                      </span>
                      <A href={open(x.p)} class="hx-co">
                        {x.p.companyName}
                      </A>
                      <span class="muted">
                        {x.iv.round}
                        {x.iv.with.length ? ` · ${x.iv.with.map((p) => p.name).join(", ")}` : ""}
                      </span>
                      <Prep iv={x.iv} />
                    </li>
                  );
                }}
              </For>
            </ul>
          </Show>
        </section>

        <section class="hub-sec" aria-labelledby="hub-live">
          <h2 class="hub-h" id="hub-live">
            Live applications <span class="hub-n num">{live().length}</span>
            <span class="hub-hint">offer, interviewing, or talking · newest event first</span>
          </h2>
          <Show when={live().length} fallback={<Empty>No application is past the application step yet.</Empty>}>
            <ol class="hub-live">
              <For each={live()}>{(p) => <LiveRow p={p} />}</For>
            </ol>
          </Show>
        </section>
        </Show>
      </div>

      <aside class="today-side hub-side">
        <Show when={started()} fallback={<p class="muted small">Applications show here once you apply. An agent fills in each form; you review it and press Submit.</p>}>
        <h2 class="hub-h">
          Awaiting reply <span class="hub-n num">{awaiting().length.toLocaleString()}</span>
        </h2>
        <p class="hub-closed small">
          <A href="/postings?status=closed">
            Closed: {n("rejected").toLocaleString()} rejected · {n("ghosted").toLocaleString()} ghosted →
          </A>
        </p>
        <ol class="hub-await">
          <For each={shown()}>
            {(p) => (
              <li>
                <A href={open(p)} class="ha-row" title={`Applied ${p.applied ? fmtDate(p.applied) : "(no date)"}`}>
                  <span class="ha-d num">{p.applied ? `${daysSince(p.applied)}d` : "–"}</span>
                  <span class="ha-t">
                    <span class="ha-co">{p.companyName}</span> <span class="muted">{p.title.trim()}</span>
                  </span>
                </A>
              </li>
            )}
          </For>
        </ol>
        <Show when={awaiting().length > AWAIT_ROWS}>
          <button type="button" class="btn btn-sm hub-more" onClick={() => setMore(!more())}>
            {more() ? "Show fewer" : `Show ${(awaiting().length - AWAIT_ROWS).toLocaleString()} more`}
          </button>
        </Show>
        </Show>
      </aside>
    </div>
    </Show>
  );
}

// One live application: stage and last event, interviews (each links its prep run), people, and links into the posting.
function LiveRow(props: { p: Item }) {
  const p = () => props.p;
  const co = () => companyOf(p().company);
  const last = () => p().log?.at(-1);
  const team = () => teamsFor(co()?.teams, p().slug.split("/").pop()!).flatMap((t) => t.people);
  const routes = () => (co()?.routes ?? []).filter((r) => r.route !== "none");
  const names = (xs: { name: string }[]) => xs.slice(0, 3).map((x) => x.name).join(", ") + (xs.length > 3 ? ` +${xs.length - 3}` : "");
  return (
    <li class="hl-item">
      <Logo slug={p().company} name={p().companyName} size={32} fit={p().fit} />
      <div class="hl-body">
        <div class="hl-l1">
          <A href={open(p())} class="hl-title">
            {p().companyName} <span class="hl-role">{p().title.trim()}</span>
          </A>
          <span class={`hl-stage st-${statusOf(p())}`}>{STAGE[statusOf(p())]}</span>
        </div>
        <Show when={last()}>
          {(l) => (
            <p class="hl-last">
              <span class="num muted">{fmtDate(l().date)}</span> {l().text}
            </p>
          )}
        </Show>
        <Show when={p().interviews?.length} fallback={<p class="muted small">No interview recorded.</p>}>
          <InterviewList interviews={p().interviews!} company={co()?.title ?? p().companyName} />
        </Show>
        <p class="hl-meta small">
          <span title={team().length ? team().map((x) => `${x.name}${x.title ? ` · ${x.title}` : ""}`).join("\n") : "No hiring team mapped"}>
            Hiring team <span class="num">{team().length}</span>
            <Show when={team().length}>
              <span class="muted"> · {names(team())}</span>
            </Show>
          </span>
          <span class="hl-sep" />
          <span title={routes().length ? routes().map((r) => `${r.name} · ${r.route}`).join("\n") : "No route checked"}>
            People to ask <span class="num">{routes().length}</span>
            <Show when={routes().length}>
              <span class="muted"> · {names(routes())}</span>
            </Show>
          </span>
        </p>
        <p class="hl-links small">
          <A href={open(p())}>Posting</A>
          <A href={open(p(), "po-answers")}>
            Answers sent <span class="num">{p().answered ?? 0}</span>
          </A>
          <A href={open(p(), "po-log")}>
            Timeline <span class="num">{p().log?.length ?? 0}</span>
          </A>
          <Show when={co()}>
            <A href={`/companies?sel=${encodeURIComponent(co()!.path)}`}>Company</A>
          </Show>
          <Show when={sentPdf(p().log)}>{(pdf) => <PdfLink kind="sent" path={pdf()} />}</Show>
          <Show when={p().resume}>{(r) => <PdfLink kind="render" path={r()} />}</Show>
          <Show when={p().url}>
            <a href={p().url} target="_blank" rel="noreferrer">
              Job post ↗
            </a>
          </Show>
        </p>
      </div>
    </li>
  );
}

// What to do next, from the folder's state (src/lib/prompts.ts; `pnpm jh next` prints the same list).
// Each step hands a prompt to Claude Code or Codex. The row below holds the prompts that fit any day.
function NextSteps() {
  const steps = createMemo(() => (store.index() ? nextSteps(store.index()!) : []));
  const root = () => store.index()?.root ?? "";
  // Prompts for any day, minus those a step above already offers.
  const general = () => (store.index()?.setup ? [] : [prompts.interview(root()), prompts.research(root()), prompts.email(root())].filter((p) => !steps().some((s) => s.prompt?.id === p.id)));
  return (
    <section class="hub-sec" aria-labelledby="hub-steps">
      <h2 class="hub-h" id="hub-steps">
        Next steps
      </h2>
      <Show when={steps().length} fallback={<p class="muted">Nothing is waiting on you.</p>}>
        <ol class="steps">
          <For each={steps()}>
            {(s) => (
              <li class="step">
                <span class="step-why">
                  {s.why}
                  <Show when={s.path}>
                    {" "}
                    <A href={open({ path: s.path! } as Item)} class="muted">
                      Open
                    </A>
                  </Show>
                </span>
                <Show when={s.prompt} fallback={<A class="btn btn-sm" href={s.href!}>Go</A>}>
                  <AskAgent class="btn btn-sm primary" label={s.prompt!.label} text={() => s.prompt!.text} />
                </Show>
              </li>
            )}
          </For>
        </ol>
      </Show>
      <Show when={general().length}>
        <p class="steps-more">
          <span class="muted">Any time:</span>
          <For each={general()}>{(p) => <AskAgent label={p.label} text={() => p.text} />}</For>
        </p>
      </Show>
    </section>
  );
}

// The home page before setup: how the search works, and the one button that starts it.
function Welcome() {
  const root = () => store.index()?.root ?? "";
  const STEPS = [
    { title: "Set up from your resume", text: "An agent reads your resume, writes claims about your work, and asks what job you want next." },
    { title: "Find jobs", text: "An agent searches job boards and saves postings that fit. You shortlist or drop each one here." },
    { title: "Check fit and draft resumes", text: "For a shortlisted posting, an agent checks each requirement against your claims and drafts a one-page resume. Every line cites a claim." },
    { title: "Apply", text: "An agent fills in the form. You review it and press Submit. Nothing is sent without you." },
  ];
  return (
    <div class="today hub">
      <div class="today-main hub-main welcome">
        <header class="hub-head">
          <h1 class="hub-title">Welcome</h1>
          <p class="hub-sum">Your job search, kept as plain files and run by Claude Code or Codex.</p>
        </header>
        <ol class="welcome-steps">
          <For each={STEPS}>
            {(s, i) => (
              <li class="welcome-step" classList={{ now: i() === 0 }}>
                <b>{s.title}</b>
                <p>{s.text}</p>
                <Show when={i() === 0}>
                  <AskAgent class="btn btn-sm primary" label="Set up my profile" text={() => prompts.setup(root()).text} />
                </Show>
              </li>
            )}
          </For>
        </ol>
        <p class="welcome-files muted small">
          Your files: <span class="mono">{root()}</span>
        </p>
      </div>
    </div>
  );
}
