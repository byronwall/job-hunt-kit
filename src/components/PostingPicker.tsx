import { createMemo, createSignal, For, Show } from "solid-js";
import { statusOf, store } from "../lib/client.ts";
import { byFit } from "../lib/rank.ts";
import type { Item } from "../lib/types.ts";
import { ReqBar } from "./FitBreakdown.tsx";
import { Popover } from "./Popover.tsx";
import { Marked } from "./SearchBox.tsx";
import { Logo } from "./ui.tsx";

const ACTIVE = ["shortlist", "applied", "talking", "interviewing", "offer"];

// Searchable posting picker. Postings in play come first, then fit-checked ones, then the rest.
export function PostingPicker(props: { value: string; onPick: (path: string | undefined) => void }) {
  const [open, setOpen] = createSignal(false);
  const [q, setQ] = createSignal("");
  const [at, setAt] = createSignal(0);
  let input!: HTMLInputElement;

  const all = createMemo(() => (store.index()?.items ?? []).filter((i) => i.kind === "posting" && i.fit !== "poor" && statusOf(i) !== "dropped"));
  const groups = createMemo(() => {
    const words = q().toLowerCase().split(/\s+/).filter(Boolean);
    const hit = (i: Item) => words.every((w) => `${i.companyName} ${i.title}`.toLowerCase().includes(w));
    const list = all().filter(hit).sort(byFit);
    const active = list.filter((i) => ACTIVE.includes(statusOf(i)));
    const checked = list.filter((i) => !ACTIVE.includes(statusOf(i)) && i.measures?.reqs.total);
    const rest = list.filter((i) => !ACTIVE.includes(statusOf(i)) && !i.measures?.reqs.total).slice(0, 40);
    return [
      ["In play", active],
      ["Fit-checked", checked],
      ["No fit check yet", rest],
    ].filter(([, l]) => (l as Item[]).length) as [string, Item[]][];
  });
  const flat = () => groups().flatMap(([, l]) => l);
  const picked = () => all().find((i) => i.path === props.value) ?? store.index()?.items.find((i) => i.path === props.value);

  const pick = (i: Item) => {
    props.onPick(i.path);
    setOpen(false);
    setQ("");
  };
  const show = () => {
    setOpen(true);
    setAt(0);
    queueMicrotask(() => input?.focus());
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") setAt((i) => Math.min(i + 1, flat().length - 1));
    else if (e.key === "ArrowUp") setAt((i) => Math.max(i - 1, 0));
    else if (e.key === "Enter" && flat()[at()]) pick(flat()[at()]);
    else if (e.key === "Escape") setOpen(false);
    else return;
    e.preventDefault();
  };

  return (
    <div class="picker" onFocusOut={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}>
      <Show
        when={picked()}
        fallback={
          <button class="picker-trigger" onClick={show}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
              <path d="M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.6 10.6 14 14" />
            </svg>
            Choose a posting
          </button>
        }
      >
        {(i) => (
          <div class="target-card">
            <Logo slug={i().company} name={i().companyName} size={32} fit={i().fit} />
            <div class="target-text">
              <a href={`/postings?status=all&fit=all&sel=${encodeURIComponent(i().path)}`} class="wrap-link r-title">
                {i().title}
              </a>
              <span class="muted small">{i().companyName}</span>
            </div>
            <span class="target-actions">
              <button class="text-btn" onClick={show}>
                Change
              </button>
              <button class="icon-btn" aria-label="Clear posting" onClick={() => props.onPick(undefined)}>
                ×
              </button>
            </span>
          </div>
        )}
      </Show>
      <Show when={open()}>
        <Popover class="picker-pop" onClose={() => setOpen(false)}>
          <input ref={input} class="filter-input" placeholder="Filter by company or title" value={q()} onInput={(e) => (setQ(e.currentTarget.value), setAt(0))} onKeyDown={onKey} />
          <div class="picker-list">
            <Show when={flat().length} fallback={<div class="muted pad">No postings match.</div>}>
              <For each={groups()}>
                {([label, list]) => (
                  <>
                    <div class="picker-group">{label}</div>
                    <For each={list}>
                      {(i) => (
                        <button class="picker-opt" classList={{ on: flat()[at()] === i }} onMouseEnter={() => setAt(flat().indexOf(i))} onClick={() => pick(i)}>
                          <Logo slug={i.company} name={i.companyName} size={22} fit={i.fit} />
                          <span class="picker-text">
                            <span>
                              <Marked text={i.title} q={q()} />
                            </span>
                            <span class="muted small">
                              <Marked text={i.companyName ?? ""} q={q()} />
                            </span>
                          </span>
                          <ReqBar m={i.measures} width={40} />
                        </button>
                      )}
                    </For>
                  </>
                )}
              </For>
            </Show>
          </div>
        </Popover>
      </Show>
    </div>
  );
}
