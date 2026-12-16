import { For } from "solid-js";
import { decide, LOCATION_LABEL, NO, PAY_LABEL, VIEW, YES, type Answers, type Post } from "../lib/jev-rules.ts";

// Jev's answers for one posting, from the `jev:` block that `jh triage --write` saves.
export type Jev = { v: string; location: string; pay: string; p: Record<string, number> };
type Want = "yes" | "no" | "more" | "flag";
export type Tone = "bad" | "warn" | "good" | "ok";

// Color only what matters: a missed gate or a red flag is red, the unsettled band is amber,
// a wanted feature is green, everything else stays neutral.
function toneOf(p: number, want: Want): Tone {
  const band = p >= NO && p < YES;
  if (want === "yes") return p >= YES ? "ok" : band ? "warn" : "bad";
  if (want === "no") return p < NO ? "ok" : band ? "warn" : "bad";
  if (want === "more") return p >= YES ? "good" : "ok";
  return p >= YES ? "bad" : band ? "warn" : "ok";
}

const BUCKET = { good: "Good", "near-miss": "Near-miss", filtered: "Filtered" };
const RANK: Record<Tone, number> = { bad: 0, warn: 1, good: 2, ok: 3 };
export const JEV_ROWS = VIEW.flatMap((g) => g.rows);
const pOf = (j: Jev, id: string) => j.p[id] ?? 0.5;

// The answers that matter most: misses and red flags, then unsettled answers, then the strongest wanted features.
export function jevTop(j: Jev, n = 4) {
  return JEV_ROWS.map((r) => ({ ...r, p: pOf(j, r.id), tone: toneOf(pOf(j, r.id), r.want) }))
    .filter((r) => r.tone !== "ok" && r.id !== "senior_level") // nearly always high, says little
    .sort((x, y) => RANK[x.tone] - RANK[y.tone] || Math.abs(y.p - 0.5) - Math.abs(x.p - 0.5))
    .slice(0, n);
}

export function jevVerdict(j: Jev, post: Post) {
  const d = decide({ location: j.location, pay: j.pay, n: j.p as Answers["n"] }, post);
  return { bucket: BUCKET[d.bucket], reason: d.reason };
}

export function Bar(props: { p: number; tone: Tone; class?: string }) {
  return (
    <span class={`jev-bar ${props.class ?? ""} t-${props.tone}`}>
      <span style={{ width: `${props.p * 100}%` }} />
    </span>
  );
}

// Row summary: the top answers as labeled mini bars. Wraps onto a hidden second line, so one
// that does not fit drops out whole.
export function JevSignals(props: { jev: Jev }) {
  return (
    <span class="jev-top">
      <For each={jevTop(props.jev)} fallback={<span class="muted">no flags</span>}>
        {(r) => (
          <span class={`jev-sig t-${r.tone}`}>
            <Bar p={r.p} tone={r.tone} class="jev-mini" />
            {r.label}
          </span>
        )}
      </For>
    </span>
  );
}

// Popover body: every answer, grouped.
export function JevDetail(props: { jev: Jev; post: Post }) {
  const v = () => jevVerdict(props.jev, props.post);
  return (
    <>
      <div class="pop-head">
        <span>
          <strong>{v().bucket}</strong>
          {v().reason ? ` · ${v().reason}` : ""} · {LOCATION_LABEL[props.jev.location] ?? props.jev.location} · pay{" "}
          {(PAY_LABEL[props.jev.pay] ?? props.jev.pay).toLowerCase()}
        </span>
        <span class="faint">Jev {props.jev.v} · % yes</span>
      </div>
      <div class="jev-grid">
        <For each={VIEW}>
          {(g) => (
            <div class="jev-group">
              <span class="jev-group-label">{g.group}</span>
              <For each={g.rows}>
                {(r) => {
                  const p = () => pOf(props.jev, r.id);
                  const t = () => toneOf(p(), r.want);
                  return (
                    <div class={`jev-row t-${t()}`}>
                      <span class="jev-label">{r.label}</span>
                      <Bar p={p()} tone={t()} />
                      <span class="jev-pct">{Math.round(p() * 100)}</span>
                    </div>
                  );
                }}
              </For>
            </div>
          )}
        </For>
      </div>
    </>
  );
}
