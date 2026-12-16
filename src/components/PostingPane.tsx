import { For, type JSX, Show } from "solid-js";
import { appliedHereDays, fmtDate, statusOf, store, today } from "../lib/client.ts";
import { KIND_LABEL, reqText, rowKind } from "../lib/fit-score.ts";
import type { DocView, Req } from "../lib/types.ts";
import { CompanyHover } from "./CompanyHover.tsx";
import { Chev, usePop } from "./CompanyPane.tsx";
import { payBrief } from "./FitBreakdown.tsx";
import { Popover } from "./Popover.tsx";
import { type NavItem, StickyHead } from "./StickyHead.tsx";
import { ClaimLinks, CopyButton, Dot, Logo, tone } from "./ui.tsx";
import { AskAgent } from "./AskAgent.tsx";
import { prompts } from "../lib/prompts.ts";

// Posting detail. A sticky header holds the title with triage at the right; the company, link,
// place, pay, and found date; and links to each section with live counts. Below it: why it fits,
// the fit breakdown, the requirements worst first, the application, and the posting text.

const ORDER: Record<string, number> = { gap: 0, "needs-evidence": 1, partial: 2, meets: 3 };
const fitWord = (fit?: string) => (!fit || fit === "unchecked" || fit === "unknown" ? "not checked" : `${fit} fit`);

export function PostingHead(props: { d: DocView; actions?: JSX.Element }) {
  const m = () => props.d.meta;
  const co = () => store.index()?.items.find((i) => i.kind === "company" && i.slug === m().company);
  const self = () => store.index()?.items.find((i) => i.path === props.d.path);
  const pay = () => payBrief(props.d.measures);
  // The next round still ahead, as "Dec 15".
  const nextRound = () => {
    const d = (props.d.interviews ?? []).filter((iv) => !iv.outcome && iv.date >= today()).map((iv) => iv.date).sort()[0];
    return d ? `next ${fmtDate(d)}` : "";
  };
  const nav = (): NavItem[] => {
    const rows = props.d.reqs.length ? props.d.reqs : props.d.draft;
    const n = (s: string) => rows.filter((r) => r.status === s).length;
    const miss = [n("gap") && `${n("gap")} ${n("gap") === 1 ? "gap" : "gaps"}`, n("partial") && `${n("partial")} partial`, n("needs-evidence") && `${n("needs-evidence")} need evidence`].filter(Boolean).join(" · ");
    const sc = props.d.measures?.score;
    const resumes = (store.index()?.items ?? []).filter((i) => i.kind === "resume" && i.target === props.d.path && i.status !== "retired").length;
    const st = self() ? statusOf(self()!) : m().status;
    return [
      { id: "po-fit", label: "Fit", n: sc?.value ?? "", hint: sc?.blocked ? "deal-breaker fails" : fitWord(m().fit), tone: sc?.blocked || m().fit === "poor" ? "bad" : tone(m().fit) === "good" ? "good" : "" },
      { id: "po-reqs", label: "Requirements", n: rows.length, hint: !rows.length ? "no fit check" : props.d.reqs.length ? miss || "all meet" : "Jev draft", tone: !props.d.reqs.length ? "" : n("gap") ? "bad" : miss ? "warn" : "good" },
      { id: "po-app", label: "Application", n: resumes, hint: m().applied ? `applied ${fmtDate(String(m().applied))}` : !resumes && st === "shortlist" ? "no resume yet" : "", tone: !resumes && st === "shortlist" ? "warn" : "" },
      ...((props.d.interviews ?? []).length ? [{ id: "po-interviews", label: "Interviews", n: props.d.interviews!.length, hint: nextRound() }] : []),
      ...((props.d.answers ?? []).length ? [{ id: "po-answers", label: "Answers", n: props.d.answers!.length, hint: "" }] : (props.d.drafts ?? []).length ? [{ id: "po-answers", label: "Drafts", n: props.d.drafts!.length, hint: "not sent" }] : []),
      { id: "po-outreach", label: "Outreach", n: (props.d.outreach ?? []).length || "", hint: (props.d.outreach ?? []).some((c) => c.next && c.next <= today()) ? "follow-up due" : "", tone: (props.d.outreach ?? []).some((c) => c.next && c.next <= today()) ? "warn" : "" },
      { id: "po-log", label: "Timeline", n: (props.d.log ?? []).length, hint: "" },
      { id: "po-text", label: "Posting", n: "", hint: "" },
    ];
  };
  return (
    <StickyHead
      logo={<Logo slug={m().company} name={co()?.title ?? m().company} size={40} fit={m().fit} />}
      l1={
        <div class="ch-l1">
          <h1 class="ch-name po-title">{m().title}</h1>
        </div>
      }
      actions={props.actions}
      l2={
        <div class="ch-l2 po-l2">
          <span class="po-co">
            <CompanyHover slug={m().company} current={props.d.path}>
              {co()?.title ?? m().company}
            </CompanyHover>
            <Show when={!m().applied && appliedHereDays(m().company, props.d.path) !== null}>
              <span class="applied-here" title="You applied to another posting at this company">
                {" "}
                · applied here {appliedHereDays(m().company, props.d.path)}d ago
              </span>
            </Show>
          </span>
          <Show when={m().url}>
            <a class="ch-site" href={m().url} target="_blank" rel="noreferrer">
              Open posting ↗
            </a>
          </Show>
          <span class="ch-parts">
            <Show when={m().location}>
              <span class="ch-part">{m().location}</span>
            </Show>
            <Show when={pay().text !== "—"} fallback={<Show when={m().comp_est}><span class="ch-part faint">{String(m().comp_est).split(" · ")[0]} est.</span></Show>}>
              <span class={`ch-part tone-${pay().tone}`}>{pay().text}</span>
            </Show>
            <Show when={m().found}>
              <span class="ch-part">found {fmtDate(String(m().found))}</span>
            </Show>
          </span>
        </div>
      }
      nav={nav()}
    />
  );
}

