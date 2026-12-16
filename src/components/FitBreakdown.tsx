import { createSignal, For, Show, type JSX } from "solid-js";
import { getDraft } from "../lib/client.ts";
import { KIND_LABEL, reqText, scoreRows, WEIGHTS, type Score, type ScoredRow } from "../lib/fit-score.ts";
import "./fit-score.css";
import { PAY_LABEL } from "../lib/jev-rules.ts";
import type { Measures } from "../lib/measures.ts";
import type { Req, Route, Team } from "../lib/types.ts";
import { reachText, RouteList, RoutePips } from "./People.tsx";
import { hiringText, TeamDetail, TeamPips } from "./HiringTeam.tsx";
import { Bar, JEV_ROWS, JevDetail, JevSignals, jevVerdict, type Jev, type Tone } from "./JevRead.tsx";
import { ClaimLinks, Dot } from "./ui.tsx";
import { Popover } from "./Popover.tsx";

const k = (n: number) => `$${Math.round(n / 1000)}K`;
const AXIS = { min: 100_000, max: 350_000 };
const pct = (n: number) => `${(Math.min(Math.max(n, AXIS.min), AXIS.max) - AXIS.min) / (AXIS.max - AXIS.min) * 100}%`;

// Stacked bar of requirement statuses. Fixed width so lists never shift.
export function ReqBar(props: { m?: Measures; width?: number }) {
  const r = () => props.m?.reqs;
  const seg = (n: number, cls: string) => (r()?.total ? <span class={`seg-${cls}`} style={{ width: `${(n / r()!.total) * 100}%` }} /> : null);
  return (
    <span
      class="reqbar"
      classList={{ draft: !!r()?.draft }}
      style={{ width: `${props.width ?? 72}px` }}
      title={r()?.total ? `${r()!.draft ? "Jev quick pass (full check needed): " : ""}${r()!.meets} meet · ${r()!.partial} partial · ${r()!.evidence} needs evidence · ${r()!.gap} gap` : "No fit check yet"}
    >
      <Show when={r()?.total} fallback={<span class="seg-empty" />}>
        {seg(r()!.meets, "good")}
        {seg(r()!.partial, "warn")}
        {seg(r()!.evidence, "evidence")}
        {seg(r()!.gap, "bad")}
      </Show>
    </span>
  );
}

function PayScale(props: { m: Measures }) {
  const p = () => props.m.pay;
  return (
    <span class="scale pay">
      <span class="tick" style={{ left: pct(props.m.floor) }} />
      <Show when={p()}>
        {(pay) => (
          <>
            <span class="band below" style={{ left: pct(pay().min), width: `calc(${pct(Math.min(pay().max, props.m.floor))} - ${pct(pay().min)})` }} />
            <Show when={pay().max > props.m.floor}>
              <span class="band above" style={{ left: pct(Math.max(pay().min, props.m.floor)), width: `calc(${pct(pay().max)} - ${pct(Math.max(pay().min, props.m.floor))})` }} />
            </Show>
          </>
        )}
      </Show>
    </span>
  );
}

function payText(m: Measures) {
  const p = m.pay;
  if (!p) return "No range posted";
  const range = p.min === p.max ? k(p.min) : `${k(p.min)}–${k(p.max)}`;
  if (p.min >= m.floor) return `${range} · all of the range clears the ${k(m.floor)} floor`;
  if (p.max < m.floor) return `${range} · entire range is under the ${k(m.floor)} floor`;
  const share = Math.round(((p.max - m.floor) / (p.max - p.min || 1)) * 100);
  return `${range} · top ${share}% of the range clears the ${k(m.floor)} floor`;
}

// Short pay text for tables, toned against the floor.
export function payBrief(m?: Measures): { text: string; tone: string } {
  const p = m?.pay;
  if (!m || !p) return { text: "—", tone: "none" };
  const text = p.min === p.max ? k(p.min) : `${k(p.min).replace("K", "")}–${k(p.max).replace("$", "")}`;
  return { text, tone: p.min >= m.floor ? "good" : p.max < m.floor ? "bad" : "warn" };
}

