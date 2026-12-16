import { FIT_ORDER } from "./client.ts";
import { scoreKey } from "./fit-score.ts";
import type { Item } from "./types.ts";

// Share of fit-table rows that meet; -1 when there is no fit check.
export const ratio = (i: Item) => (i.measures?.reqs.total ? i.measures.reqs.meets / i.measures.reqs.total : -1);
// Weighted fit score; a failed deal-breaker or no fit check sorts last.
export const score = (i: Item) => scoreKey(i.measures?.score);
export const payMax = (i: Item) => i.measures?.pay?.max ?? 0;

// Among maybe fits, a company the user can reach through a checked route comes first. Never lifts a poor fit.
export const reachFirst = (a: Item, b: Item) => (a.fit === "maybe" && b.fit === "maybe" ? Number(b.reach === "checked") - Number(a.reach === "checked") : 0);

// Best fit first, then (for maybe fits) a checked route, then requirement coverage, then top of the pay range.
export const byFit = (a: Item, b: Item) => (FIT_ORDER[a.fit] ?? 3) - (FIT_ORDER[b.fit] ?? 3) || reachFirst(a, b) || ratio(b) - ratio(a) || payMax(b) - payMax(a);
