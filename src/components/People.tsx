import { For, Show } from "solid-js";
import { fmtDate } from "../lib/client.ts";
import type { Reach, Route } from "../lib/types.ts";

// Routes into a company, from its `## People to ask` section (agents write it from the user's contacts, `people_url`).
export const ROUTE_LABEL: Record<string, string> = {
  current: "current job",
  former: "former employee",
  snapshot: "July snapshot",
  connector: "connector",
  none: "no known route",
};
// good: confirmed after the export; warn: an old snapshot or a former employee; none: checked, nothing found.
export const routeTone = (r: string) => (r === "current" || r === "connector" ? "good" : r === "none" ? "none" : "warn");

export const REACH_LABEL: Record<Reach, string> = { checked: "Checked route", snapshot: "Snapshot only", none: "No known route", "": "Not checked" };

const people = (rs: Route[]) => rs.filter((r) => r.route !== "none");
const lastChecked = (rs: Route[]) => rs.map((r) => r.checked).sort().at(-1) ?? "";

// One line for a list or a breakdown row: who, how solid, and when someone last looked.
export function reachText(rs?: Route[]): string {
  if (!rs) return "Not checked yet";
  const ps = people(rs);
  const when = lastChecked(rs) ? ` · checked ${fmtDate(lastChecked(rs))}` : "";
  if (!ps.length) return `No known route${when}`;
  const first = ps[0];
  return `${first.name} (${ROUTE_LABEL[first.route] ?? first.route})${ps.length > 1 ? ` + ${ps.length - 1} more` : ""}${when}`;
}

// Small bars, one per route: green when checked, amber for a snapshot, gray for a check that found nothing.
export function RoutePips(props: { routes?: Route[] }) {
  const rs = () => (props.routes ?? []).slice(0, 6);
  return (
    <span class="pips">
      <Show when={rs().length} fallback={<span class="pip pip-empty" />}>
        <For each={rs()}>{(r) => <span class={`pip pip-${routeTone(r.route)}`} title={`${r.name}: ${ROUTE_LABEL[r.route] ?? r.route}`} />}</For>
      </Show>
    </span>
  );
}

// Full detail for one route: job and relationship evidence apart, then the open question.
export function RouteFacts(props: { r: Route }) {
  return (
    <dl class="pop-facts">
      <dt>Route</dt>
      <dd>{ROUTE_LABEL[props.r.route] ?? props.r.route}</dd>
      <Show when={props.r.job}>
        <dt>Job</dt>
        <dd>{props.r.job}</dd>
      </Show>
      <Show when={props.r.relationship}>
        <dt>Knows you</dt>
        <dd>{props.r.relationship}</dd>
      </Show>
      <Show when={props.r.note}>
        <dt>Limit</dt>
        <dd>{props.r.note}</dd>
      </Show>
      <dt>Next</dt>
      <dd>{props.r.next || "—"}</dd>
      <dt>Checked</dt>
      <dd>{props.r.checked ? fmtDate(props.r.checked) : "—"}</dd>
      <Show when={props.r.url}>
        <dt />
        <dd>
          <a href={props.r.url} target="_blank" rel="noreferrer">
            Open in People ↗
          </a>
        </dd>
      </Show>
    </dl>
  );
}

// Every route, compact, for the posting's People popover.
export function RouteList(props: { routes: Route[] }) {
  return (
    <ul class="pop-list route-list">
      <For each={props.routes}>
        {(r) => (
          <li>
            <span class={`dot dot-${routeTone(r.route)}`} />
            <span>
              <Show when={r.url} fallback={<strong>{r.name}</strong>}>
                <a href={r.url} target="_blank" rel="noreferrer">
                  {r.name}
                </a>
              </Show>
              <Show when={r.job}>
                <span class="muted"> · {r.job}</span>
              </Show>
              <Show when={r.note}>
                <div class="muted small">{r.note}</div>
              </Show>
              <div class="small">Next: {r.next || "—"}</div>
            </span>
            <span class="muted">{ROUTE_LABEL[r.route] ?? r.route}</span>
          </li>
        )}
      </For>
    </ul>
  );
}