function Pips(props: { pass: number; fail: number; unknown: number }) {
  const all = () => [...Array(props.pass).fill("good"), ...Array(props.unknown).fill("warn"), ...Array(props.fail).fill("bad")];
  return (
    <span class="pips">
      {all().map((c) => (
        <span class={`pip pip-${c}`} />
      ))}
    </span>
  );
}

const LEVEL = { ok: "senior or staff", high: "principal (stretch)", low: "below senior", unknown: "level not stated" };
export const PLACE = { remote: "Remote", hybrid: "Hybrid", onsite: "Onsite", unknown: "Not stated" };

const DB_TEXT: Record<string, string> = { remote: "Remote, or hybrid near home", salary: "Base pay at or above the floor", fulltime: "Full-time, not contract", ic: "IC track", location: "Location" };
const dotTone = (v: string) => (v === "yes" || v === "meets" ? "good" : v === "no" || v === "gap" ? "bad" : "warn");

// The fit breakdown: one row per signal, each a button that opens its detail in a popover under the
// row, over the content below (nothing shifts). One popover at a time.
// With Jev answers, a Jev row replaces the Role and Location rows, which only guess from the title.
export function FitBreakdown(props: { m: Measures; jev?: Jev; reqs?: Req[]; draft?: Req[]; meta?: Record<string, any>; path?: string; bigTech?: boolean; onChanged?: () => void; people?: { routes?: Route[]; company: string; teams?: Team[] } }) {
  const r = () => props.m.reqs;
  const d = () => props.m.deal;
  // "Draft with Jev" runs the quick pass, which saves a `## Jev draft` section; then the pane reloads.
  const [running, setRunning] = createSignal(false);
  const [err, setErr] = createSignal("");
  const runDraft = async () => {
    setErr("");
    setRunning(true);
    try {
      await getDraft(props.path!, true);
      props.onChanged?.();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setRunning(false);
    }
  };
  const [open, setOpen] = createSignal("");
  const Row = (rp: { id: string; label: string; bar: JSX.Element; text: JSX.Element; detail?: () => JSX.Element }) => (
    <div class="bd-item">
      <button type="button" class="bd-row" aria-expanded={open() === rp.id} disabled={!rp.detail} onClick={() => setOpen(open() === rp.id ? "" : rp.id)}>
        <span class="bd-label">{rp.label}</span>
        <span class="bd-bar">{rp.bar}</span>
        <span class="bd-text">{rp.text}</span>
        <Show when={rp.detail}>
          <svg class="bd-chev" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
            <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" stroke-width="1.4" />
          </svg>
        </Show>
      </button>
      <Show when={open() === rp.id && rp.detail}>
        <Popover class="bd-pop" role="dialog" aria-label={rp.label} onClose={() => setOpen("")}>
          {rp.detail!()}
        </Popover>
      </Show>
    </div>
  );

  const flags = () => [props.meta?.red_flags].flat().filter(Boolean).map(String);

  return (
    <div class="breakdown">
      <Row
        id="reqs"
        label="Requirements"
        bar={<ReqBar m={props.m} width={260} />}
        text={
          <Show when={r().total} fallback={<span class="muted">No fit check yet</span>}>
            <Show when={r().draft}>
              <span class="muted">Jev draft · </span>
            </Show>
            <strong>{r().meets}</strong> of {r().total} meet
            <Show when={!r().draft}>{[r().partial && `${r().partial} partial`, r().evidence && `${r().evidence} need evidence`, r().gap && `${r().gap} gap`].filter(Boolean).map((t) => ` · ${t}`).join("")}</Show>
          </Show>
        }
        detail={() => (
          <Show when={props.reqs?.length} fallback={<JevDraftView rows={props.draft ?? []} running={running()} err={err()} onRun={runDraft} />}>
            <ReqList rows={props.reqs!} />
          </Show>
        )}
      />
      <Show when={props.m.score?.value != null}>
        <Row
          id="score"
          label="Fit score"
          bar={<ScoreBar s={props.m.score} />}
          text={scoreText(props.m.score, scoreRows(props.reqs?.length ? props.reqs : (props.draft ?? [])))}
          detail={() => <ScoreDetail s={props.m.score} rows={scoreRows(props.reqs?.length ? props.reqs : (props.draft ?? []))} />}
        />
      </Show>
      <Row
        id="pay"
        label="Base pay"
        bar={<PayScale m={props.m} />}
        text={payText(props.m)}
        detail={() => (
          <dl class="pop-facts">
            <dt>Posted</dt>
            <dd>{props.meta?.comp || "No range posted"}</dd>
            <dt>Floor</dt>
            <dd>{k(props.m.floor)} base, from profile/target.md</dd>
            <Show when={props.jev}>
              <dt>Jev read</dt>
              <dd>{(PAY_LABEL[props.jev!.pay] ?? props.jev!.pay).toLowerCase()}</dd>
            </Show>
            <dt>Rule</dt>
            <dd class="muted">Top of range under the floor fails. A range that crosses the floor is unknown, and maybe at most. A range that starts at or above it passes.</dd>
          </dl>
        )}
      />
      <Row
        id="deal"
        label="Deal-breakers"
        bar={<Pips pass={d().pass} fail={d().fail} unknown={d().unknown} />}
        text={
          <Show when={d().total} fallback={<span class="muted">Not checked</span>}>
            {d().pass} of {d().total} pass{d().unknown ? ` · ${d().unknown} unknown` : ""}
            {d().fail ? ` · ${d().fail} fail` : ""}
          </Show>
        }
        detail={() => (
          <>
            <ul class="pop-list">
              <For each={Object.entries((props.meta?.dealbreakers ?? {}) as Record<string, string>)}>
                {([key, v]) => (
                  <li>
                    <Dot tone={dotTone(String(v))} />
                    <span>{DB_TEXT[key] ?? key}</span>
                    <span class="muted">{String(v)}</span>
                  </li>
                )}
              </For>
            </ul>
            <p class="muted pop-note">{flags().length ? `Red flags: ${flags().join(", ")}` : "No red flags recorded."}</p>
          </>
        )}
      />
      <Show
        when={props.jev}
        fallback={
          <>
            <Row
              id="role"
              label="Role"
              bar={
                <span class="scale-slot">
                  <Pips pass={props.m.role.track === "match" ? 1 : 0} unknown={props.m.role.track === "near" ? 1 : 0} fail={props.m.role.track === "miss" ? 1 : 0} />
                  <Pips pass={props.m.role.level === "ok" ? 1 : 0} unknown={props.m.role.level === "high" || props.m.role.level === "unknown" ? 1 : 0} fail={props.m.role.level === "low" ? 1 : 0} />
                </span>
              }
              text={`${props.m.role.why} · ${LEVEL[props.m.role.level]}`}
            />
            <Row
              id="place"
              label="Location · flags"
              bar={
                <span class="scale-slot">
                  <Pips pass={props.m.place === "remote" ? 1 : 0} unknown={props.m.place === "hybrid" || props.m.place === "unknown" ? 1 : 0} fail={props.m.place === "onsite" ? 1 : 0} />
                  <Pips pass={props.m.flags ? 0 : 1} unknown={Math.min(props.m.flags, 4)} fail={0} />
                </span>
              }
              text={`${PLACE[props.m.place]} · ${props.m.flags ? `${props.m.flags} red flag${props.m.flags > 1 ? "s" : ""}` : "no red flags"}`}
            />
          </>
        }
      >
        {(j) => {
          const post = () => ({ title: String(props.meta?.title ?? ""), bigTech: !!props.bigTech });
          const v = () => jevVerdict(j(), post());
          return (
            <Row
              id="jev"
              label="Jev read"
              bar={<JevSignals jev={j()} />}
              text={
                <>
                  <strong>{v().bucket}</strong>
                  {v().reason ? ` · ${v().reason}` : ""} · {JEV_ROWS.length} answers
                </>
              }
              detail={() => <JevDetail jev={j()} post={post()} />}
            />
          );
        }}
      </Show>
      <Show when={props.people}>
        {(pp) => (
          <Row
            id="people"
            label="People to ask"
            bar={<RoutePips routes={pp().routes} />}
            text={reachText(pp().routes)}
            detail={() => (
              <Show when={pp().routes} fallback={<p class="muted">Nobody has checked for people at {pp().company} yet. Ask an agent to run the connections skill for it.</p>}>
                <RouteList routes={pp().routes!} />
              </Show>
            )}
          />
        )}
      </Show>
      <Show when={props.people}>
        {(pp) => (
          <Row
            id="team"
            label="Hiring team"
            bar={<TeamPips teams={pp().teams ?? []} />}
            text={hiringText(pp().teams ?? [])}
            detail={() => <TeamDetail teams={pp().teams ?? []} company={pp().company} />}
          />
        )}
      </Show>
    </div>
  );
}

