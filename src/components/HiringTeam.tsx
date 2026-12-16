import { For, Show } from "solid-js";
import { fmtDate } from "../lib/client.ts";
import type { Person, Team } from "../lib/types.ts";

// The posting's hiring team, from `## Hiring teams` in its company file (agents write it with the hiring-team skill).
// A posting gets the team whose `postings:` lists it, plus the company's `All teams` block.
export const teamsFor = (teams: Team[] | undefined, posting: string) =>
  (teams ?? []).filter((t) => t.postings.includes(posting) || t.name === "All teams");

const ROLE_LABEL: Record<string, string> = {
  "hiring-manager": "Hiring manager?",
  recruiter: "Recruiter",
  "skip-level": "Skip-level",
  "team-member": "On the team",
  partner: "Partner",
  insider: "Way in",
};
const ROLE_ORDER = ["hiring-manager", "recruiter", "team-member", "partner", "skip-level", "insider"];
const CONF_ORDER = ["confirmed", "likely", "possible", "guess"];
// good: confirmed or likely; warn: possible; none: a guess.
const confTone = (c: string) => (c === "confirmed" || c === "likely" ? "good" : c === "possible" ? "warn" : "none");
// Warm: a path through someone the user knows (a contacts profile under /people/, or a 1st- or 2nd-degree connection).
// A shared school or employer alone is a link to show, not a warm path.
export const isWarm = (p: Person) => /\/people\/|\b(1st|2nd)\b/.test(p.link);

const rank = (p: Person) => ROLE_ORDER.indexOf(p.role) * 10 + CONF_ORDER.indexOf(p.confidence);
const everyone = (ts: Team[]) => ts.flatMap((t) => t.people).sort((a, b) => rank(a) - rank(b));
const bestManager = (ts: Team[]) => everyone(ts).find((p) => p.role === "hiring-manager" && p.confidence !== "guess");

// One line for the breakdown row: the best manager guess, then reach.
export function hiringText(ts: Team[]) {
  if (!ts.length) return <span class="muted">Not mapped yet</span>;
  const ps = everyone(ts);
  const m = bestManager(ts);
  const warm = ps.filter(isWarm).length;
  const mapped = ts.some((t) => t.name !== "All teams");
  return (
    <>
      <Show when={m} fallback={<span class="muted">{mapped ? "No manager guess" : "Team not mapped"}</span>}>
        <strong>{m!.name}</strong> · {m!.confidence} manager
      </Show>
      {` · ${ps.length} ${ps.length === 1 ? "person" : "people"}`}
      <Show when={warm}>
        {" · "}
        <span class="warm-count">{warm} warm</span>
      </Show>
    </>
  );
}

// Small bars, one per person (best first): green confirmed or likely, amber possible, gray a guess.
export function TeamPips(props: { teams: Team[] }) {
  const ps = () => everyone(props.teams).slice(0, 8);
  return (
    <span class="pips">
      <Show when={ps().length} fallback={<span class="pip pip-empty" />}>
        <For each={ps()}>{(p) => <span class={`pip pip-${confTone(p.confidence)}${isWarm(p) ? " pip-warm" : ""}`} title={`${p.name}: ${ROLE_LABEL[p.role] ?? p.role}, ${p.confidence}`} />}</For>
      </Show>
    </span>
  );
}

const links = (reach: string) => reach.split(/\s+·\s+/).filter((u) => /^https?:\/\//.test(u));
const host = (u: string) => {
  const h = new URL(u).hostname.replace(/^www\./, "");
  return h === "linkedin.com" ? "LinkedIn" : h === "github.com" ? "GitHub" : h === "x.com" || h === "twitter.com" ? "X" : h;
};
// A `link:` value may hold a Markdown link to a People profile; show it as a link.
function LinkText(props: { text: string }) {
  const parts = () => props.text.split(/(\[[^\]]+\]\([^)]+\))/);
  return (
    <For each={parts()}>
      {(s) => {
        const m = s.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        return m ? (
          <a href={m[2]} target="_blank" rel="noreferrer">
            {m[1]}
          </a>
        ) : (
          s
        );
      }}
    </For>
  );
}

function PersonRow(props: { p: Person }) {
  const p = () => props.p;
  return (
    <li>
      <span class={`dot dot-${confTone(p().confidence)}`} />
      <span>
        <Show when={p().url} fallback={<strong>{p().name}</strong>}>
          <a href={p().url} target="_blank" rel="noreferrer">
            <strong>{p().name}</strong>
          </a>
        </Show>
        <Show when={p().title}>
          <span class="muted"> · {p().title}</span>
        </Show>
        <Show when={p().link && p().link !== "none"}>
          <div class={`small${isWarm(p()) ? " warm" : ""}`}>
            Link: <LinkText text={p().link} />
          </div>
        </Show>
        <Show when={p().hook}>
          <div class="small">Hook: {p().hook}</div>
        </Show>
        <div class="muted small">{p().evidence}</div>
        <Show when={links(p().reach).length}>
          <div class="small team-reach">
            <For each={links(p().reach)}>
              {(u) => (
                <a href={u} target="_blank" rel="noreferrer">
                  {host(u)} ↗
                </a>
              )}
            </For>
          </div>
        </Show>
      </span>
      <span class="team-tags">
        <span class="muted">{ROLE_LABEL[p().role] ?? p().role}</span>
        <span class={`route-tag rt-${confTone(p().confidence)}`}>{p().confidence}</span>
      </span>
    </li>
  );
}

// The popover: each team, its people best first, then what was searched and what is missing.
export function TeamDetail(props: { teams: Team[]; company: string }) {
  return (
    <Show when={props.teams.length} fallback={<p class="muted">Nobody has mapped the hiring team for this posting at {props.company} yet. Ask an agent to run the hiring-team skill.</p>}>
      <For each={props.teams}>
        {(t) => (
          <div class="team-block">
            <div class="pop-head">
              <strong>{t.name === "All teams" ? `All of ${props.company}` : t.name}</strong>
              <span class="muted small">checked {t.checked ? fmtDate(t.checked) : "—"}</span>
            </div>
            <Show when={t.org}>
              <div class="muted small">{t.org}</div>
            </Show>
            <ul class="pop-list team-list">
              <For each={[...t.people].sort((a, b) => rank(a) - rank(b))}>{(p) => <PersonRow p={p} />}</For>
            </ul>
            <Show when={t.gap}>
              <div class="small">Missing: {t.gap}</div>
            </Show>
          </div>
        )}
      </For>
    </Show>
  );
}
