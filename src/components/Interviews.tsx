import { A } from "@solidjs/router";
import { For, Show } from "solid-js";
import { today } from "../lib/client.ts";
import type { Interview, Interviewer, Item } from "../lib/types.ts";
import "./hub.css";

// One interview round, the same look everywhere it shows: the home page and the posting pane.
// Agents write `## Interviews` with `pnpm jh interview`; the app only reads it.

// `when:` is `2026-12-15 15:30-16:00 ET` or a bare date.
export function whenOf(iv: Interview) {
  const m = iv.when.match(/^(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}):(\d{2})(?:\s*-\s*(\d{1,2}):(\d{2}))?)?(?:\s+([A-Z]{2,4}))?/);
  const date = m?.[1] ?? iv.date;
  const clock = (h?: string, mi?: string) => (h ? `${Number(h) % 12 || 12}:${mi}` : "");
  const half = (h?: string) => (Number(h) < 12 ? "AM" : "PM");
  const [, , h, mi, h2, mi2, zone] = m ?? [];
  // "3:30–4:00 PM ET"; the first half's AM/PM shows only when the two differ.
  const time = h ? `${clock(h, mi)}${h2 && half(h) !== half(h2) ? ` ${half(h)}` : ""}${h2 ? `–${clock(h2, mi2)}` : ""} ${half(h2 ?? h)}${zone ? ` ${zone}` : ""}` : "";
  const d = new Date(`${date}T12:00:00`);
  return {
    sort: `${date}T${h ? `${h.padStart(2, "0")}:${mi}` : "00:00"}`,
    day: d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }),
    time,
  };
}

// "today", "tomorrow", "in 3 days", "2 days ago".
export function relDay(date: string) {
  const n = Math.round((Date.parse(`${date}T12:00:00`) - Date.parse(`${today()}T12:00:00`)) / 864e5);
  return n === 0 ? "today" : n === 1 ? "tomorrow" : n === -1 ? "yesterday" : n > 0 ? `in ${n} days` : `${-n} days ago`;
}

// upcoming: on or after today with no outcome. waiting: past with no outcome. done: has an outcome.
export const ivState = (iv: Interview) => (iv.outcome ? "done" : iv.date >= today() ? "upcoming" : "waiting");

// Every upcoming round across postings, soonest first.
export const upcomingOf = (postings: Item[]) =>
  postings
    .flatMap((p) => (p.interviews ?? []).filter((iv) => ivState(iv) === "upcoming").map((iv) => ({ p, iv })))
    .sort((a, b) => whenOf(a.iv).sort.localeCompare(whenOf(b.iv).sort));

// A LinkedIn profile when the record has one; otherwise a people search the user can open.
export function Who(props: { w: Interviewer; company?: string }) {
  const search = () => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${props.w.name} ${props.company ?? ""}`.trim())}`;
  return (
    <span class="iv-who">
      <Show when={props.w.url} fallback={<span class="iv-name">{props.w.name}</span>}>
        <a class="iv-name" href={props.w.url} target="_blank" rel="noreferrer" title="LinkedIn profile">
          {props.w.name} <span class="iv-li">in</span>
        </a>
      </Show>
      <Show when={props.w.role}>
        <span class="muted"> · {props.w.role.replace(/\.+$/, "")}</span>
      </Show>
      <Show when={!props.w.url}>
        {" "}
        <a class="iv-find" href={search()} target="_blank" rel="noreferrer" title="No profile saved; search LinkedIn people">
          find on LinkedIn ↗
        </a>
      </Show>
    </span>
  );
}

// Prep: the research run, or "no prep yet" for a round still ahead; then the practice count.
export function Prep(props: { iv: Interview }) {
  const n = () => props.iv.practice.length;
  return (
    <span class="iv-prep">
      <Show when={props.iv.prep} fallback={<span classList={{ "tone-warn": ivState(props.iv) === "upcoming", muted: ivState(props.iv) !== "upcoming" }}>no prep yet</span>}>
        <A href={`/research/${props.iv.prep}`}>prep</A>
      </Show>
      <span class="muted">
        {" · "}
        {n() ? `${n()} practice ${n() === 1 ? "session" : "sessions"}` : "no practice"}
      </span>
    </span>
  );
}

// One round as a row: date and time, round and format, who, prep, and the outcome.
export function InterviewRow(props: { iv: Interview; company?: string }) {
  const w = () => whenOf(props.iv);
  const st = () => ivState(props.iv);
  return (
    <li class="iv-row" classList={{ "iv-done": st() === "done" }}>
      <span class="iv-when num">
        <span class="iv-day">{w().day}</span>
        <span class="muted">{w().time || "no time set"}</span>
      </span>
      <span class="iv-body">
        <span class="iv-l1">
          <span class="iv-round">{props.iv.round}</span>
          <Show when={props.iv.format}>
            <span class="muted"> · {props.iv.format}</span>
          </Show>
        </span>
        <Show when={props.iv.with.length}>
          <span class="iv-l2">
            <For each={props.iv.with}>{(x) => <Who w={x} company={props.company} />}</For>
          </span>
        </Show>
        <span class="iv-l2">
          <Show when={st() === "done"} fallback={<span class={st() === "upcoming" ? "iv-soon" : "tone-warn"}>{st() === "upcoming" ? relDay(props.iv.date) : "outcome not recorded"}</span>}>
            <span>{props.iv.outcome}</span>
          </Show>
          <span class="muted"> · </span>
          <Prep iv={props.iv} />
        </span>
      </span>
    </li>
  );
}

export function InterviewList(props: { interviews: Interview[]; company?: string }) {
  return (
    <ul class="iv-list">
      <For each={props.interviews}>{(iv) => <InterviewRow iv={iv} company={props.company} />}</For>
    </ul>
  );
}
