import { StartHere } from "../components/StartHere.tsx";
import { AskAgent } from "../components/AskAgent.tsx";
import { prompts, workEvidence } from "../lib/prompts.ts";
import { useSearchParams } from "@solidjs/router";
import { createEffect, createMemo, createResource, For, onCleanup, onMount, Show } from "solid-js";
import { QuestionAnswer } from "../components/AnswerField.tsx";
import { PostingPicker } from "../components/PostingPicker.tsx";
import { CopyButton, Dot, Empty, tone } from "../components/ui.tsx";
import { showError } from "../components/Toast.tsx";
import { StickyHead } from "../components/StickyHead.tsx";
import { getDoc, postClaim, store } from "../lib/client.ts";
import type { Claim, Context } from "../lib/types.ts";

const PROFILE = [
  { id: "answers", label: "Saved answers", prefix: "ANS" },
  { id: "gaps", label: "Known gaps", prefix: "GAP" },
];
const SHOWN_FIELDS: Record<string, string> = {
  metric: "Metric",
  basis: "Basis",
  limits: "Limits",
  use: "Used for",
  update: "Update",
  asked_by: "Asked by",
  partial: "Closest claims",
  claims: "Claims",
  review: "Review",
  note: "Note",
  source: "Source",
};

const span = (c: Context) => (c.start ? `${c.start.slice(0, 4)}–${c.end === "present" ? "now" : c.end.slice(0, 4)}` : "");
const statusesFor = (id: string) => (id.startsWith("GAP") ? ["open", "closed"] : ["confirmed", "draft", "needs-detail"]);
const label = (s: string) => (s === "needs-detail" ? "Needs detail" : s[0].toUpperCase() + s.slice(1));

function claimText(c: Claim, ctx?: Context, full = true) {
  const head = `${c.id} · ${c.title}${ctx ? ` (${ctx.org}${ctx.title ? `, ${ctx.title}` : ""}, ${span(ctx)})` : ""}`;
  if (!full) return `${head}\n${c.lines.map((l) => `- ${l}`).join("\n")}`;
  const f = c.fields;
  return [head, f.metric && `Metric: ${f.metric} (basis: ${f.basis ?? "unstated"})`, f.limits && `Limits: ${f.limits}`, c.text, c.lines.length ? `Resume lines:\n${c.lines.map((l) => `- ${l}`).join("\n")}` : ""]
    .filter(Boolean)
    .join("\n");
}

// One open question with its answer, saved under the question in the claim file.
function AnswerBox(props: { claim: Claim; index: number }) {
  return (
    <QuestionAnswer
      question={props.claim.open[props.index]}
      answer={props.claim.answers[props.index] ?? ""}
      placeholder="Your answer. Saved under the question when you leave the box."
      onSave={(text) => postClaim({ path: props.claim.path, id: props.claim.id, question: props.claim.open[props.index], answer: text })}
    />
  );
}

