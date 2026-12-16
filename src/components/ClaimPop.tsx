import { A } from "@solidjs/router";
import { createSignal, For, Show, type JSX } from "solid-js";
import { store } from "../lib/client.ts";
import { Popover } from "./Popover.tsx";
import { Dot, tone } from "./ui.tsx";

// One claim popover for the whole app: a claim link opens it on click, in place, instead of leaving the page.
const [open, setOpen] = createSignal<{ id: string; el: HTMLElement }>();
const findClaim = (id: string) => {
  const ix = store.index();
  return ix?.claims.find((c) => c.id === id) ?? ix?.profile.find((c) => c.id === id);
};

// A claim (or answer, or gap) ID as a link. Click toggles its popover; Cmd/Ctrl-click still opens Claims.
export function ClaimRef(props: { id: string; children?: JSX.Element; class?: string }) {
  const on = () => open()?.id === props.id && open()?.el === ref;
  let ref!: HTMLAnchorElement;
  return (
    <A
      ref={ref}
      href={`/claims?focus=${props.id}`}
      class={`claim-ref ${props.class ?? ""}`}
      classList={{ on: on() }}
      aria-expanded={on()}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        setOpen(on() ? undefined : { id: props.id, el: ref });
      }}
    >
      {props.children ?? <span class="mono">{props.id}</span>}
    </A>
  );
}

// Mounted once in the shell.
export function ClaimPopHost() {
  return (
    <Show when={open()} keyed>
      {(o) => (
        <Popover
          class="claim-card"
          role="dialog"
          aria-label={o.id}
          anchor={o.el}
          onClose={(why) => {
            if (why === "esc") o.el.focus();
            setOpen(undefined);
          }}
        >
          <Show when={findClaim(o.id)} fallback={<p class="muted">{store.index() ? `${o.id} is not in the claims index.` : "Loading claims…"}</p>}>
            {(c) => <ClaimCard c={c()} />}
          </Show>
        </Popover>
      )}
    </Show>
  );
}

function ClaimCard(props: { c: NonNullable<ReturnType<typeof findClaim>> }) {
  const c = () => props.c;
  const ctx = () => store.index()?.contexts.find((x) => x.id === c().context);
  const when = () => (ctx()?.start ? `${ctx()!.start.slice(0, 4)}–${ctx()!.end === "present" ? "now" : ctx()!.end.slice(0, 4)}` : "");
  const facts = () =>
    [
      ["Metric", c().fields.metric],
      ["Basis", c().fields.basis],
      ["Limits", c().fields.limits],
    ].filter(([, v]) => v) as [string, string][];
  return (
    <>
      <div class="ccl-head">
        <span class="mono ccl-id">{c().id}</span>
        <span class="ccl-status">
          <Dot tone={tone(c().status)} /> {c().status || "—"}
        </span>
      </div>
      <div class="ccl-title">{c().title}</div>
      <Show when={ctx()}>
        <div class="muted">{[ctx()!.org, ctx()!.title, when()].filter(Boolean).join(" · ")}</div>
      </Show>
      <Show when={c().text}>
        <p class="ccl-text">{c().text}</p>
      </Show>
      <Show when={facts().length}>
        <dl class="ccl-facts">
          <For each={facts()}>
            {([k, v]) => (
              <>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </>
            )}
          </For>
        </dl>
      </Show>
      <Show when={c().lines.length}>
        <div class="ccl-label">Resume lines</div>
        <ul class="ccl-lines">
          <For each={c().lines.slice(0, 3)}>{(l) => <li>{l}</li>}</For>
        </ul>
      </Show>
      <div class="ccl-foot">
        <span class="muted">{[c().skills.slice(0, 6).join(", "), c().open.length ? `${c().open.length} open question${c().open.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(" · ")}</span>
        <A href={`/claims?focus=${c().id}`} onClick={() => setOpen(undefined)}>
          Open in Claims →
        </A>
      </div>
    </>
  );
}
