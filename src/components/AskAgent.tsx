import { createSignal, Show } from "solid-js";
import { claudeLink, codexLink } from "../lib/codex.ts";
import { copyText, store } from "../lib/client.ts";
import { Popover } from "./Popover.tsx";
import "./ask.css";

// One button that hands a prompt to an agent. It opens the prompt, then Claude Code or Codex in the data
// folder with the prompt filled in (the user presses Enter there), or copies it. The last choice comes first.
// copyOnly is for a prompt that runs somewhere else (the work computer): Copy only, with its own hint.
const KEY = "jh:agent";
type Agent = "claude" | "codex";

export function AskAgent(props: { label: string; text: () => string; class?: string; browserUrl?: string; copyOnly?: boolean; hint?: string }) {
  const [open, setOpen] = createSignal(false);
  const [last, setLast] = createSignal<Agent>((typeof localStorage !== "undefined" && (localStorage.getItem(KEY) as Agent)) || "claude");
  const root = () => store.index()?.root ?? "";
  const pick = (a: Agent) => {
    localStorage.setItem(KEY, a);
    setLast(a);
    setOpen(false);
  };
  const links = () => [
    { id: "claude" as const, name: "Open in Claude Code", href: claudeLink(root(), props.text()), note: "Opens a terminal. Needs Claude Code, started once with `claude` in a terminal." },
    { id: "codex" as const, name: "Open in Codex", href: codexLink(root(), props.text(), props.browserUrl), note: "Opens the Codex app" },
  ].sort((a, b) => +(b.id === last()) - +(a.id === last()));
  return (
    <span class="ask">
      <button type="button" class={props.class ?? "btn btn-sm"} aria-expanded={open()} onClick={() => setOpen(!open())}>
        {props.label}
      </button>
      <Show when={open()}>
        <Popover class="ask-pop" role="dialog" aria-label={`Ask an agent: ${props.label}`} onClose={() => setOpen(false)}>
          <p class="ask-text">{props.text()}</p>
          <div class="ask-acts">
            {(props.copyOnly ? [] : links()).map((l, i) => (
              <a class={`btn btn-sm${i === 0 ? " primary" : ""}`} href={l.href} title={l.note} onClick={() => pick(l.id)}>
                {l.name}
              </a>
            ))}
            <button type="button" class={`btn btn-sm${props.copyOnly ? " primary" : ""}`} onClick={(e) => copyText(props.text(), e.currentTarget)}>
              Copy
            </button>
          </div>
          <p class="ask-hint">{props.hint ?? "The prompt opens filled in. Press Enter there to start."}</p>
        </Popover>
      </Show>
    </span>
  );
}
