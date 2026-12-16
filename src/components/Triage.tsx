import { createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { postStatus } from "../lib/client.ts";
import { Popover } from "./Popover.tsx";
import { showError } from "./Toast.tsx";
import "./triage.css";

export const STAGES = ["new", "shortlist", "applied", "talking", "interviewing", "offer", "rejected", "ghosted", "dropped", "closed"];
export const COMPANY_STAGES = ["watch", "pursue", "dropped"];

const label = (s: string) => s[0].toUpperCase() + s.slice(1);

// Stage control for one posting or company. Writes the `status:` line in its file.
export function StageSelect(props: { path: string; status: string; stages?: string[] }) {
  return (
    <select class="select stage-select" value={props.status} onChange={(e) => postStatus(props.path, e.currentTarget.value).catch((err) => showError(err.message))}>
      <For each={props.stages ?? STAGES}>{(s) => <option value={s}>{label(s)}</option>}</For>
    </select>
  );
}

// One open reason popover at a time. `from` is the TriageButtons instance that opened it, or "keys"
// for the S and X shortcuts, which show it under the buttons that have `keys` set.
type Ask = { path: string; status: string; from: string; done: (r: { why?: string } | null) => void };
const [ask, setAsk] = createSignal<Ask | null>(null);

// Ask the user for an optional one-line reason on Shortlist and Drop. Resolves { why } to go ahead
// (Enter with no text moves without a reason), or null when he cancels.
export function askWhy(path: string, status: string, from = "keys"): Promise<{ why?: string } | null> {
  if (status !== "shortlist" && status !== "dropped") return Promise.resolve({});
  ask()?.done(null);
  return new Promise((done) => setAsk({ path, status, from, done: (r) => (setAsk(null), done(r)) }));
}

function WhyPop(props: { a: Ask }) {
  const [text, setText] = createSignal("");
  let root!: HTMLDivElement;
  let box!: HTMLTextAreaElement;
  const drop = () => props.a.status === "dropped";
  const save = () => props.a.done({ why: text().replace(/\s+/g, " ").trim() || undefined });
  const fit = () => {
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight}px`;
  };
  // An outside click closes it only while it is empty. With typed text, the click does nothing
  // (it never reaches the page) and focus returns to the field: Cancel or Esc closes it.
  const away = (e: Event) => {
    if (root.contains(e.target as Node)) return;
    if (!text().trim()) return e.type === "pointerdown" && props.a.done(null);
    e.preventDefault();
    e.stopPropagation();
    box.focus();
  };
  onMount(() => {
    queueMicrotask(() => (box.focus(), fit())); // the popover shows after this mount runs
    for (const t of ["pointerdown", "mousedown", "click"]) document.addEventListener(t, away, true);
  });
  onCleanup(() => {
    for (const t of ["pointerdown", "mousedown", "click"]) document.removeEventListener(t, away, true);
    if (ask() === props.a) props.a.done(null); // unmounted some other way: treat as cancel
  });
  return (
    <Popover class={drop() ? "why-pop drop" : "why-pop"} ref={(el) => (root = el)} role="dialog" aria-label={drop() ? "Why drop it?" : "Why shortlist it?"}>
      <label class="why-label" for="why-text">
        {drop() ? "Why drop it?" : "Why shortlist it?"} <span class="muted">Optional</span>
      </label>
      <textarea
        id="why-text"
        ref={box}
        class="input why-text"
        rows={1}
        placeholder={drop() ? "Onsite only, pay under the floor…" : "Strong data-viz match, warm route…"}
        value={text()}
        onInput={(e) => {
          setText(e.currentTarget.value);
          fit();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            save();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            props.a.done(null);
          }
        }}
      />
      <div class="why-foot">
        <span class="faint small">
          <kbd>Enter</kbd> {drop() ? "drop" : "shortlist"} · <kbd>Esc</kbd> cancel
        </span>
        <span class="why-btns">
          <button type="button" class="btn btn-sm" onClick={() => props.a.done(null)}>
            Cancel
          </button>
          <button type="button" class="btn btn-sm" classList={{ primary: !drop(), "danger-solid": drop() }} onClick={save}>
            {drop() ? "Drop" : "Shortlist"}
          </button>
        </span>
      </div>
    </Popover>
  );
}

let seq = 0;

// Shortlist and Drop: the two triage moves. Each toggles back to "new".
// Stages after the user applies. Triage no longer applies to them, so the buttons give way to the stage.
export const APPLIED_STAGES = ["applied", "talking", "interviewing", "offer", "rejected", "ghosted"];

export function TriageButtons(props: { path: string; status: string; keys?: boolean; small?: boolean; onDone?: (status: string) => void }) {
  const id = `t${++seq}`;
  const set = async (s: string) => {
    const next = props.status === s ? "new" : s;
    const r = await askWhy(props.path, next, id);
    if (!r) return;
    props.onDone?.(next);
    postStatus(props.path, next, r.why).catch((err) => showError(err.message));
  };
  const mine = () => {
    const a = ask();
    return a && a.path === props.path && (a.from === id || (a.from === "keys" && props.keys)) ? a : null;
  };
  return (
    <Show when={!APPLIED_STAGES.includes(props.status)} fallback={<span class={`stage-tag st-${props.status}`}>{props.status}</span>}>
    <span class="triage" classList={{ sm: props.small }}>
      <button class="btn" classList={{ on: props.status === "shortlist" }} aria-expanded={mine()?.status === "shortlist"} onClick={() => set("shortlist")}>
        {props.status === "shortlist" ? "Shortlisted" : "Shortlist"}
        {props.keys ? <kbd>S</kbd> : null}
      </button>
      <button class="btn danger" classList={{ on: props.status === "dropped" }} aria-expanded={mine()?.status === "dropped"} onClick={() => set("dropped")}>
        {props.status === "dropped" ? "Dropped" : "Drop"}
        {props.keys ? <kbd>X</kbd> : null}
      </button>
      <Show when={mine()} keyed>
        {(a) => <WhyPop a={a} />}
      </Show>
    </span>
    </Show>
  );
}
