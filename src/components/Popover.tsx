import { type JSX, onCleanup, onMount, Show, splitProps } from "solid-js";
import { Portal } from "solid-js/web";
import "./popover.css";

// The one popover primitive. It draws in the browser's top layer (the HTML Popover API), so no
// `overflow`, `z-index`, or stacking context can hide it. It sits under its anchor, flips above when
// there is more room there, shifts to stay inside the window, and follows scroll and resize.
//
// Mount it only while it is open. It stays where you write it in the DOM, so `contains()`, focus,
// and CSS descendant selectors work as usual. It is shown on mount, so focus or measure its content
// one microtask later (`queueMicrotask`), not straight away. Each popover's class sets its look and these:
//   --pop-gap    space between anchor and popover (default 4px)
//   --pop-x      sideways nudge (default 0px)
//   --pop-align  start | end | inside-end (end only when the popover is no wider than the anchor)
//   --pop-max    the tallest it may be; the room in the window caps it too
//   --anchor-w   set here: the anchor's width, for popovers that match it

export type CloseReason = "esc" | "outside" | "gone";
type Props = Omit<JSX.HTMLAttributes<HTMLDivElement>, "onClose" | "ref"> & {
  // Called on Esc, a press outside, and when the anchor scrolls out of view. Omit to handle those yourself.
  onClose?: (why: CloseReason) => void;
  anchor?: Element; // what it sits under; default: the parent element
  trigger?: Element; // presses here are not "outside"; default: the anchor
  portal?: boolean; // draw at <body>, so it takes no text styles from where it is written
  ref?: (el: HTMLDivElement) => void;
};

type Open = { el: HTMLElement; trigger: Element; close?: (why: CloseReason) => void };
const stack: Open[] = []; // open popovers, oldest first; a later one draws above

if (typeof document !== "undefined") {
  // A press closes every popover it is outside of. A popover opened later counts as inside.
  document.addEventListener(
    "pointerdown",
    (e) => {
      const t = e.target as Node;
      const outside = stack.filter((o, i) => !o.trigger.contains(t) && !stack.slice(i).some((up) => up.el.contains(t)));
      for (const o of outside.reverse()) o.close?.("outside");
    },
    true,
  );
  // Esc closes the newest one only, and nothing behind it sees the key.
  window.addEventListener(
    "keydown",
    (e) => {
      const top = stack.at(-1);
      if (e.key !== "Escape" || !top?.close) return;
      e.stopPropagation();
      top.close("esc");
    },
    true,
  );
}

const EDGE = 8;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(n, hi));
// False once a scrolled ancestor has moved the anchor out of its visible area.
function inView(a: Element) {
  const r = a.getBoundingClientRect();
  let top = 0;
  let bottom = document.documentElement.clientHeight;
  for (let p = a.parentElement; p; p = p.parentElement) {
    if (getComputedStyle(p).overflowY === "visible") continue;
    const box = p.getBoundingClientRect();
    top = Math.max(top, box.top);
    bottom = Math.min(bottom, box.bottom);
  }
  return r.bottom > top && r.top < bottom;
}

export function Popover(props: Props) {
  const [own, rest] = splitProps(props, ["onClose", "anchor", "trigger", "portal", "ref", "class", "children"]);
  let el!: HTMLDivElement;
  let side: "below" | "above" | undefined;

  const place = (anchor: Element) => {
    if (!anchor.isConnected) return own.onClose?.("gone");
    const a = anchor.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    el.style.setProperty("--anchor-w", `${a.width}px`);
    const scrolled = el.scrollTop;
    el.style.removeProperty("--pop-room"); // measure the height it wants
    const want = el.offsetHeight;
    const w = el.offsetWidth; // offset sizes ignore the entry animation's transform
    const css = getComputedStyle(el);
    const gap = parseFloat(css.getPropertyValue("--pop-gap")) || 0;
    const nudge = parseFloat(css.getPropertyValue("--pop-x")) || 0;
    const align = css.getPropertyValue("--pop-align").trim();

    // Keep the side it opened on unless it no longer fits there, so typing or loading never makes it jump.
    const room = { below: vh - a.bottom - gap - EDGE, above: a.top - gap - EDGE };
    if (!side || (want > room[side] && room[side === "below" ? "above" : "below"] > room[side])) {
      side = want <= room.below ? "below" : want <= room.above ? "above" : room.below >= room.above ? "below" : "above";
    }
    // In a window too short for either side, cover the anchor rather than shrink to nothing.
    const max = room[side] < 160 ? vh - 2 * EDGE : room[side];
    const h = Math.min(want, max);
    const end = align === "end" || (align === "inside-end" && w <= a.width);
    el.style.setProperty("--pop-room", `${max}px`);
    el.style.top = `${clamp(side === "below" ? a.bottom + gap : a.top - gap - h, EDGE, vh - EDGE - h)}px`;
    el.style.left = `${clamp((end ? a.right - w : a.left) + nudge, EDGE, vw - EDGE - w)}px`;
    el.scrollTop = scrolled;
  };

  onMount(() => {
    let done = false;
    let stop = () => {};
    onCleanup(() => {
      done = true;
      stop();
    });
    const start = () => {
      if (done) return;
      const anchor = own.anchor ?? el.parentElement!;
      const entry: Open = { el, trigger: own.trigger ?? anchor, close: own.onClose && ((why) => own.onClose!(why)) };
      stack.push(entry);
      el.showPopover();
      place(anchor);
      const resize = () => place(anchor);
      const scroll = (e: Event) => {
        if (el.contains(e.target as Node)) return;
        if (own.onClose && !inView(anchor)) own.onClose("gone");
        else place(anchor);
      };
      const ro = new ResizeObserver(resize);
      ro.observe(el);
      ro.observe(anchor);
      window.addEventListener("resize", resize);
      document.addEventListener("scroll", scroll, true);
      stop = () => {
        stack.splice(stack.indexOf(entry), 1);
        ro.disconnect();
        window.removeEventListener("resize", resize);
        document.removeEventListener("scroll", scroll, true);
      };
    };
    // Inside a portal the element reaches the document a moment later.
    el.isConnected ? start() : queueMicrotask(start);
  });

  const body = () => (
    <div
      {...rest}
      popover="manual"
      class={`popover ${own.class ?? ""}`}
      ref={(node) => {
        el = node;
        own.ref?.(node);
      }}
    >
      {own.children}
    </div>
  );
  return (
    <Show when={own.portal} fallback={body()}>
      <Portal>{body()}</Portal>
    </Show>
  );
}

// Bring a fixed box that is not anchored (the toasts) above every open popover.
export function raise(el: HTMLElement, show: boolean) {
  el.popover = "manual";
  if (el.matches(":popover-open")) el.hidePopover();
  if (show) el.showPopover();
}
