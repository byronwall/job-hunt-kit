import { A } from "@solidjs/router";
import { createSignal, For, type JSX, onCleanup, onMount, Show } from "solid-js";
import { fmtDate, statusOf, store } from "../lib/client.ts";
import { payMax, score } from "../lib/rank.ts";
import type { DocView, Item } from "../lib/types.ts";
import { CompanyLog } from "./Application.tsx";
import { money, shortStage, ym } from "./Facts.tsx";
import { payBrief, ReqBar } from "./FitBreakdown.tsx";
import { Popover } from "./Popover.tsx";
import { hiringText, isWarm, TeamDetail, TeamPips } from "./HiringTeam.tsx";
import { type NavItem, StickyHead } from "./StickyHead.tsx";
import { ROUTE_LABEL, RouteFacts, routeTone } from "./People.tsx";
import { TriageButtons } from "./Triage.tsx";
import { Dot, Logo, tone } from "./ui.tsx";

// Company detail. A sticky three-line header holds identity, fit, stage, the profile in one line
// (full profile in a popover), and links to each section with live counts. Below it, the main
// column: what the company is, why it fits, its postings grouped by what the user does next, then
// research. Rail: ways in (people, hiring teams) and notes. Narrower panes turn the rail into
// bands above and below the postings (see .co-body CSS).

const ACTIVE = ["shortlist", "applied", "talking", "interviewing", "offer"];
const OUT = ["dropped", "closed", "rejected"];
const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return u;
  }
};

export function CompanyBody(props: { d: DocView; co?: Item; reload: () => void }) {
  const m = () => props.d.meta;
  const slug = () => props.d.path.replace(/^companies\/|\.md$/g, "");
  const concerns = () => [m().concerns].flat().filter(Boolean).map((c) => String(c).replace(/\.+$/, ""));
  return (
    <div class="co-body">
      <div class="co-top">
        <Show when={props.d.lead && leadCut()}>
          <div class="prose co-lead" innerHTML={props.d.lead} />
        </Show>
        <Show when={m().why || concerns().length}>
          <p class="co-fitwhy">
            <span class="co-fitwhy-k">Why {fitLabel(m().fit).toLowerCase()}</span>
            {m().why}
            <Show when={concerns().length}>
              <span class="co-concerns"> Concerns: {concerns().join("; ")}.</span>
            </Show>
          </p>
        </Show>
      </div>
      <CompanyPostings slug={slug()} />
      <aside class="co-rail">
        <RailPeople routes={props.co?.routes} />
        <RailTeams co={props.co} />
        <div class="rs-log" id="co-log">
          <CompanyLog path={props.d.path} slug={slug()} log={props.d.log ?? []} onChanged={props.reload} />
        </div>
      </aside>
      <section class="co-notes" id="co-notes">
        <h3 class="eyebrow">Research</h3>
        <Show when={props.d.html.trim()}>
          <div class="prose" innerHTML={props.d.html} />
        </Show>
        <Runs slugs={[m().research ?? []].flat()} />
      </section>
    </div>
  );
}

const fitLabel = (fit?: string) => (!fit || fit === "unknown" || fit === "unchecked" ? "Fit unknown" : `${fit[0].toUpperCase()}${fit.slice(1)} fit`);
const REMOTE: Record<string, string> = { "remote-us": "Remote US", "remote-global": "Remote global", hybrid: "Hybrid", onsite: "Onsite" };
const sizeOf = (m: Record<string, any>) => {
  const n = m.facts?.employees;
  if (n) return `~${Number(n).toLocaleString()} people`;
  return m.size && m.size !== "unknown" ? `${String(m.size).split(" (")[0].replace("-", "–")} people` : "";
};
const yr = (d?: string) => (d ? `’${String(d).slice(2, 4)}` : "");

// The profile as short parts for the header line, most useful first. Parts that do not fit drop out
// whole; the popover has all of them.
function profileParts(m: Record<string, any>) {
  const f = m.facts ?? {};
  const round = f.ticker
    ? f.ticker
    : f.last_round?.stage
      ? [f.last_round.stage, money(f.last_round.amount), yr(f.last_round.date)].filter(Boolean).join(" ")
      : shortStage(m.stage);
  const worth = f.valuation?.amount ? `${money(f.valuation.amount)} ${f.ticker ? "cap" : "val"}` : f.funding ? `${money(f.funding)} raised` : "";
  return [REMOTE[String(m.remote)], sizeOf(m), round, worth, (f.hq ?? "").split(",")[0], f.founded && `founded ${f.founded}`].filter(Boolean) as string[];
}

