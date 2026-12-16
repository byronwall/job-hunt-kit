import { createSignal, For, type JSX, onCleanup, onMount, Show } from "solid-js";

// A link in the header's third line: a section of the pane, with a count and a short hint.
export type NavItem = { id: string; label: string; n: number | string; hint: string; tone?: string };

// The sticky detail header shared by the company and posting panes: three fixed-height lines
// (line 1 and the actions, line 2, then section links). It sticks to the pane top, shows a shadow
// once content passes under it, and marks the link for the section in view.
// It works in any scrolling pane marked `.detail-pane`, `.side-scroll`, or `.today-main`. Without a logo, the lines take the full width.
export function StickyHead(props: { logo?: JSX.Element; l1: JSX.Element; actions?: JSX.Element; l2: JSX.Element; nav: NavItem[] }) {
  const [stuck, setStuck] = createSignal(false);
  const [here, setHere] = createSignal("");
  let el!: HTMLElement;
  let pane: HTMLElement | null = null;
  let want = ""; // the section a link scrolled to; it stays marked until the user scrolls
  // Scroll the pane so the section sits just under the header, and mark it at once.
  const go = (id: string) => {
    const t = document.getElementById(id);
    if (!t || !pane) return;
    const top = pane.scrollTop + t.getBoundingClientRect().top - el.getBoundingClientRect().bottom - 12;
    pane.scrollTo({ top: Math.max(0, top), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    want = id;
    setHere(id);
  };
  onMount(() => {
    pane = el.closest(".detail-pane, .side-scroll, .today-main") as HTMLElement | null;
    if (!pane) return;
    const p = pane;
    // Here: the last section whose top has passed the header's bottom edge, or the last one at
    // the end of the pane.
    const onScroll = () => {
      setStuck(p.scrollTop > 4);
      if (want) return;
      if (p.scrollTop < 8) return setHere("");
      // A section counts as "here" once its top passes a line part way down the visible pane.
      const below = el.getBoundingClientRect().bottom;
      const line = below + Math.min(200, (p.getBoundingClientRect().bottom - below) * 0.3);
      const secs = props.nav
        .map((n) => document.getElementById(n.id))
        .filter((s): s is HTMLElement => !!s)
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
      const atEnd = p.scrollTop + p.clientHeight >= p.scrollHeight - 2;
      const past = secs.filter((s) => s.getBoundingClientRect().top <= line);
      setHere((atEnd ? secs.at(-1) : past.at(-1))?.id ?? "");
    };
    const mine = () => {
      want = "";
    };
    const evs = ["wheel", "touchstart", "keydown", "pointerdown"];
    p.addEventListener("scroll", onScroll, { passive: true });
    for (const ev of evs) p.addEventListener(ev, mine, { passive: true });
    onScroll();
    // A link with a section hash (`/postings?sel=...#po-answers`, from the home page) lands on that
    // section once. The hash is then dropped, so picking another record does not scroll again.
    const hash = location.hash.slice(1);
    if (hash && props.nav.some((n) => n.id === hash)) {
      history.replaceState(history.state, "", location.pathname + location.search);
      setTimeout(() => go(hash), 60);
    }
    onCleanup(() => {
      p.removeEventListener("scroll", onScroll);
      for (const ev of evs) p.removeEventListener(ev, mine);
    });
  });
  return (
    <header class="co-head" classList={{ stuck: stuck(), "no-logo": !props.logo }} ref={el}>
      {props.logo}
      {props.l1}
      <div class="ch-actions">{props.actions}</div>
      {props.l2}
      <nav class="ch-nav" aria-label="Sections">
        <For each={props.nav}>
          {(n) => (
            <button type="button" class="ch-link" classList={{ here: here() === n.id }} aria-current={here() === n.id ? "location" : undefined} onClick={() => go(n.id)}>
              <span class="ch-k">{n.label}</span>
              <Show when={n.n !== "" && (n.n || !n.hint)}>
                <span class="ch-n num" classList={{ "tone-bad": n.tone === "bad" }}>{n.n || "–"}</span>
              </Show>
              <Show when={n.hint}>
                <span class={`ch-hint${n.tone ? ` tone-${n.tone}` : ""}`}>{n.hint}</span>
              </Show>
            </button>
          )}
        </For>
      </nav>
    </header>
  );
}
