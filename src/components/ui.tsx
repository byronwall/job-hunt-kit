import { A } from "@solidjs/router";
import { createSignal, For, Show, type JSX } from "solid-js";
import { copyText, store } from "../lib/client.ts";
import { ClaimRef } from "./ClaimPop.tsx";
import { showError } from "./Toast.tsx";

export function Dot(props: { tone?: string; title?: string }) {
  return <span class={`dot dot-${props.tone || "none"}`} title={props.title} />;
}

// Map fit, status, and requirement values to a dot tone.
export const tone = (v?: string) =>
  ({
    strong: "good",
    meets: "good",
    confirmed: "good",
    yes: "good",
    maybe: "warn",
    partial: "warn",
    draft: "warn",
    "needs-detail": "warn",
    "needs-evidence": "warn",
    unknown: "warn",
    poor: "bad",
    gap: "bad",
    no: "bad",
    open: "bad",
    unchecked: "none",
  })[v ?? ""] ?? "none";

export function CopyButton(props: { text: () => string; label?: string; class?: string }) {
  return (
    <button
      type="button"
      class={props.class ?? "icon-btn"}
      title={props.label ?? "Copy"}
      onClick={(e) => copyText(props.text(), e.currentTarget).catch((err) => showError(`Copy failed: ${(err as Error).message}`))}
    >
      <Show when={props.label && props.class} fallback={<CopyIcon />}>
        {props.label}
      </Show>
    </button>
  );
}

export function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
      <rect x="5" y="5" width="8.5" height="8.5" rx="1.5" />
      <path d="M10.5 5V3.5A1.5 1.5 0 0 0 9 2H3.5A1.5 1.5 0 0 0 2 3.5V9a1.5 1.5 0 0 0 1.5 1.5H5" />
    </svg>
  );
}

// Claim IDs as links that open the claim popover. With `titles`, each shows its claim title too.
export function ClaimLinks(props: { ids: string[]; titles?: boolean }) {
  const title = (id: string) => store.index()?.claims.find((c) => c.id === id)?.title ?? "";
  return (
    <Show when={props.ids.length} fallback={<span class="muted">none</span>}>
      <span class="id-list" classList={{ titled: props.titles }}>
        <For each={props.ids}>
          {(id) => (
            <ClaimRef id={id}>
              <span class="mono">{id}</span>
              <Show when={props.titles && title(id)}>
                <span class="claim-title">{title(id)}</span>
              </Show>
            </ClaimRef>
          )}
        </For>
      </span>
    </Show>
  );
}

// Text with each case-insensitive match of `q` wrapped in <mark>, so an active filter is plain to see.
export function Hit(props: { text: string; q: string }) {
  const parts = () => {
    const q = props.q.trim().toLowerCase();
    if (!q) return [props.text];
    const out: string[] = [];
    const low = props.text.toLowerCase();
    let at = 0;
    for (let i = low.indexOf(q); i >= 0; i = low.indexOf(q, at)) {
      out.push(props.text.slice(at, i), props.text.slice(i, i + q.length));
      at = i + q.length;
    }
    out.push(props.text.slice(at));
    return out;
  };
  return <For each={parts()}>{(t, i) => (i() % 2 ? <mark class="hit">{t}</mark> : t)}</For>;
}

export function Empty(props: { children: JSX.Element }) {
  return <div class="empty">{props.children}</div>;
}

export function Toggle(props: { on: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <label class="toggle">
      <span>{props.label}</span>
      <input type="checkbox" checked={props.on} onChange={(e) => props.onChange(e.currentTarget.checked)} />
      <span class="track" />
    </label>
  );
}

// Soft, low-chroma monogram tints (hue from the name) for companies with no icon.
const hueOf = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

// Company logo from /api/logo; falls back to a monogram when there is no favicon.
export function Logo(props: { slug?: string; name?: string; size?: number; fit?: string }) {
  const [failed, setFailed] = createSignal(false);
  const size = () => props.size ?? 20;
  const name = () => props.name || props.slug || "?";
  return (
    <span class="logo" style={{ width: `${size()}px`, height: `${size()}px`, "border-radius": `${Math.round(size() / 4.5)}px` }} aria-hidden="true">
      <Show
        when={props.slug && !failed()}
        fallback={
          <span class="monogram" style={{ background: `hsl(${hueOf(name())} 45% 93%)`, color: `hsl(${hueOf(name())} 35% 38%)`, "font-size": `${Math.round(size() * 0.5)}px` }}>
            {name().replace(/^the\s+/i, "")[0]?.toUpperCase()}
          </span>
        }
      >
        <img src={`/api/logo?slug=${props.slug}`} alt="" loading="lazy" onError={() => setFailed(true)} />
      </Show>
      <Show when={props.fit}>
        <span class={`logo-fit dot-${tone(props.fit)}`} title={`${props.fit} fit`} />
      </Show>
    </span>
  );
}

const PLACE_ICON: Record<string, { d: string; label: string }> = {
  remote: { d: "M2.5 7.5 8 3l5.5 4.5M4 6.5V13h8V6.5M6.5 13V9.5h3V13", label: "Remote" },
  hybrid: { d: "M1.5 8 5 5l3.5 3M2.5 7.5V13h5M10 13V4h4.5v9M11.8 6.5h1M11.8 9h1M8.5 13h6", label: "Hybrid" },
  onsite: { d: "M3.5 14V2.5h6V14M9.5 6h3.5v8M5.5 5h2M5.5 7.5h2M5.5 10h2M2 14h12.5", label: "On site" },
};

// Work location as a small icon; the label is for screen readers and hover.
export function PlaceIcon(props: { place?: string; where?: string }) {
  const icon = () => PLACE_ICON[props.place ?? ""];
  return (
    <Show when={icon()} fallback={<span class="tone-none" aria-label="Location not stated">—</span>}>
      <span class={`place place-${props.place}`} title={props.where ? `${icon()!.label}: ${props.where}` : icon()!.label} aria-label={icon()!.label}>
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
          <path d={icon()!.d} />
        </svg>
      </span>
    </Show>
  );
}