// Requirements grouped worst first, so what needs work leads. Each row: the requirement in full,
// then its cited claims (ID and title, each opening the claim card) and the note. A Jev draft note
// ("Jev 1.7 of 3") becomes a strength bar instead of text.
const GROUPS = [
  ["gap", "Gaps"],
  ["needs-evidence", "Needs evidence"],
  ["partial", "Partial"],
  ["meets", "Meets"],
] as const;
const jevScore = (note: string) => Number(/^Jev ([\d.]+) of 3$/.exec(note)?.[1] ?? NaN);

function ReqList(props: { rows: Req[] }) {
  const groups = () =>
    GROUPS.map(([s, label]) => ({
      label,
      tone: dotTone(s),
      rows: props.rows.filter((q) => q.status === s).sort((a, b) => (jevScore(a.note) || 0) - (jevScore(b.note) || 0)),
    })).filter((g) => g.rows.length);
  return (
    <div class="req-groups">
      <For each={groups()}>
        {(g) => (
          <section>
            <h4 class="req-group-label">
              <Dot tone={g.tone} /> {g.label} <span class="req-count">{g.rows.length}</span>
            </h4>
            <ul class="req-list">
              <For each={g.rows}>
                {(q) => {
                  const score = jevScore(q.note);
                  return (
                    <li>
                      <span class="req-text">{reqText(q.requirement)}</span>
                      <Show when={!isNaN(score)}>
                        <span class="req-score">
                          <Bar p={score / 3} tone={g.tone as Tone} />
                          <span>{score.toFixed(1)}</span>
                        </span>
                      </Show>
                      <Show when={q.claims.length || (q.note && isNaN(score))}>
                        <div class="req-sub">
                          <Show when={q.claims.length} fallback={<span class="faint">No claims cited</span>}>
                            <ClaimLinks ids={q.claims} titles />
                          </Show>
                          <Show when={q.note && isNaN(score)}>
                            <p class="req-note">{q.note}</p>
                          </Show>
                        </div>
                      </Show>
                    </li>
                  );
                }}
              </For>
            </ul>
          </section>
        )}
      </For>
    </div>
  );
}

