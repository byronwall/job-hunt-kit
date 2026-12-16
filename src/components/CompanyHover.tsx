import { A } from "@solidjs/router";
import { createSignal, For, onCleanup, Show, type JSX } from "solid-js";
import { fmtDate, FIT_ORDER, statusOf, store } from "../lib/client.ts";
import { money } from "./Facts.tsx";
import { payBrief } from "./FitBreakdown.tsx";
import { Popover } from "./Popover.tsx";
import { Dot, Logo, tone } from "./ui.tsx";

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};
const ym = (d?: string) => (d ? `${fmtDate(`${String(d).slice(0, 7)}-15`).replace(/ \d+$/, "")} ${String(d).slice(0, 4)}` : "");
const REMOTE: Record<string, string> = { "remote-us": "Remote (US)", "remote-global": "Remote (global)", hybrid: "Hybrid", onsite: "On site" };
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

// The company link with a hover card: open after a short delay, stay open while the pointer is on
// the link or the card. Focus opens it at once for keyboard users; Esc closes it.
export function CompanyHover(props: { slug: string; children: JSX.Element; current?: string }) {
  const [shown, setShown] = createSignal(false);
  let link!: HTMLAnchorElement;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const clear = () => timer && clearTimeout(timer);
  const show = (delay: number) => {
    clear();
    timer = setTimeout(() => setShown(true), delay);
  };
  const hide = (delay = 160) => {
    clear();
    timer = setTimeout(() => setShown(false), delay);
  };
  onCleanup(clear);
  return (
    <>
      <A
        ref={link}
        href={`/companies?sel=companies/${props.slug}.md`}
        class="company-link"
        onPointerEnter={() => show(450)}
        onPointerLeave={() => hide()}
        onFocus={() => show(0)}
        onBlur={() => hide(0)}
        onClick={() => hide(0)}
      >
        {props.children}
      </A>
      <Show when={shown()}>
        <Popover class="co-card" role="tooltip" anchor={link} portal onClose={() => hide(0)} onPointerEnter={() => clear()} onPointerLeave={() => hide()}>
          <CompanyCard slug={props.slug} current={props.current} />
        </Popover>
      </Show>
    </>
  );
}

// Dense company summary: who they are, money, people, concerns, and every saved posting.
function CompanyCard(props: { slug: string; current?: string }) {
  const items = () => store.index()?.items ?? [];
  const c = () => items().find((i) => i.kind === "company" && i.slug === props.slug);
  const posts = () =>
    items()
      .filter((i) => i.kind === "posting" && i.company === props.slug)
      .sort((a, b) => (FIT_ORDER[a.fit] ?? 3) - (FIT_ORDER[b.fit] ?? 3) || (b.measures?.pay?.max ?? 0) - (a.measures?.pay?.max ?? 0));
  const counts = () => {
    const n: Record<string, number> = {};
    for (const p of posts()) n[p.fit] = (n[p.fit] ?? 0) + 1;
    return (["strong", "maybe", "poor", "unchecked"] as const).filter((k) => n[k]).map((k) => ({ k, n: n[k] }));
  };
  return (
    <Show when={c()} fallback={<div class="muted">No company file for {props.slug}.</div>}>
      {(co) => {
        const f = () => co().facts ?? {};
        const people = () => (f().employees ? `~${f().employees!.toLocaleString()} people` : co().size && co().size !== "unknown" ? `${co().size!.replace("-", "–")} people` : "");
        const facts = () =>
          [
            f().founded && `Founded ${f().founded}`,
            f().hq,
            people(),
            f().ceo && `CEO ${f().ceo}`,
          ].filter(Boolean) as string[];
        const money_ = () =>
          [
            f().ticker ? `Public · ${f().ticker}` : f().last_round?.stage ? [f().last_round!.stage, money(f().last_round!.amount), ym(f().last_round!.date)].filter(Boolean).join(" ") : co().stage,
            f().funding && `${money(f().funding)} raised`,
            f().valuation?.amount && `${money(f().valuation!.amount)} ${f().ticker ? "mkt cap" : "valuation"}`,
            f().revenue?.amount && `${money(f().revenue!.amount)} revenue${f().revenue!.year ? ` (${f().revenue!.year})` : ""}`,
          ].filter(Boolean) as string[];
        return (
          <>
            <div class="cc-head">
              <Logo slug={co().slug} name={co().title} size={28} />
              <div class="cc-name">
                <strong>{co().title}</strong>
                <Show when={co().url}>
                  <a href={co().url} target="_blank" rel="noreferrer" class="muted small">
                    {host(co().url!)} ↗
                  </a>
                </Show>
              </div>
              <span class={`badge badge-${tone(co().fit)} small`}>{co().fit === "unknown" ? "Fit unknown" : `${cap(co().fit)} fit`}</span>
              <Show when={co().status}>
                <span class="badge badge-none small">{co().status}</span>
              </Show>
            </div>
            <Show when={co().why}>
              <p class="cc-why">{co().why}</p>
            </Show>
            <dl class="cc-grid">
              <Show when={facts().length}>
                <dt>Company</dt>
                <dd>{facts().join(" · ")}</dd>
              </Show>
              <Show when={money_().length}>
                <dt>Money</dt>
                <dd>{money_().join(" · ")}</dd>
              </Show>
              <Show when={f().investors?.length}>
                <dt>Backers</dt>
                <dd class="clip">{f().investors!.join(", ")}</dd>
              </Show>
              <Show when={co().remote || co().tags?.length}>
                <dt>Work</dt>
                <dd>{[REMOTE[co().remote] ?? co().remote, ...(co().tags ?? [])].filter(Boolean).join(" · ")}</dd>
              </Show>
              <Show when={co().flags.length}>
                <dt>Concerns</dt>
                <dd class="tone-bad">{co().flags.join("; ")}</dd>
              </Show>
            </dl>
            <Show when={co().summary}>
              <p class="cc-notes">{co().summary}</p>
            </Show>
            <div class="cc-posts">
              <div class="cc-posts-head">
                <span class="eyebrow inline">Postings · {posts().length}</span>
                <For each={counts()}>
                  {(x) => (
                    <span class="cc-count">
                      <Dot tone={tone(x.k)} /> {x.n} {x.k}
                    </span>
                  )}
                </For>
              </div>
              <ul>
                <For each={posts().slice(0, 5)}>
                  {(p) => (
                    <li classList={{ dim: p.fit === "poor" || statusOf(p) === "dropped", here: p.path === props.current }}>
                      <Dot tone={tone(p.fit)} title={`${p.fit} fit`} />
                      <A href={`/postings?status=all&fit=all&sel=${encodeURIComponent(p.path)}`} class="cc-title">
                        {p.title}
                      </A>
                      <span class="muted small nowrap">{statusOf(p) !== "new" ? statusOf(p) : ""}</span>
                      <span class={`num small nowrap tone-${payBrief(p.measures).tone}`}>{payBrief(p.measures).text}</span>
                    </li>
                  )}
                </For>
              </ul>
              <Show when={posts().length > 5}>
                <div class="muted small">+{posts().length - 5} more on the company page</div>
              </Show>
            </div>
            <div class="cc-foot muted small">
              <span>{f().as_of ? `Facts as of ${fmtDate(String(f().as_of))}` : "No sourced facts yet"}</span>
              <A href={`/companies?sel=companies/${props.slug}.md`}>Open company →</A>
            </div>
          </>
        );
      }}
    </Show>
  );
}
