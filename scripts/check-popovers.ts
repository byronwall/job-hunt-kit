// Fails when a popover is built outside src/components/Popover.tsx. A hand-positioned one gets
// clipped by a pane's `overflow` or painted over by a neighbour; Popover.tsx draws in the top layer.
// Runs as part of `pnpm typecheck`.
import { readdirSync, readFileSync } from "node:fs";

const PRIMITIVE = /components\/(Popover\.tsx|popover\.css)$/;
// Popover-like class names, tested against the element a rule styles (the last part of its selector).
const POPPING = /(pop|popup|popover|dropdown|menu|tooltip|flyout|claim-card|co-card)(?![a-z])/i;
const TSX: [RegExp, string][] = [
  [/<(div|span|ul|ol|section|aside|nav|form)\b.*\brole="(dialog|menu|tooltip|listbox)"/, "a floating role on a plain element"],
  [/<dialog\b/, "a <dialog> element"],
  [/\bshowPopover\(|\spopover=/, "the Popover API used directly"],
  [/<Portal\b/, "a <Portal>"],
];

const bad: string[] = [];
for (const name of readdirSync("src", { recursive: true, encoding: "utf8" })) {
  const path = `src/${name}`;
  if (PRIMITIVE.test(path) || !/\.(tsx|css)$/.test(path)) continue;
  const text = readFileSync(path, "utf8");
  if (path.endsWith(".tsx")) {
    text.split("\n").forEach((line, i) => {
      for (const [re, what] of TSX) if (re.test(line)) bad.push(`${path}:${i + 1}  ${what}`);
    });
    continue;
  }
  const css = text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, " ")); // keep line numbers
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/(^|[;\s])(position\s*:\s*(absolute|fixed)|z-index\s*:)/.test(m[2])) continue;
    const hit = m[1].split(",").find((s) => POPPING.test(s.trim().split(/[\s>+~]+/).at(-1)!));
    if (hit) bad.push(`${path}:${css.slice(0, m.index + m[1].indexOf(hit.trim())).split("\n").length}  ${hit.trim()} positions itself`);
  }
}
if (bad.length) {
  console.error(`Popovers must use src/components/Popover.tsx (see AGENTS.md, App):\n${bad.join("\n")}`);
  process.exit(1);
}