// Jev's quick-pass fit table, shown when a posting has no full fit check. A draft, not a verdict:
// the fit-check skill (an LLM pass) confirms each row and cites claims.
function JevDraftView(props: { rows: Req[]; running: boolean; err: string; onRun: () => void }) {
  return (
    <>
      <div class="pop-head">
        <span>
          <Show when={props.rows.length} fallback={<span class="muted">No fit check yet.</span>}>
            <strong>Jev quick pass</strong> <span class="muted">· a draft until the full fit check confirms each row</span>
          </Show>
        </span>
        <button type="button" class="btn btn-sm" disabled={props.running} onClick={props.onRun}>
          {props.running ? "Drafting…" : props.rows.length ? "Redo" : "Draft with Jev"}
        </button>
      </div>
      <Show when={props.err}>
        <p class="draft-err">{props.err}</p>
      </Show>
      <Show when={props.rows.length} fallback={<p class="muted">Jev drafts a table from the posting text and your claims in a few seconds. Fit check above copies the prompt for a full check.</p>}>
        <ReqList rows={props.rows} />
      </Show>
    </>
  );
}

// Weighted fit score (src/lib/fit-score.ts). In lists: the number alone, fixed width. A Jev draft
// score is muted; a failed deal-breaker strikes it through, and sorts sink it to the bottom.
export function ScoreNum(props: { s?: Score }) {
  const s = () => props.s;
  return (
    <span
      class="score-num"
      classList={{ draft: !!s()?.draft, blocked: !!s()?.blocked }}
      title={s()?.value == null ? "No fit check yet" : `${s()!.draft ? "Jev draft score (full check needed)" : "Fit score"}${s()!.blocked ? " · a deal-breaker fails" : ""}`}
    >
      {s()?.value ?? "—"}
    </span>
  );
}

