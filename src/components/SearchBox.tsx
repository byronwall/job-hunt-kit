import { useLocation, useNavigate, useSearchParams } from "@solidjs/router";
import { createResource, createSignal, For, onCleanup, onMount, Show } from "solid-js";
import { getSearch } from "../lib/client.ts";
import type { Hit } from "../lib/types.ts";
import { Popover } from "./Popover.tsx";
import { Dot, Logo, tone } from "./ui.tsx";

export const hitHref = (h: Hit) => {
  const sel = `sel=${encodeURIComponent(h.path)}`;
  if (h.type === "claim") return `/claims?focus=${h.id}`;
  if (h.type === "posting") return `/postings?status=all&fit=all&${sel}`;
  if (h.type === "company") return `/companies?poor=1&${sel}`;
  if (h.type === "resume") return `/resumes?${sel}`;
  if (h.type === "research") return `/research/${h.path.split("/")[1]}`;
  if (h.type === "source") return `/research/${h.path.split("/")[1]}?${sel}`;
  if (h.type === "profile") return `/claims?ctx=${h.path.includes("gaps") ? "gaps" : "answers"}&focus=${h.id}`;
  return "/";
};

// Wrap each query term in <mark>. Returns safe nodes, not HTML.
export function Marked(props: { text: string; q: string }) {
  const parts = () => {
    const terms = props.q.toLowerCase().split(/\s+/).filter(Boolean).map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    if (!terms.length) return [props.text];
    return props.text.split(new RegExp(`(${terms.join("|")})`, "gi"));
  };
  return <For each={parts()}>{(s, i) => (i() % 2 ? <mark>{s}</mark> : s)}</For>;
}

export const logoSlug = (h: Hit) => (h.type === "company" ? h.path.replace(/^companies\/|\.md$/g, "") : h.type === "posting" ? h.path.split("/")[1] : "");

const TYPE: Record<string, string> = { claim: "Claim", profile: "Profile", posting: "Posting", company: "Company", research: "Research", source: "Source", resume: "Resume", experience: "Role", today: "Brief" };

// Topbar search: live results as you type. "/" or ⌘K focuses it.
export function SearchBox() {
  const nav = useNavigate();
  const loc = useLocation();
  const [params] = useSearchParams();
  const [q, setQ] = createSignal(loc.pathname === "/search" ? ((params.q as string) ?? "") : "");
  const [debounced, setDebounced] = createSignal("");
  const [open, setOpen] = createSignal(false);
  const [at, setAt] = createSignal(0);
  let input!: HTMLInputElement;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const [hits] = createResource(() => (debounced().trim().length > 1 ? debounced() : false), (s) => getSearch(s));
  const shown = () => (hits() ?? []).slice(0, 10);

  const type = (v: string) => {
    setQ(v);
    setAt(0);
    setOpen(true);
    clearTimeout(timer);
    timer = setTimeout(() => setDebounced(v), 120);
  };
  const go = (href: string) => {
    setOpen(false);
    input.blur();
    nav(href);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") setAt((i) => Math.min(i + 1, shown().length));
    else if (e.key === "ArrowUp") setAt((i) => Math.max(i - 1, 0));
    else if (e.key === "Escape") {
      setOpen(false);
      input.blur();
    } else if (e.key === "Enter") {
      const h = shown()[at()];
      go(h && at() < shown().length ? hitHref(h) : `/search?q=${encodeURIComponent(q().trim())}`);
    } else return;
    e.preventDefault();
  };
  const focusKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !t.closest("input, select, textarea"))) {
      e.preventDefault();
      input.focus();
      input.select();
    }
  };
  onMount(() => window.addEventListener("keydown", focusKey));
  onCleanup(() => typeof window !== "undefined" && window.removeEventListener("keydown", focusKey));

  return (
    <div
      class="searchbox"
      onFocusOut={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}
      onMouseDown={(e) => {
        // The icon and padding are part of the field: focus the input instead of blurring it.
        const t = e.target as Element;
        if (t !== input && !t.closest(".search-pop")) (e.preventDefault(), input.focus());
      }}
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
        <path d="M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.6 10.6 14 14" />
      </svg>
      <input ref={input} value={q()} placeholder="Search" onInput={(e) => type(e.currentTarget.value)} onFocus={() => q() && setOpen(true)} onKeyDown={onKey} />
      <kbd>/</kbd>
      <Show when={open() && debounced().trim().length > 1}>
        <Popover
          class="search-pop"
          onClose={(why) => {
            setOpen(false);
            if (why === "esc") input.blur();
          }}
        >
          <Show when={shown().length} fallback={<div class="muted pad">{hits.loading ? "Searching…" : "No matches."}</div>}>
            <For each={shown()}>
              {(h, i) => (
                <a href={hitHref(h)} class="search-hit" classList={{ on: at() === i() }} onMouseEnter={() => setAt(i())} onClick={(e) => (e.preventDefault(), go(hitHref(h)))}>
                  <Show when={logoSlug(h)} fallback={<Dot tone={tone(h.fit)} />}>
                    <Logo slug={logoSlug(h)} size={18} />
                  </Show>
                  <span class="muted small hit-type">{TYPE[h.type] ?? h.type}</span>
                  <span class="hit-text">
                    <span>
                      <Marked text={h.title} q={debounced()} />
                    </span>
                    <span class="muted small">
                      <Marked text={h.snippet} q={debounced()} />
                    </span>
                  </span>
                </a>
              )}
            </For>
            <a href="#" class="search-hit all" classList={{ on: at() === shown().length }} onClick={(e) => (e.preventDefault(), go(`/search?q=${encodeURIComponent(q().trim())}`))}>
              See all {hits()?.length ?? 0} results →
            </a>
          </Show>
        </Popover>
      </Show>
    </div>
  );
}