// Postings at one company, split by what the user does next. Best fit score first in each group.
function postingGroups(slug: string) {
  const all = (store.index()?.items ?? [])
    .filter((i) => i.kind === "posting" && i.company === slug)
    .sort((a, b) => score(b) - score(a) || payMax(b) - payMax(a));
  const isOut = (i: Item) => OUT.includes(statusOf(i)) || (i.fit === "poor" && !ACTIVE.includes(statusOf(i)));
  return {
    all,
    active: all.filter((i) => ACTIVE.includes(statusOf(i))),
    triage: all.filter((i) => !ACTIVE.includes(statusOf(i)) && !isOut(i)),
    out: all.filter(isOut),
  };
}

// True when the header's one-line description is cut off (or hidden); the body then shows it in full.
const [leadCut, setLeadCut] = createSignal(true);

// Sticky header: name, website, and profile with fit and stage at the right; the description;
// links to each section with counts (see StickyHead).
export function CompanyHead(props: { d: DocView; co?: Item; actions?: JSX.Element }) {
  const m = () => props.d.meta;
  const slug = () => props.d.path.replace(/^companies\/|\.md$/g, "");
  const pop = usePop();
  let desc: HTMLElement | undefined;
  const nav = (): NavItem[] => {
    const g = postingGroups(slug());
    const open = g.active.length + g.triage.length;
    const rs = props.co?.routes;
    const ps = (rs ?? []).filter((r) => r.route !== "none");
    const best = ["current", "connector", "former", "snapshot"].find((k) => ps.some((r) => r.route === k));
    const team = (props.co?.teams ?? []).flatMap((t) => t.people);
    const warm = team.filter(isWarm).length;
    const logs = (props.d.log ?? []).length + g.all.reduce((n, p) => n + (p.log?.length ?? 0), 0);
    const runs = [m().research ?? []].flat().length;
    return [
      { id: "co-posts", label: "Postings", n: open, hint: g.active.length ? `${g.active.length} in progress` : !open ? (g.all.length ? "none open" : "none saved") : "" },
      { id: "co-people", label: "People", n: ps.length, hint: !rs ? "not checked" : best ? ROUTE_LABEL[best] : "no route", tone: !rs ? "" : best ? routeTone(best) : "none" },
      { id: "co-teams", label: "Hiring", n: team.length, hint: !team.length ? "not mapped" : warm ? `${warm} warm` : `${props.co!.teams!.length} ${props.co!.teams!.length === 1 ? "team" : "teams"}`, tone: warm ? "good" : "" },
      { id: "co-log", label: "Notes", n: logs, hint: "" },
      { id: "co-notes", label: "Research", n: runs, hint: "" },
    ];
  };
  onMount(() => {
    if (!desc) return;
    const check = () => setLeadCut(!desc!.clientWidth || desc!.scrollWidth > desc!.clientWidth + 1);
    const ro = new ResizeObserver(check);
    ro.observe(desc);
    check();
    onCleanup(() => ro.disconnect());
  });
  return (
    <StickyHead
      logo={<Logo slug={slug()} name={m().name} size={40} fit={m().fit} />}
      l1={
        <div class="ch-l1">
          <h1 class="ch-name">{m().name ?? slug()}</h1>
          <Show when={m().website}>
            <a class="ch-site" href={m().website} target="_blank" rel="noreferrer">
              {host(m().website)} ↗
            </a>
          </Show>
          <button type="button" class="ch-facts" aria-expanded={pop.open() === 0} aria-label="Company profile" onClick={() => pop.toggle(0)}>
            <span class="ch-parts">
              <For each={profileParts(m())} fallback={<span>Profile</span>}>
                {(t) => <span class="ch-part">{t}</span>}
              </For>
            </span>
            <Chev />
          </button>
          <Show when={pop.open() === 0}>
            <Popover class="bd-pop ch-pop" role="dialog" aria-label="Company profile" onClose={pop.close}>
              <Profile meta={m()} links={props.d.links} />
            </Popover>
          </Show>
        </div>
      }
      actions={
        <>
          <span class={`badge badge-${tone(m().fit)}`}>{fitLabel(m().fit)}</span>
          {props.actions}
        </>
      }
      l2={
        <div class="ch-l2">
          <Show when={props.d.lead} fallback={<span class="ch-desc faint">No description yet.</span>}>
            <span class="ch-desc" ref={desc} innerHTML={props.d.lead!.replace(/<\/?p>/g, "").trim()} />
          </Show>
        </div>
      }
      nav={nav()}
    />
  );
}

export const Chev = () => (
  <svg class="bd-chev" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
    <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.4" />
  </svg>
);

