import { For, Show } from "solid-js";
import type { Facts } from "../lib/facts.ts";
import { fmtDate } from "../lib/client.ts";

// $850K, $134M, $1.3B
export const money = (n?: number) => {
  if (!n) return "";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1).replace(/\.0$/, "")}B`;
  if (n >= 1e6) return `$${Math.round(n / 1e6)}M`;
  return `$${Math.round(n / 1e3)}K`;
};
const people = (n?: number) => (!n ? "" : n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, "")}k` : String(n));
const yy = (d?: string) => (d ? `'${String(d).slice(2, 4)}` : "");
export const ym = (d?: string) => (d ? `${fmtDate(`${String(d).slice(0, 7)}-15`).replace(/ \d+$/, "")} ${String(d).slice(0, 4)}` : "");
const city = (hq?: string) => (hq ?? "").split(",")[0];
// A `stage:` value short enough for a chip or header ("late stage", "Series B"); "" for prose.
export const shortStage = (stage?: string) => {
  let t = String(stage ?? "").replace(/^private\b,?\s*/i, "").replace(/ stage$/, "").trim();
  if (t.length > 28) t = t.replace(/\s*\([^)]*\)/g, "").trim(); // a long note in parentheses goes first
  return t.length > 28 ? "" : t || (/^private/i.test(String(stage ?? "")) ? "private" : "");
};

type Props = { facts?: Facts; size?: string; stage?: string };

// Dense chips for list rows: people, round, money, city. Falls back to size and stage.
export function FactChips(props: Props) {
  const f = () => props.facts ?? {};
  const chips = () => {
    const out: { k: string; v: string; title: string }[] = [];
    // `size:` often ends in a source note, "(2026-06-30)" or "(company profile)": the chip drops it, the title keeps it.
    const size = String(props.size ?? "").replace(/\s*\([^)]*\)/g, "").trim();
    const n = people(f().employees) || (size && size !== "unknown" ? size.replace("-", "–") : "");
    if (n) out.push({ k: "people", v: n, title: f().employees || size === props.size ? "People" : `People: ${props.size}` });
    if (f().ticker) out.push({ k: "public", v: f().ticker!.split(":").pop()!, title: "Public company" });
    else if (f().last_round?.stage) out.push({ k: "round", v: [f().last_round!.stage, yy(f().last_round!.date)].filter(Boolean).join(" "), title: "Last round" });
    else if (props.stage && shortStage(props.stage)) out.push({ k: "round", v: shortStage(props.stage), title: "Stage" });
    if (f().valuation?.amount) out.push({ k: "money", v: `${money(f().valuation!.amount)} val`, title: "Valuation or market cap" });
    else if (f().funding) out.push({ k: "money", v: `${money(f().funding)} raised`, title: "Total raised" });
    if (f().hq) out.push({ k: "place", v: city(f().hq), title: f().hq! });
    return out;
  };
  return (
    <Show when={chips().length}>
      <span class="chips">
        <For each={chips()}>
          {(c) => (
            <span class={`chip chip-${c.k}`} title={c.title}>
              {c.v}
            </span>
          )}
        </For>
      </span>
    </Show>
  );
}