export default function Claims() {
  const [params, setParams] = useSearchParams();
  const ix = () => store.index();
  const ctxOf = (id: string) => ix()?.contexts.find((c) => c.id === id);
  const p = (k: string) => ((params[k] as string) ?? "").trim();
  const bundle = createMemo(() => p("ids").split(",").filter(Boolean));
  const skills = createMemo(() => p("skill").split(",").filter(Boolean));
  const allBlocks = () => [...(ix()?.claims ?? []), ...(ix()?.profile ?? [])];
  const selectedCtx = () => {
    if (p("ctx")) return p("ctx");
    const f = p("focus");
    if (!f) return "";
    if (f.startsWith("ANS")) return "answers";
    if (f.startsWith("GAP")) return "gaps";
    return "";
  };
  const prof = () => PROFILE.find((x) => x.id === selectedCtx());
  const role = () => (ctxOf(selectedCtx())?.kind === "role" ? ctxOf(selectedCtx()) : undefined);

  // Skills by evidence: total claims and confirmed claims per skill.
  const skillStrength = createMemo(() => {
    const n = new Map<string, { all: number; ok: number }>();
    for (const c of ix()?.claims ?? []) {
      if (c.status === "retired") continue;
      for (const s of c.skills) {
        const v = n.get(s) ?? { all: 0, ok: 0 };
        v.all++;
        if (c.status === "confirmed") v.ok++;
        n.set(s, v);
      }
    }
    return [...n.entries()].sort((a, b) => b[1].all - a[1].all).slice(0, 14);
  });
  const maxSkill = () => skillStrength()[0]?.[1].all ?? 1;

  const visible = createMemo(() => {
    const data = ix();
    if (!data) return [];
    let list = prof() ? data.profile.filter((c) => c.id.startsWith(prof()!.prefix)) : data.claims;
    if (!prof() && selectedCtx()) list = list.filter((c) => c.context === selectedCtx());
    if (skills().length) list = list.filter((c) => skills().some((s) => c.skills.includes(s) || c.themes.includes(s)));
    const q = p("q").toLowerCase();
    if (q) list = list.filter((c) => `${c.id} ${c.title} ${c.text} ${c.lines.join(" ")} ${c.skills.join(" ")}`.toLowerCase().includes(q));
    if (!p("retired")) list = list.filter((c) => c.status !== "retired");
    if (p("open")) list = list.filter((c) => c.open.length);
    if (p("status")) list = list.filter((c) => (p("status") === "draft" ? c.status === "draft" || c.status === "needs-detail" : c.status === p("status")));
    if (prof()) return list;
    // Most open: claims that need answers first. Otherwise: role order (newest role first), file order within.
    const ctxIdx = (c: Claim) => data.contexts.findIndex((x) => x.id === c.context);
    const pending = (c: Claim) => c.open.filter((_, i) => !c.answers[i]).length;
    const draft = (c: Claim) => (c.status === "confirmed" ? 0 : 1);
    return [...list].sort((a, b) => (p("order") === "open" ? pending(b) - pending(a) || draft(b) - draft(a) : 0) || ctxIdx(a) - ctxIdx(b));
  });
  const grouped = () => !prof() && !selectedCtx() && p("order") !== "open";
  const groups = createMemo(() => {
    const out: { ctx?: Context; items: Claim[] }[] = [];
    for (const c of visible()) {
      const last = out[out.length - 1];
      if (last && last.ctx?.id === c.context) last.items.push(c);
      else out.push({ ctx: ctxOf(c.context), items: [c] });
    }
    return out;
  });
  const sel = () => visible().find((c) => c.id === p("focus")) ?? allBlocks().find((c) => c.id === p("focus")) ?? visible()[0];
  const panel = () => p("panel") || (p("posting") ? "match" : "claim");

  const toggleBundle = (id: string) => {
    const cur = bundle();
    setParams({ ids: (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]).join(",") || undefined });
  };
  const toggleSkill = (s: string) => {
    const cur = skills();
    setParams({ skill: (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]).join(",") || undefined });
  };
  const focus = (id: string) => setParams({ focus: id, panel: panel() === "match" ? "claim" : undefined });
  const setStatus = (c: Claim, status: string) => postClaim({ path: c.path, id: c.id, status }).catch((e) => showError(e.message));

  const move = (d: number) => {
    const list = visible();
    const at = list.findIndex((c) => c.id === sel()?.id);
    const next = list[Math.min(Math.max(at + d, 0), list.length - 1)];
    if (next) setParams({ focus: next.id });
  };
  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (e.metaKey || e.ctrlKey || e.altKey || t.closest?.("input, select, textarea")) return;
    const k = e.key.toLowerCase();
    const c = sel();
    if (k === "j" || e.key === "ArrowDown") move(1);
    else if (k === "k" || e.key === "ArrowUp") move(-1);
    else if (k === "s" && c && !prof()) toggleBundle(c.id);
    else if (k === "c" && c && c.status !== statusesFor(c.id)[0]) setStatus(c, statusesFor(c.id)[0]);
    else return;
    e.preventDefault();
  };
  onMount(() => window.addEventListener("keydown", onKey));
  onCleanup(() => typeof window !== "undefined" && window.removeEventListener("keydown", onKey));
  createEffect(() => {
    const id = sel()?.id;
    if (id) setTimeout(() => document.querySelector(`[data-claim="${id}"]`)?.scrollIntoView({ block: "nearest" }), 0);
  });

  const [target] = createResource(() => p("posting") || false, getDoc);
  const coverage = createMemo(() => {
    const reqs = target()?.reqs ?? [];
    const ids = new Set(bundle());
    const covered = reqs.filter((r) => r.claims.some((c) => ids.has(c)));
    return { total: reqs.length, covered: covered.length, gaps: reqs.filter((r) => !r.claims.some((c) => ids.has(c))) };
  });
  const cited = () => [...new Set((target()?.reqs ?? []).flatMap((r) => r.claims))].filter((id) => ix()?.claims.some((c) => c.id === id));
  const bundleClaims = () => bundle().map((id) => ix()?.claims.find((c) => c.id === id)).filter((c): c is Claim => !!c);
  const targetLabel = () => {
    const t = (ix()?.items ?? []).find((x) => x.path === p("posting"));
    return t ? `${t.companyName} · ${t.title}` : "";
  };
  // One claim row: select box, status dot, title and skills, open-question count, ID.
  const Row = (props: { c: Claim }) => {
    const c = props.c;
    const pending = () => c.open.filter((_, i) => !c.answers[i]).length;
    return (
      <li class="cr" data-claim={c.id} classList={{ selected: sel()?.id === c.id }} onClick={() => focus(c.id)}>
        <Show when={!prof()} fallback={<span />}>
          <button
            class="pick-box"
            classList={{ on: bundle().includes(c.id) }}
            aria-label={bundle().includes(c.id) ? `Remove ${c.id} from selection` : `Select ${c.id}`}
            aria-pressed={bundle().includes(c.id)}
            onClick={(e) => (e.stopPropagation(), toggleBundle(c.id))}
          >
            <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 8.5 6.5 12 13 4.5" />
            </svg>
          </button>
        </Show>
        <Dot tone={tone(c.status)} title={c.status.replace("-", " ")} />
        <span class="cr-main">
          <span class="cr-title">{c.title}</span>
          <span class="cr-sub">
            <Show when={!grouped() && !selectedCtx() && ctxOf(c.context)}>
              <span class="cr-org">{ctxOf(c.context)!.org}</span>
            </Show>
            {c.skills.slice(0, 4).join(" · ")}
          </span>
        </span>
        <span class="cr-open" title={pending() ? `${pending()} open question${pending() > 1 ? "s" : ""}` : ""}>
          <Show when={pending()}>
            <span class="q-mark">?</span>
            {pending()}
          </Show>
        </span>
        <span class="mono claim-id">{c.id}</span>
      </li>
    );
  };

  const openTotal = () => (ix()?.claims ?? []).filter((c) => c.open.length && c.status !== "retired").length;
  const draftTotal = () => (ix()?.claims ?? []).filter((c) => c.status === "draft" || c.status === "needs-detail").length;

  return (
    <div class="claims-desk">
      <aside class="col col-left claims-rail">
        <h2 class="eyebrow">Experience</h2>
        <ul class="plain-list ctx-list">
          <li>
            <button class="row-btn" classList={{ selected: !selectedCtx() }} onClick={() => setParams({ ctx: undefined, focus: undefined })}>
              <span class="ctx-org">All claims</span>
              <span class="count">{ix()?.claims.length}</span>
            </button>
          </li>
          <For each={ix()?.contexts}>
            {(c) => (
              <li>
                <button class="row-btn" classList={{ selected: selectedCtx() === c.id }} onClick={() => setParams({ ctx: c.id, focus: undefined })}>
                  <span class="ctx-main" title={`${c.org} · ${c.title} · ${span(c)}`}>
                    <span class="ctx-org">{c.org}</span>
                    <span class="ctx-title">{c.title}</span>
                  </span>
                  <span class="ctx-side">
                    <span class="count">{(ix()?.claims ?? []).filter((x) => x.context === c.id).length}</span>
                    <span class="ctx-years">{span(c)}</span>
                  </span>
                </button>
              </li>
            )}
          </For>
        </ul>
        <h2 class="eyebrow mt">Profile</h2>
        <ul class="plain-list ctx-list">
          <For each={PROFILE}>
            {(x) => (
              <li>
                <button class="row-btn" classList={{ selected: selectedCtx() === x.id }} onClick={() => setParams({ ctx: x.id, focus: undefined })}>
                  <span class="ctx-org">{x.label}</span>
                  <span class="count">{ix()?.profile.filter((c) => c.id.startsWith(x.prefix)).length}</span>
                </button>
              </li>
            )}
          </For>
        </ul>
        <h2 class="eyebrow mt">Evidence by skill</h2>
        <ul class="skill-bars">
          <For each={skillStrength()}>
            {([s, v]) => (
              <li>
                <button classList={{ on: skills().includes(s) }} onClick={() => toggleSkill(s)} title={`${v.ok} confirmed of ${v.all} claims`}>
                  <span class="sb-name">{s}</span>
                  <span class="sb-bar" style={{ width: `${(v.all / maxSkill()) * 100}%` }}>
                    <span style={{ width: `${(v.ok / v.all) * 100}%` }} />
                  </span>
                  <span class="count">{v.all}</span>
                </button>
              </li>
            )}
          </For>
        </ul>
      </aside>

      <section class="claims-list">
        <div class="cl-head">
          <div class="cl-title">
            <h2>{prof()?.label ?? (selectedCtx() ? (ctxOf(selectedCtx())?.org ?? selectedCtx()) : "All claims")}</h2>
            <span class="count">{visible().length}</span>
            <Show when={skills().length}>
              <button class="text-btn" onClick={() => setParams({ skill: undefined })}>
                {skills().join(", ")} ×
              </button>
            </Show>
            <Show when={!prof()}>
              <span class="seg-group order push" role="group" aria-label="Order">
                <button class="seg" classList={{ on: p("order") !== "open" }} onClick={() => setParams({ order: undefined })}>
                  By role
                </button>
                <button class="seg" classList={{ on: p("order") === "open" }} onClick={() => setParams({ order: "open" })}>
                  Most open
                </button>
              </span>
            </Show>
          </div>
          <Show when={role()}>
            {(r) => (
              <div class="cl-acts">
                <AskAgent
                  label="Ask your work GitHub"
                  copyOnly
                  hint="Run this in a coding agent on your work computer. Remove anything confidential from its report, then fold it in."
                  text={() => workEvidence(r(), (ix()?.claims ?? []).filter((c) => c.context === r().id))}
                />
                <AskAgent label="Fold in a work report" text={() => prompts.foldWork(ix()?.root ?? "", r().path).text} />
              </div>
            )}
          </Show>
          <div class="claim-filters">
            <input class="filter-input" placeholder="Filter claims" value={p("q")} onInput={(e) => setParams({ q: e.currentTarget.value || undefined })} />
            <span class="seg-group" role="group" aria-label="Show">
              <button class="seg" classList={{ on: !p("open") && !p("status") }} onClick={() => setParams({ open: undefined, status: undefined })}>
                All
              </button>
              <button class="seg" classList={{ on: !!p("open") }} onClick={() => setParams({ open: p("open") ? undefined : "1", status: undefined })}>
                Open questions <span class="count">{openTotal()}</span>
              </button>
              <button class="seg" classList={{ on: p("status") === "draft" }} onClick={() => setParams({ status: p("status") ? undefined : "draft", open: undefined })}>
                Drafts <span class="count">{draftTotal()}</span>
              </button>
            </span>
          </div>
        </div>
        <div class="cl-scroll">
          <Show when={visible().length} fallback={store.index()?.claims.length ? <Empty>No claims match these filters.</Empty> : <StartHere page="claims" />}>
            <ul class="claim-rows">
              <Show when={grouped()} fallback={<For each={visible()}>{(c) => <Row c={c} />}</For>}>
                <For each={groups()}>
                  {(g) => (
                    <>
                      <li class="cr-group">
                        <span class="cr-group-org">{g.ctx?.org ?? "Other"}</span>
                        <span class="cr-group-role">
                          {g.ctx?.title} {g.ctx ? span(g.ctx) : ""}
                        </span>
                        <span class="count">{g.items.length}</span>
                      </li>
                      <For each={g.items}>{(c) => <Row c={c} />}</For>
                    </>
                  )}
                </For>
              </Show>
            </ul>
          </Show>
        </div>
        <div class="desk-foot">
          <span class="muted small">
            <kbd>J</kbd>
            <kbd>K</kbd> move <kbd>S</kbd> select <kbd>C</kbd> confirm
          </span>
          <Show when={bundle().length}>
            <button class="text-btn" onClick={() => setParams({ panel: "match" })}>
              {bundle().length} selected →
            </button>
          </Show>
        </div>
      </section>

      <section class="claims-side">
        <nav class="tabs side-tabs">
          <button class="tab" classList={{ on: panel() === "claim" }} onClick={() => setParams({ panel: "claim" })}>
            Claim
          </button>
          <button class="tab" classList={{ on: panel() === "match" }} onClick={() => setParams({ panel: "match" })}>
            Match to a posting <span class="count">{bundle().length || ""}</span>
          </button>
        </nav>

        <div class="side-scroll">
          <Show when={panel() === "claim"}>
            <Show when={sel()?.id} keyed fallback={<Empty>Select a claim to see it here.</Empty>}>
              {(_id) => {
                // Keyed on the ID, not the object, so a save (which refetches) keeps focus in place.
                const c = () => sel()!;
                const ctx = () => ctxOf(c().context);
                const fields = () => Object.entries(c().fields).filter(([k, v]) => SHOWN_FIELDS[k] && v && v !== "none");
                const answered = () => c().answers.filter(Boolean).length;
                return (
                  <article class="inspector">
                    <StickyHead
                      l1={
                        <div class="ch-l1">
                          <h1 class="ch-name po-title">{c().title}</h1>
                        </div>
                      }
                      actions={
                        <>
                          <select class="select small" aria-label="Claim status" value={c().status} onChange={(e) => setStatus(c(), e.currentTarget.value)}>
                            <For each={statusesFor(c().id).includes(c().status) ? statusesFor(c().id) : [c().status, ...statusesFor(c().id)]}>{(s) => <option value={s}>{label(s)}</option>}</For>
                          </select>
                          <Show when={!c().id.startsWith("GAP") && !c().id.startsWith("ANS")}>
                            <button class="btn" classList={{ on: bundle().includes(c().id) }} aria-pressed={bundle().includes(c().id)} onClick={() => toggleBundle(c().id)}>
                              {bundle().includes(c().id) ? "Selected" : "Select"}
                              <kbd>S</kbd>
                            </button>
                          </Show>
                          <CopyButton text={() => claimText(c(), ctx())} label="Copy claim" />
                        </>
                      }
                      l2={
                        <div class="ch-l2 po-l2">
                          <span class="ch-parts">
                            <span class="ch-part">
                              <Dot tone={tone(c().status)} /> <span class="mono">{c().id}</span>
                            </span>
                            <Show when={ctx()}>
                              <span class="ch-part">
                                {ctx()!.org}
                                {ctx()!.title ? `, ${ctx()!.title}` : ""}
                              </span>
                              <span class="ch-part faint">{span(ctx()!)}</span>
                            </Show>
                          </span>
                        </div>
                      }
                      nav={[
                        { id: "cl-text", label: "Account", n: "", hint: c().text ? "" : "none yet", tone: c().text ? "" : "warn" },
                        { id: "cl-facts", label: "Facts", n: fields().length, hint: c().fields.metric ? "" : "no metric", tone: "" },
                        { id: "cl-qs", label: "Questions", n: "", hint: c().open.length ? `${c().open.length - answered()} open` : "none", tone: c().open.length - answered() ? "warn" : "" },
                        { id: "cl-lines", label: "Resume lines", n: c().lines.length, hint: "" },
                      ]}
                    />

                    <Show when={c().skills.length || c().themes.length}>
                      <div class="chips">
                        <For each={[...c().skills, ...c().themes]}>
                          {(s) => (
                            <button class="tag" classList={{ on: skills().includes(s) }} onClick={() => toggleSkill(s)}>
                              {s}
                            </button>
                          )}
                        </For>
                      </div>
                    </Show>

                    <p class="claim-text cl-sec" id="cl-text">
                      {c().text || <span class="muted">No account yet. Run the evidence-interview skill on this claim.</span>}
                    </p>

                    <Show when={fields().length}>
                      <dl class="facts cl-sec" id="cl-facts">
                        <For each={fields()}>
                          {([k, v]) => (
                            <>
                              <dt>{SHOWN_FIELDS[k]}</dt>
                              <dd>{v}</dd>
                            </>
                          )}
                        </For>
                      </dl>
                    </Show>

                    <Show when={c().open.length}>
                      <section class="in-section cl-sec" id="cl-qs">
                        <div class="in-sec-head">
                          <span class="eyebrow warn">Open questions</span>
                          <span class="count">
                            {answered()} of {c().open.length} answered
                          </span>
                          <Show when={answered()}>
                            <CopyButton
                              class="text-btn push"
                              label="Copy fold-in prompt"
                              text={() => `Use the evidence-interview skill. In ${c().path}, fold my answers (the "  - answer:" lines under Open:) into ${c().id}: update the account, fields, and resume lines, remove answered questions, and run pnpm jh check.`}
                            />
                          </Show>
                        </div>
                        <ul class="oq-list">
                          <For each={c().open}>{(_, i) => <AnswerBox claim={c()} index={i()} />}</For>
                        </ul>
                      </section>
                    </Show>

                    <Show when={c().lines.length}>
                      <section class="in-section resume-lines cl-sec" id="cl-lines">
                        <span class="eyebrow">Resume lines</span>
                        <ul class="lines">
                          <For each={c().lines}>
                            {(l) => (
                              <li>
                                <span>{l}</span>
                                <CopyButton text={() => l} />
                              </li>
                            )}
                          </For>
                        </ul>
                      </section>
                    </Show>
                  </article>
                );
              }}
            </Show>
          </Show>

          <Show when={panel() === "match"}>
            <div class="match">
              <p class="muted small">See which requirements of a posting your selected claims cover, then copy them into a resume or an application answer.</p>
              <PostingPicker value={p("posting")} onPick={(path) => setParams({ posting: path })} />

              <Show when={p("posting")}>
                <Show
                  when={coverage().total}
                  fallback={
                    <div class="match-note">
                      <span class="muted small">No fit check yet, so there are no requirements to match.</span>
                      <CopyButton class="text-btn" label="Copy fit-check prompt" text={() => `Use the fit-check skill on ${p("posting")}.`} />
                    </div>
                  }
                >
                  <div class="cover">
                    <div class="cover-line">
                      <strong>
                        {coverage().covered} of {coverage().total}
                      </strong>
                      <span class="muted">requirements covered by selected claims</span>
                    </div>
                    <span class="meter">
                      <span style={{ width: `${(coverage().covered / coverage().total) * 100}%` }} />
                    </span>
                    <Show when={cited().filter((id) => !bundle().includes(id)).length}>
                      <button class="btn" onClick={() => setParams({ ids: [...new Set([...bundle(), ...cited()])].join(",") })}>
                        Select the {cited().filter((id) => !bundle().includes(id)).length} claims its fit check cites
                      </button>
                    </Show>
                  </div>
                  <Show when={coverage().gaps.length}>
                    <h3 class="match-h">Not covered yet</h3>
                    <ul class="gap-list">
                      <For each={coverage().gaps}>
                        {(r) => (
                          <li>
                            <Dot tone={tone(r.status)} title={r.status} />
                            <span>
                              {r.requirement}
                              <Show when={r.claims.length}>
                                <span class="try">
                                  <For each={r.claims}>
                                    {(id) => (
                                      <button class="link-toggle mono" onClick={() => toggleBundle(id)}>
                                        + {id}
                                      </button>
                                    )}
                                  </For>
                                </span>
                              </Show>
                            </span>
                          </li>
                        )}
                      </For>
                    </ul>
                  </Show>
                </Show>
              </Show>

              <h3 class="match-h">
                Selected claims <span class="count">{bundleClaims().length}</span>
                <Show when={bundleClaims().length}>
                  <button class="text-btn push" onClick={() => setParams({ ids: undefined })}>
                    Clear
                  </button>
                </Show>
              </h3>
              <Show when={bundleClaims().length} fallback={<p class="muted small">Press S on a claim, or tick its box, to add it here. The selection is saved in the URL.</p>}>
                <ul class="bundle-list">
                  <For each={bundleClaims()}>
                    {(c) => (
                      <li>
                        <button class="link-toggle mono" onClick={() => focus(c.id)}>
                          {c.id}
                        </button>
                        <span>{c.title}</span>
                        <button class="icon-btn" aria-label={`Remove ${c.id}`} onClick={() => toggleBundle(c.id)}>
                          ×
                        </button>
                      </li>
                    )}
                  </For>
                </ul>
                <div class="btn-row">
                  <CopyButton
                    class="btn primary"
                    label="Copy for a resume"
                    text={() => `Resume context${targetLabel() ? ` for ${targetLabel()}` : ""}. Cite claim IDs.\n\n${bundleClaims().map((c) => claimText(c, ctxOf(c.context))).join("\n\n")}`}
                  />
                  <CopyButton class="btn" label="Copy for an answer" text={() => bundleClaims().map((c) => claimText(c, ctxOf(c.context), false)).join("\n\n")} />
                </div>
              </Show>
            </div>
          </Show>
        </div>
      </section>
    </div>
  );
}
