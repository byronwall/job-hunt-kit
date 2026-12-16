import { A, useSearchParams } from "@solidjs/router";
import { createResource, For, Show } from "solid-js";
import { hitHref, logoSlug, Marked } from "../components/SearchBox.tsx";
import { Dot, Empty, Logo, tone } from "../components/ui.tsx";
import { getSearch } from "../lib/client.ts";

export default function Search() {
  const [params] = useSearchParams();
  const [hits] = createResource(() => (params.q as string) || false, (q) => getSearch(q));
  return (
    <div class="page">
      <h1>Search: {params.q}</h1>
      <Show when={hits()} fallback={<p class="muted">Searching…</p>}>
        <Show when={hits()!.length} fallback={<Empty>No results.</Empty>}>
          <p class="muted">{hits()!.length} results</p>
          <ul class="hits">
            <For each={hits()}>
              {(h) => (
                <li>
                  <div class="hit-head">
                    <Show when={logoSlug(h)} fallback={<Dot tone={tone(h.fit)} />}>
                      <Logo slug={logoSlug(h)} size={20} fit={h.fit} />
                    </Show>
                    <span class="muted small type">{h.type}</span>
                    <A href={hitHref(h)}>
                      <Marked text={h.title} q={String(params.q ?? "")} />
                    </A>
                  </div>
                  <p class="muted small">
                    <Marked text={h.snippet} q={String(params.q ?? "")} />
                  </p>
                </li>
              )}
            </For>
          </ul>
        </Show>
      </Show>
    </div>
  );
}