function ScoreBar(props: { s: Score }) {
  return (
    <span class="score-track" classList={{ draft: props.s.draft, blocked: props.s.blocked }}>
      <span style={{ width: `${props.s.value ?? 0}%` }} />
    </span>
  );
}

function scoreText(s: Score, rows: ScoredRow[]) {
  const req = rows.filter((r) => r.kind === "req");
  return (
    <>
      <Show when={s.draft}>
        <span class="muted">Jev draft · </span>
      </Show>
      <strong>{s.value}</strong> of 100 · {req.filter((r) => r.status === "meets").length} of {req.length} required meet
      <Show when={s.blocked}>
        <span class="tone-bad"> · a deal-breaker fails</span>
      </Show>
    </>
  );
}

// Every row with its kind, status, and points, the biggest losses first.
function ScoreDetail(props: { s: Score; rows: ScoredRow[] }) {
  const rows = () => [...props.rows].sort((a, b) => b.weight - b.earned - (a.weight - a.earned) || b.weight - a.weight);
  const total = () => props.rows.reduce((n, r) => n + r.weight, 0);
  const earned = () => props.rows.reduce((n, r) => n + r.earned, 0);
  const pts = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, ""));
  return (
    <>
      <div class="pop-head">
        <span>
          <strong>{props.s.value}</strong> of 100 <span class="muted">· {pts(earned())} of {pts(total())} points{props.s.draft ? " · from the Jev draft" : ""}</span>
        </span>
      </div>
      <Show when={props.s.blocked}>
        <p class="draft-err">A deal-breaker is "no", so this posting sorts below every other score.</p>
      </Show>
      <ul class="score-rows">
        <For each={rows()}>
          {(r) => (
            <li>
              <span class="req-text">{r.requirement}</span>
              <span class="score-kind" classList={{ minor: r.kind !== "req" }}>{KIND_LABEL[r.kind]}</span>
              <span class="score-status">
                <Dot tone={dotTone(r.status)} /> {r.status}
              </span>
              <span class="score-pts">
                {pts(r.earned)}/{r.weight}
              </span>
            </li>
          )}
        </For>
      </ul>
      <p class="muted pop-note">
        A row earns its kind weight ({Object.entries(WEIGHTS.kind).map(([k, w]) => `${KIND_LABEL[k as keyof typeof KIND_LABEL].toLowerCase()} ${w}`).join(", ")}) times its status share (
        {Object.entries(WEIGHTS.status).map(([k, w]) => `${k} ${w}`).join(", ")}). The kind comes from the requirement text; start a row with [req], [pref], [years], or [scale] to set it. Weights live in src/lib/fit-score.ts.
      </p>
    </>
  );
}