// Postings in three groups: in progress, to triage (best score first), and a hidden group of
// poor fits, drops, and closed postings.
function CompanyPostings(props: { slug: string }) {
  const [showOut, setShowOut] = createSignal(false);
  const g = () => postingGroups(props.slug);
  const all = () => g().all;
  const active = () => g().active;
  const triage = () => g().triage;
  const out = () => g().out;
  return (
    <section class="co-posts" id="co-posts">
      <h3 class="eyebrow">
        Postings · {all().length}
        <span class="co-count">
          {[active().length && `${active().length} in progress`, triage().length && `${triage().length} to triage`, out().length && `${out().length} out`].filter(Boolean).join(" · ")}
        </span>
      </h3>
      <Show when={all().length} fallback={<p class="muted">No postings saved for this company.</p>}>
        <Show when={active().length}>
          <PostingRows title="In progress" rows={active()} />
        </Show>
        <Show when={triage().length}>
          <PostingRows title={active().length ? "To triage" : ""} rows={triage()} />
        </Show>
        <Show when={!active().length && !triage().length}>
          <p class="muted small">Every posting here is a poor fit, dropped, or closed.</p>
        </Show>
        <Show when={out().length}>
          <button type="button" class="text-btn co-more" aria-expanded={showOut()} onClick={() => setShowOut(!showOut())}>
            {showOut() ? "Hide" : "Show"} {out().length} poor fit, dropped, or closed
          </button>
          <Show when={showOut()}>
            <PostingRows rows={out()} dim />
          </Show>
        </Show>
      </Show>
    </section>
  );
}

function PostingRows(props: { title?: string; rows: Item[]; dim?: boolean }) {
  return (
    <>
      <Show when={props.title}>
        <h4 class="co-sub">{props.title}</h4>
      </Show>
      <ul class="co-postings" classList={{ "co-out": props.dim }}>
        <For each={props.rows}>
          {(i) => {
            const pay = () => payBrief(i.measures);
            const st = () => statusOf(i);
            return (
              <li>
                <Dot tone={tone(i.fit)} title={`${i.fit} fit`} />
                <div class="cp-main">
                  <A href={`/postings?status=all&fit=all&sel=${encodeURIComponent(i.path)}`} class="wrap-link r-title">
                    {i.title}
                  </A>
                  <Show when={st() !== "new" && st() !== "shortlist"}>
                    <span class={`stage-tag st-${st()}`}>{st()}</span>
                  </Show>
                  <Show when={i.why}>
                    <div class="muted small">{i.why}</div>
                  </Show>
                </div>
                <div class="cp-side">
                  <ReqBar m={i.measures} width={44} />
                  <span class={`num small tone-${pay().tone}`}>{pay().text}</span>
                  <TriageButtons path={i.path} status={st()} small />
                </div>
              </li>
            );
          }}
        </For>
      </ul>
    </>
  );
}

// Which popover in one section is open (-1 for none). Popover.tsx closes it on Esc or an outside press.
export function usePop() {
  const [open, setOpen] = createSignal(-1);
  return { open, toggle: (i: number) => setOpen(open() === i ? -1 : i), close: () => setOpen(-1) };
}

// A rail row: name and a mark on the first line, one muted line under it; the row opens its detail.
function RailRow(props: { i: number; pop: ReturnType<typeof usePop>; name: JSX.Element; mark: JSX.Element; sub: JSX.Element; label: string; children: JSX.Element }) {
  const on = () => props.pop.open() === props.i;
  return (
    <div class="bd-item">
      <button type="button" class="rr-btn" aria-expanded={on()} onClick={() => props.pop.toggle(props.i)}>
        <span class="rr-line">
          <span class="rr-name">{props.name}</span>
          {props.mark}
        </span>
        <span class="rr-sub">{props.sub}</span>
      </button>
      <Show when={on()}>
        <Popover class="bd-pop rail-pop" role="dialog" aria-label={props.label} onClose={props.pop.close}>
          {props.children}
        </Popover>
      </Show>
    </div>
  );
}

function RailPeople(props: { routes?: Item["routes"] }) {
  const pop = usePop();
  const n = () => (props.routes ?? []).filter((r) => r.route !== "none").length;
  return (
    <section class="rail-sec rs-people" id="co-people">
      <h3 class="eyebrow">People to ask · {n()}</h3>
      <Show when={props.routes} fallback={<p class="muted small">Nobody has checked yet. Run the connections skill for this company.</p>}>
        <For each={props.routes}>
          {(r, i) => (
            <RailRow
              i={i()}
              pop={pop}
              label={r.name}
              name={r.route === "none" ? "No known route" : r.name}
              mark={<span class={`route-tag rt-${routeTone(r.route)}`}>{ROUTE_LABEL[r.route] ?? r.route}</span>}
              sub={r.route === "none" ? r.next : `${r.job.split(" · ")[0]} · Next: ${r.next}`}
            >
              <RouteFacts r={r} />
            </RailRow>
          )}
        </For>
      </Show>
    </section>
  );
}

