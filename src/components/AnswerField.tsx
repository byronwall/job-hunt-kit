import { createSignal, For, type JSX } from "solid-js";
import { ClaimRef } from "./ClaimPop.tsx";

// Question text with claim and gap IDs (ACME-01, GAP-05) turned into links to the claim.
export function RefText(props: { text: string }) {
  const parts = () => props.text.split(/\b([A-Z]{2,}-\d+)\b/);
  return <For each={parts()}>{(s, i) => (i() % 2 ? <ClaimRef id={s}>{s}</ClaimRef> : s)}</For>;
}

// A question with an answer box that grows with its text. Saves on blur or ⌘/Ctrl+Enter.
export function QuestionAnswer(props: { question: JSX.Element; answer: string; onSave: (text: string) => Promise<unknown>; placeholder?: string }) {
  const [state, setState] = createSignal<"" | "saving" | "saved" | "error">("");
  const [err, setErr] = createSignal("");
  const save = async (el: HTMLTextAreaElement) => {
    const text = el.value.trim();
    if (text === props.answer.trim()) return;
    setState("saving");
    setErr("");
    try {
      await props.onSave(text);
      setState("saved");
      setTimeout(() => setState((s) => (s === "saved" ? "" : s)), 1600);
    } catch (e) {
      setState("error");
      setErr((e as Error).message);
    }
  };
  const fit = (el: HTMLTextAreaElement) => {
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  };
  return (
    <li class="oq" classList={{ answered: !!props.answer }}>
      <span class="oq-q">
        <span class="oq-mark" aria-hidden="true">
          {props.answer ? "✓" : "?"}
        </span>
        <span>{props.question}</span>
      </span>
      <textarea
        rows="1"
        placeholder={props.placeholder ?? "Your answer. Saved when you leave the box."}
        value={props.answer}
        ref={(el) => queueMicrotask(() => fit(el))}
        onInput={(e) => fit(e.currentTarget)}
        onBlur={(e) => save(e.currentTarget)}
        onKeyDown={(e) => (e.metaKey || e.ctrlKey) && e.key === "Enter" && e.currentTarget.blur()}
      />
      <span class="oq-state" classList={{ show: !!state(), error: state() === "error" }}>
        {state() === "saving" ? "Saving…" : state() === "saved" ? "Saved" : state() === "error" ? err() : ""}
      </span>
    </li>
  );
}
