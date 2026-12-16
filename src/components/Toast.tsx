import { createEffect, createSignal, For } from "solid-js";
import { raise } from "./Popover.tsx";

// Error toasts: never window.alert. Each one stays 6 seconds, or until its × is clicked.
type Toast = { id: number; text: string };
const [toasts, setToasts] = createSignal<Toast[]>([]);
let n = 0;

export function showError(text: string) {
  const id = ++n;
  setToasts((t) => [...t, { id, text }]);
  setTimeout(() => close(id), 6000);
}
const close = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));

export function ToastHost() {
  let host!: HTMLDivElement;
  createEffect(() => raise(host, toasts().length > 0));
  return (
    <div class="toasts" ref={host} role="status" aria-live="polite">
      <For each={toasts()}>
        {(t) => (
          <div class="toast">
            <span>{t.text}</span>
            <button type="button" class="toast-x" aria-label="Dismiss" onClick={() => close(t.id)}>
              ×
            </button>
          </div>
        )}
      </For>
    </div>
  );
}
