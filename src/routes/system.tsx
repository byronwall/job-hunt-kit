import { createSignal, For } from "solid-js";
import { CopyButton, Toggle } from "../components/ui.tsx";

// Living reference for the tokens and control states in styles.css. Not in the nav.
const scales: [string, string[]][] = [
  ["gray", ["0", "25", "50", "75", "100", "125", "150", "200", "250", "300", "400", "500", "600", "700", "800", "900"]],
  ["blue", ["25", "50", "75", "100", "200", "300", "400", "500", "600", "700", "800", "900"]],
  ["green", ["50", "100", "200", "600", "700"]],
  ["amber", ["50", "100", "200", "600", "700"]],
  ["red", ["50", "100", "200", "600", "700"]],
];
const type = ["2xs", "xs", "sm", "md", "lg", "xl", "2xl"];
const space = ["s0", "s1", "s2", "s3", "s4", "s5", "s6", "s7"];
const sizes = ["ctl-xs", "ctl-sm", "ctl-md", "ctl-lg"];
const radii = ["r-xs", "r-sm", "r-md", "r-lg", "r-xl", "r-2xl"];
const durs = ["dur-instant", "dur-fast", "dur-base", "dur-slow", "dur-slower"];
const eases = ["ease", "ease-out", "ease-in", "ease-in-out"];

export default function System() {
  const [seg, setSeg] = createSignal("any");
  const [tab, setTab] = createSignal("new");
  const [tags, setTags] = createSignal(["typescript"]);
  const [on, setOn] = createSignal(true);
  const [box, setBox] = createSignal(false);
  const [row, setRow] = createSignal(1);
  const [play, setPlay] = createSignal(false);
  const flip = (t: string) => setTags((v) => (v.includes(t) ? v.filter((x) => x !== t) : [...v, t]));

  return (
    <div class="page sys">
      <h1>System</h1>
      <p class="muted">Tokens and control states from styles.css. Hover, press, and Tab through every control.</p>

      <h2 class="eyebrow">Controls</h2>
      <div class="sys-grid">
        <span class="sys-k">Bordered</span>
        <div class="sys-row">
          <button class="btn primary">Primary</button>
          <button class="btn">Shortlist</button>
          <button class="btn on">Selected</button>
          <button class="btn danger">Drop</button>
          <button class="btn" disabled>Disabled</button>
          <button class="prompt-btn">Fit-check the next 10 postings</button>
        </div>
        <span class="sys-k">Quiet</span>
        <div class="sys-row">
          <button class="text-btn">Fit check</button>
          <button class="link-toggle">Show all</button>
          <button class="link-toggle on">On</button>
          <CopyButton text={() => "copied"} />
          <For each={["typescript", "solidjs", "d3"]}>
            {(t) => (
              <button class="tag" classList={{ on: tags().includes(t) }} onClick={() => flip(t)}>
                {t}
              </button>
            )}
          </For>
          <a href="#controls">A link</a>
        </div>
        <span class="sys-k">Segmented, tabs</span>
        <div class="sys-row">
          <div class="seg-group">
            <For each={["any", "3d", "7d"]}>
              {(s) => (
                <button class="seg" classList={{ on: seg() === s }} onClick={() => setSeg(s)}>
                  {s === "any" ? "Any" : s}
                </button>
              )}
            </For>
          </div>
          <div class="tabs">
            <For each={["new", "shortlist", "closed"]}>
              {(t) => (
                <button class="tab" classList={{ on: tab() === t }} onClick={() => setTab(t)}>
                  {t[0].toUpperCase() + t.slice(1)}
                </button>
              )}
            </For>
          </div>
        </div>
        <span class="sys-k">Fields</span>
        <div class="sys-row">
          <input class="filter-input" placeholder="Filter postings" />
          <select class="select">
            <option>New</option>
            <option>Shortlist</option>
          </select>
          <div class="oq sys-oq">
            <textarea rows="1" placeholder="Answer" />
          </div>
        </div>
        <span class="sys-k">Marks</span>
        <div class="sys-row">
          <label class="sys-check">
            <input type="checkbox" checked={box()} onChange={(e) => setBox(e.currentTarget.checked)} /> Checkbox
          </label>
          <Toggle on={on()} label="Switch" onChange={setOn} />
        </div>
        <span class="sys-k">Rows</span>
        <div class="sys-rows">
          <For each={["Staff Software Engineer, Front End", "Staff DX Engineer", "Senior Software Engineer, AI Product"]}>
            {(t, i) => (
              <button class="row-btn" classList={{ selected: row() === i() }} onClick={() => setRow(i())}>
                {t}
              </button>
            )}
          </For>
        </div>
      </div>

      <h2 class="eyebrow">Color</h2>
      <div class="sys-scales">
        <For each={scales}>
          {([name, steps]) => (
            <div class="sys-scale">
              <span class="sys-k">{name}</span>
              <For each={steps}>
                {(s) => (
                  <span class="sys-swatch" style={{ background: `var(--${name}-${s})` }} title={`--${name}-${s}`}>
                    <span>{s}</span>
                  </span>
                )}
              </For>
            </div>
          )}
        </For>
      </div>

      <h2 class="eyebrow">Type</h2>
      <div class="sys-grid">
        <For each={type}>
          {(t) => (
            <>
              <span class="sys-k mono">--fs-{t}</span>
              <span style={{ "font-size": `var(--fs-${t})` }}>Staff Software Engineer, Front End</span>
            </>
          )}
        </For>
      </div>

      <h2 class="eyebrow">Space, size, radius</h2>
      <div class="sys-grid">
        <For each={space}>
          {(s) => (
            <>
              <span class="sys-k mono">--{s}</span>
              <span class="sys-bar" style={{ width: `var(--${s})` }} />
            </>
          )}
        </For>
        <For each={sizes}>
          {(s) => (
            <>
              <span class="sys-k mono">--{s}</span>
              <span class="sys-box" style={{ height: `var(--${s})`, width: "96px" }} />
            </>
          )}
        </For>
        <For each={radii}>
          {(r) => (
            <>
              <span class="sys-k mono">--{r}</span>
              <span class="sys-box" style={{ "border-radius": `var(--${r})`, width: "48px", height: "28px" }} />
            </>
          )}
        </For>
      </div>

      <h2 class="eyebrow">Motion</h2>
      <div class="sys-grid">
        <span class="sys-k" />
        <div class="sys-row">
          <button class="btn" onClick={() => setPlay(!play())}>
            Play
          </button>
          <span class="muted small">Each bar uses one duration with --ease-out; the easing rows use --dur-slower.</span>
        </div>
        <For each={durs}>
          {(d) => (
            <>
              <span class="sys-k mono">--{d}</span>
              <span class="sys-track">
                <span class="sys-dot" classList={{ go: play() }} style={{ "transition-duration": `var(--${d})`, "transition-timing-function": "var(--ease-out)" }} />
              </span>
            </>
          )}
        </For>
        <For each={eases}>
          {(e) => (
            <>
              <span class="sys-k mono">--{e}</span>
              <span class="sys-track">
                <span class="sys-dot" classList={{ go: play() }} style={{ "transition-duration": "var(--dur-slower)", "transition-timing-function": `var(--${e})` }} />
              </span>
            </>
          )}
        </For>
      </div>
    </div>
  );
}
