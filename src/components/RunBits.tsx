import { For, Show } from "solid-js";
import type { Item } from "../lib/types.ts";
import { Logo } from "./ui.tsx";

const MIX = [
  ["strong", "good"],
  ["maybe", "warn"],
  ["poor", "bad"],
] as const;

// How a run's postings split by fit: a stacked bar plus the counts that are not zero.
export function FitMix(props: { items: Item[] }) {
  const n = (f: string) => props.items.filter((i) => i.fit === f).length;
  const total = () => props.items.length || 1;
  return (
    <span class="fitmix">
      <span class="fitmix-bar">
        <For each={MIX}>{([f, t]) => <span class={`seg-${t}`} style={{ width: `${(n(f) / total()) * 100}%` }} />}</For>
      </span>
      <span class="fitmix-legend">
        <For each={MIX}>
          {([f, t]) => (
            <Show when={n(f)}>
              <span>
                <span class={`dot dot-${t}`} /> {n(f)} {f}
              </span>
            </Show>
          )}
        </For>
      </span>
    </span>
  );
}

// Overlapping logos for a few companies.
export function LogoStack(props: { items: Item[]; size?: number }) {
  return (
    <Show when={props.items.length}>
      <span class="logo-stack">
        <For each={props.items}>{(c) => <Logo slug={c.slug} name={c.title} size={props.size ?? 24} />}</For>
      </span>
    </Show>
  );
}