// Why it fits, with red flags, as the first line under the header.
export function PostingWhy(props: { meta: Record<string, any> }) {
  const flags = () => [props.meta.red_flags].flat().filter(Boolean).map((f) => String(f).replace(/\.+$/, ""));
  return (
    <Show when={props.meta.fit_why || flags().length}>
      <p class="co-fitwhy">
        <span class="co-fitwhy-k">Why {fitWord(props.meta.fit)}</span>
        {props.meta.fit_why}
        <Show when={flags().length}>
          <span class="po-flags"> Red flags: {flags().join("; ")}.</span>
        </Show>
      </p>
    </Show>
  );
}

// The fit table, worst first. Misses show their note; a met row shows it on click.
export function PostingReqs(props: { d: DocView }) {
  const pop = usePop();
  const draft = () => !props.d.reqs.length && props.d.draft.length > 0;
  const rows = () =>
    (draft() ? props.d.draft : props.d.reqs)
      .map((r, i) => ({ r, i }))
      .sort((a, b) => (ORDER[a.r.status] ?? 1) - (ORDER[b.r.status] ?? 1) || a.i - b.i)
      .map((x) => x.r);
  const misses = () => rows().filter((r) => r.status !== "meets");
  const meets = () => rows().filter((r) => r.status === "meets");
  return (
    <section class="po-reqs" id="po-reqs">
      <div class="ap-head">
        <h3 class="eyebrow">
          Requirements <span class="count">{rows().length || ""}</span>
          <Show when={draft()}>
            <span class="co-count">Jev draft · full check needed</span>
          </Show>
        </h3>
        <AskAgent class="text-btn" label={props.d.reqs.length ? "Re-check fit" : "Check fit"} text={() => prompts.fitCheck(store.index()?.root ?? "", props.d.path).text} />
      </div>
      <Show when={rows().length} fallback={<p class="muted small">No fit check yet. Use Check fit to ask an agent for one.</p>}>
        <ul class="po-rows">
          <For each={misses()}>{(r) => <ReqRow r={r} />}</For>
        </ul>
        <Show when={meets().length}>
          <h4 class="co-sub">Meets · {meets().length}</h4>
          <ul class="po-rows po-meets">
            <For each={meets()}>
              {(r, i) => (
                <li class="bd-item">
                  <button type="button" class="po-meet" aria-expanded={pop.open() === i()} onClick={() => pop.toggle(i())} disabled={!r.note}>
                    <Dot tone="good" />
                    <span class="po-req">{reqText(r.requirement)}</span>
                    <Kind r={r} />
                    <Show when={r.note}>
                      <Chev />
                    </Show>
                  </button>
                  <Show when={pop.open() === i()}>
                    <Popover class="bd-pop" role="dialog" aria-label="Evidence" onClose={pop.close}>
                      <ClaimLinks ids={r.claims} />
                      <p class="po-note">{r.note}</p>
                    </Popover>
                  </Show>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Show>
    </section>
  );
}

function Kind(props: { r: Req }) {
  const k = () => rowKind(props.r.requirement);
  return (
    <Show when={k() !== "req"}>
      <span class="po-kind">{KIND_LABEL[k()].toLowerCase()}</span>
    </Show>
  );
}

function ReqRow(props: { r: Req }) {
  return (
    <li class="po-row">
      <Dot tone={tone(props.r.status)} />
      <div class="po-main">
        <div class="po-line">
          <span class="po-req">{reqText(props.r.requirement)}</span>
          <Kind r={props.r} />
          <span class={`po-status tone-${tone(props.r.status)}`}>{props.r.status.replace("-", " ")}</span>
        </div>
        <Show when={props.r.claims.length}>
          <ClaimLinks ids={props.r.claims} />
        </Show>
        <Show when={props.r.note}>
          <p class="po-note">{props.r.note}</p>
        </Show>
      </div>
    </li>
  );
}

// The rest of the file: the fetched posting text and any notes, under the file's own headings.
export function PostingText(props: { html: string }) {
  return (
    <Show when={props.html.trim()}>
      <section class="po-text" id="po-text">
        <div class="prose" innerHTML={props.html} />
      </section>
    </Show>
  );
}