function RailTeams(props: { co?: Item }) {
  const pop = usePop();
  const teams = () => props.co?.teams ?? [];
  const postingTitle = (slug: string) => store.index()?.items.find((i) => i.kind === "posting" && i.company === props.co?.slug && i.path.endsWith(`/${slug}.md`))?.title ?? slug;
  return (
    <section class="rail-sec rs-teams" id="co-teams">
      <h3 class="eyebrow">Hiring teams · {teams().length}</h3>
      <Show when={teams().length} fallback={<p class="muted small">Not mapped. Run the hiring-team skill on a shortlisted posting.</p>}>
        <For each={teams()}>
          {(t, i) => (
            <RailRow i={i()} pop={pop} label={t.name} name={t.name === "All teams" ? "Whole company" : t.name} mark={<TeamPips teams={[t]} />} sub={hiringText([t])}>
              <Show when={t.postings.length}>
                <div class="small muted rail-for">For {t.postings.map(postingTitle).join(", ")}</div>
              </Show>
              <TeamDetail teams={[t]} company={props.co?.title ?? ""} />
            </RailRow>
          )}
        </For>
      </Show>
    </section>
  );
}

// The full profile for the header popover: every fact, with its sources.
function Profile(props: { meta: Record<string, any>; links?: string }) {
  const f = () => props.meta.facts ?? {};
  const rows = () =>
    (
      [
        ["Founded", f().founded ? String(f().founded) : ""],
        ["HQ", f().hq],
        ["People", sizeOf(props.meta)],
        ["Remote", REMOTE[String(props.meta.remote)]],
        ["CEO", f().ceo],
        ["Last round", [f().last_round?.stage, money(f().last_round?.amount), ym(f().last_round?.date)].filter(Boolean).join(" · ")],
        [f().ticker ? "Market cap" : "Valuation", [money(f().valuation?.amount), ym(f().valuation?.date)].filter(Boolean).join(" · ")],
        ["Raised", money(f().funding)],
        ["Revenue", [money(f().revenue?.amount), f().revenue?.year].filter(Boolean).join(" · ")],
        ["Ticker", f().ticker],
        ["Stage", !f().last_round && !f().ticker ? props.meta.stage : ""],
        ["Investors", (f().investors ?? []).join(", ")],
      ] as [string, string | undefined][]
    ).filter(([, v]) => v);
  const srcs = () => [...new Map((f().sources ?? []).map((u: string) => [host(u), u])).values()] as string[];
  return (
    <section class="ch-profile">
      <Show when={props.meta.website}>
        <a class="ch-pop-site" href={props.meta.website} target="_blank" rel="noreferrer">
          {host(props.meta.website)} ↗
        </a>
      </Show>
      <Show when={props.links}>
        <span class="ch-pop-links" innerHTML={` · ${props.links}`} />
      </Show>
      <Show when={rows().length} fallback={<p class="muted small">No profile facts yet.</p>}>
        <dl class="rail-facts">
          <For each={rows()}>
            {([k, v]) => (
              <>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </>
            )}
          </For>
        </dl>
      </Show>
      <div class="rail-src small muted">
        <Show when={srcs().length} fallback={<span>No sourced facts. Size and stage come from research runs.</span>}>
          <span>Sources{f().as_of ? `, ${fmtDate(String(f().as_of))}` : ""}: </span>
          <For each={srcs()}>
            {(u, i) => (
              <>
                {i() ? ", " : ""}
                <a href={u} target="_blank" rel="noreferrer">
                  {host(u)}
                </a>
              </>
            )}
          </For>
        </Show>
      </div>
    </section>
  );
}

// The research runs that found or updated this company, newest first.
function Runs(props: { slugs: string[] }) {
  const runs = () =>
    props.slugs
      .map((s) => store.index()?.items.find((i) => i.kind === "research" && i.slug === s) ?? ({ slug: s, title: s, date: s.slice(0, 10) } as Item))
      .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <Show when={runs().length}>
      <section class="rs-runs">
        <h4 class="co-sub">Found in {runs().length} research {runs().length === 1 ? "run" : "runs"}</h4>
        <ul class="rail-runs">
          <For each={runs()}>
            {(r) => (
              <li>
                <A href={`/research/${r.slug}`} class="wrap-link">
                  {r.title}
                </A>
                <span class="muted small num">{r.date ? fmtDate(r.date) : ""}</span>
              </li>
            )}
          </For>
        </ul>
      </section>
    </Show>
  );
}
