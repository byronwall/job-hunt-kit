import { A, useLocation, useNavigate } from "@solidjs/router";
import { createEffect, ErrorBoundary, For, on, onCleanup, onMount, Show, type JSX } from "solid-js";
import { statusOf, store } from "../lib/client.ts";
import { upcomingOf } from "./Interviews.tsx";
import { ClaimPopHost } from "./ClaimPop.tsx";
import { SearchBox } from "./SearchBox.tsx";
import { ToastHost } from "./Toast.tsx";

const NAV = [
  ["/", "Pipeline", "M2.5 7.5 8 3l5.5 4.5M4 6.5V13h8V6.5M6.5 13V9.5h3V13"],
  ["/postings", "Postings", "M2.5 5h11v8h-11zM6 5V3.5h4V5M2.5 8.5h11"],
  ["/companies", "Companies", "M3 14V3h6v11M9 6h4v8M5 5.5h2M5 8h2M5 10.5h2M3 14h11"],
  ["/claims", "Claims", "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM5.5 8l1.8 1.8L10.8 6.3"],
  ["/resumes", "Resumes", "M4 2h5.5L12 4.5V14H4zM9 2v3h3M6 8h4M6 10.5h4"],
  ["/research", "Research", "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.6 10.6 14 14"],
  ["/writing", "Writing", "M3 13.5h10M4 11l6.5-6.5 2 2L6 13H4zM9.5 5.5l2 2"],
  ["/stats", "Stats", "M2.5 13.5h11M4.5 11V7.5M8 11V3.5M11.5 11V9"],
  ["/audits", "Audits", "M3 3.5h10M3 8h10M3 12.5h6M11 11.5l1.3 1.3 2.2-2.6"],
] as const;

// Back and Forward: the URL has already changed when popstate fires. This listener is added when
// the module loads, before the router adds its own, so it runs first: the shell can hold the event
// and hand the router a copy inside a view transition.
let onPop: ((e: PopStateEvent) => void) | undefined;
if (typeof window !== "undefined") window.addEventListener("popstate", (e) => onPop?.(e));

export function Shell(props: { children?: JSX.Element }) {
  const loc = useLocation();
  const active = (href: string) => (href === "/" ? loc.pathname === "/" : loc.pathname.startsWith(href));
  // Counts that need the user: upcoming interviews, open audit items, untriaged postings.
  const badge = (href: string) => {
    const ix = store.index();
    if (!ix) return 0;
    if (href === "/") return upcomingOf(ix.items.filter((i) => i.kind === "posting" && i.interviews)).length;
    if (href === "/audits") return ix.items.filter((i) => i.kind === "audit" && i.status !== "done").reduce((n, i) => n + (i.todo?.open ?? 0), 0);
    if (href === "/postings") return ix.items.filter((i) => i.kind === "posting" && i.fit !== "poor" && statusOf(i) === "new").length;
    return 0;
  };
  // Any link to another site opens in a new tab, whatever rendered it.
  const external = (e: MouseEvent) => {
    const a = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
    if (a && /^https?:/.test(a.href) && new URL(a.href).origin !== location.origin) {
      a.target = "_blank";
      a.rel = "noreferrer";
    }
  };
  // Page changes (links, Back, Forward) run inside a view transition, so panes that change size
  // between pages grow or shrink into place instead of jumping. Only a change of path counts; a
  // new ?sel does not.
  const navigate = useNavigate();
  let settle: (() => void) | undefined;
  // The effect runs once the new page is in the DOM. Not requestAnimationFrame: the browser
  // holds frames until the update callback ends, so a frame callback would wait for the timeout.
  createEffect(on(() => loc.pathname, () => settle?.(), { defer: true }));
  const smooth = () => !!document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Run `go` inside a view transition; the transition ends once the new path renders, or after 800ms.
  const animate = (go: () => void) =>
    document.startViewTransition(
      () =>
        new Promise<void>((done) => {
          const t = setTimeout(done, 800); // a slow page must not hold the old screen
          settle = () => {
            clearTimeout(t);
            settle = undefined;
            done();
          };
          go();
        }),
    );
  const bare = (p: string) => p.replace(/\/$/, "") || "/";
  const base = bare(import.meta.env.SERVER_BASE_URL || "/").replace(/^\/$/, "");
  onMount(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
      // A link with aria-expanded opens something in place (a claim link), so it is not a page change.
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.hasAttribute("aria-expanded")) return;
      const url = new URL(a.href);
      if (url.origin !== location.origin || bare(url.pathname) === bare(location.pathname) || !smooth()) return;
      e.preventDefault();
      // The router adds its base (the demo site's /job-hunt-kit/demo) itself, so pass the path without it.
      const path = base && url.pathname.startsWith(base) ? url.pathname.slice(base.length) || "/" : url.pathname;
      animate(() => navigate(path + url.search + url.hash));
    };
    // `shown` is the path on screen, since location already holds the new one.
    let shown = bare(location.pathname);
    let replay = false;
    onPop = (e: PopStateEvent) => {
      if (replay || bare(location.pathname) === shown || !smooth()) return;
      e.stopImmediatePropagation();
      animate(() => {
        replay = true;
        window.dispatchEvent(new PopStateEvent("popstate", { state: e.state }));
        replay = false;
      });
    };
    createEffect(on(() => loc.pathname, (p) => (shown = bare(p))));
    document.addEventListener("click", onClick, true);
    onCleanup(() => {
      document.removeEventListener("click", onClick, true);
      onPop = undefined;
    });
  });
  return (
    <div class="shell" onClick={external} onAuxClick={external}>
      <aside class="rail">
        <A href="/" class="brand">
          <span class="brand-mark" aria-hidden="true">
            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">
              <path d="M2.5 5.5h11v8h-11zM6 5.5V3.5h4v2" />
            </svg>
          </span>
          Job Hunt
        </A>
        <SearchBox />
        <nav>
          <For each={NAV}>
            {([href, label, d]) => (
              <A href={href} class="nav-item" classList={{ active: active(href) }} aria-label={badge(href) ? `${label}, ${badge(href)} ${href === "/postings" ? "untriaged postings" : href === "/" ? "upcoming interviews" : "open items"}` : label}>
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">
                  <path d={d} />
                </svg>
                {label}
                <Show when={badge(href)}>
                  <span class="nav-count">{badge(href)}</span>
                </Show>
              </A>
            )}
          </For>
        </nav>
      </aside>
      <div class="main">
        <Show when={!store.index.error} fallback={<div class="empty">Could not load the store: {String(store.index.error)}</div>}>
          <ErrorBoundary
            fallback={(e, reset) => (
              <div class="pad error-state">
                <strong>This page hit an error</strong>
                <span class="muted">{String(e?.message ?? e)}</span>
                <button class="btn" onClick={reset}>
                  Try again
                </button>
              </div>
            )}
          >
            {props.children}
          </ErrorBoundary>
        </Show>
      </div>
      <ClaimPopHost />
      <ToastHost />
    </div>
  );
}
