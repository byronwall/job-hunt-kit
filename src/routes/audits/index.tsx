import { StartHere } from "../../components/StartHere.tsx";
import { useSearchParams } from "@solidjs/router";
import { createMemo, For, Show } from "solid-js";
import { DocPane } from "../../components/DocPane.tsx";
import { CopyButton, Empty } from "../../components/ui.tsx";
import { fmtDate, store } from "../../lib/client.ts";

// Audits of the user's public presence (LinkedIn, X, a personal site, ...): open ones first, newest first.
export default function Audits() {
  const [params, setParams] = useSearchParams();
  const list = createMemo(() =>
    (store.index()?.items ?? [])
      .filter((i) => i.kind === "audit")
      .sort((a, b) => Number(a.status === "done") - Number(b.status === "done") || b.date.localeCompare(a.date) || a.title.localeCompare(b.title)),
  );
  const sel = () => (params.sel as string) || list()[0]?.path || "";
  return (
    <div class="split">
      <section class="list-pane">
        <div class="list-head">
          <h2>Audits</h2>
        </div>
        <Show when={list().length} fallback={<StartHere page="audits" />}>
          <ul class="rows">
            <For each={list()}>
              {(i) => (
                <li>
                  <button class="row-btn" classList={{ selected: sel() === i.path, dim: i.status === "done" }} onClick={() => setParams({ sel: i.path })}>
                    <span class="row-main">
                      <span>{i.title}</span>
                      <span class="muted small">
                        {[i.todo?.total ? `${i.todo.open} of ${i.todo.total} open` : "", fmtDate(i.date)].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </section>
      <section class="detail-pane">
        <Show when={sel()}>
          {(_p) => <DocPane path={sel()} actions={(m) => <CopyButton class="btn" label="Copy follow-up prompt" text={() => `Read ${sel()}. Fold my checked items and notes back in, then work the next open item${m.url ? ` for ${m.url}` : ""}: `} />} />}
        </Show>
      </section>
    </div>
  );
}
