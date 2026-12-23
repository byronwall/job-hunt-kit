import { A } from "@solidjs/router";
import { createMemo, createSignal, For, Show, type JSX } from "solid-js";
import { showError } from "../components/Toast.tsx";
import { CopyIcon, Logo } from "../components/ui.tsx";
import { copyPng, fmtDate, ofKind, statusOf, store, today } from "../lib/client.ts";
import { toPng } from "../lib/png.ts";
import type { Index, Item } from "../lib/types.ts";
import "../components/stats.css";

// Stats: the whole search in numbers. Read-only, computed in the browser from the shared index.
// Every count links to the list it counts where the Postings page can show that list.

const APPLIED = ["applied", "talking", "interviewing", "offer", "rejected", "ghosted"];
const LIVE = ["talking", "interviewing", "offer"];
const FITS = ["strong", "maybe", "unchecked", "poor"] as const;
const FIT_LABEL: Record<string, string> = { strong: "Strong", maybe: "Maybe", unchecked: "Unchecked", poor: "Poor" };
const STAGES = ["new", "shortlist", "applied", "talking", "interviewing", "offer", "rejected", "ghosted", "dropped", "closed"];
const STAGE_LABEL: Record<string, string> = { new: "New", shortlist: "Shortlist", applied: "Awaiting", talking: "Talking", interviewing: "Interviewing", offer: "Offer", rejected: "Rejected", ghosted: "Ghosted", dropped: "Dropped", closed: "Closed" };
const ROWS = 5;
const FIT_CLS: Record<string, string> = { strong: "s-good", maybe: "s-warn", unchecked: "s-none", poor: "s-bad" };

const fitKey = (f: string) => (f === "unknown" || !f ? "unchecked" : f);
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const fmt = (n: number) => n.toLocaleString("en-US");
const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : "–");
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const postingsLink = (status: string, fit?: string) => `/postings?status=${status}${fit ? `&fit=${fit}` : "&fit=all"}`;
const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00`) + n * 864e5).toLocaleDateString("en-CA");
// The first log date whose line starts with one of these words ("Rejected: ...").
const logDate = (p: Item, words: RegExp) => p.log?.find((e) => words.test(e.text))?.date ?? "";
const count = <T,>(xs: T[], key: (x: T) => string) => {
  const m = new Map<string, number>();
  for (const x of xs) m.set(key(x), (m.get(key(x)) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
const bucketize = (xs: number[], edges: [number, string][]) => edges.map(([hi, label], k) => ({ label, n: xs.filter((x) => x <= hi && (k === 0 || x > edges[k - 1][0])).length }));

export default function Stats() {
  const s = createMemo(() => {
    const ix = store.index();
    const now = today();
    const posts = ofKind("posting").map((p) => ({ p, st: statusOf(p), fit: fitKey(p.fit) }));
    const cos = ofKind("company");
    const applied = posts.filter((x) => x.p.applied || APPLIED.includes(x.st));
    const rejected = applied.filter((x) => x.st === "rejected");
    const live = applied.filter((x) => LIVE.includes(x.st));
    const awaiting = applied.filter((x) => x.st === "applied");
    // Heard back: any reply on record, even when a later stage replaced it.
    const heard = applied.filter((x) => ["rejected", ...LIVE].includes(x.st) || logDate(x.p, /^(Rejected|Talking|Interviewing|Offer)\b/));
    const rounds = posts.flatMap((x) => (x.p.interviews ?? []).map((iv) => ({ iv, p: x.p })));
    const worth = posts.filter((x) => x.fit === "strong" || x.fit === "maybe");
    const picked = posts.filter((x) => x.st === "shortlist" || x.p.applied || APPLIED.includes(x.st));

    // Days to a rejection: from the applied date to the first "Rejected" log line.
    const toReject = rejected.map((x) => (x.p.applied && logDate(x.p, /^Rejected\b/) ? days(x.p.applied, logDate(x.p, /^Rejected\b/)) : null)).filter((d): d is number => d !== null && d >= 0);
    const toReply = heard.map((x) => (x.p.applied ? days(x.p.applied, logDate(x.p, /^(Rejected|Talking|Interviewing|Offer)\b/) || "") : NaN)).filter((d) => Number.isFinite(d) && d >= 0);
    const waitAge = awaiting.map((x) => (x.p.applied ? days(x.p.applied, now) : 0));

    // Daily activity, from the first posting found to today.
    const found = posts.map((x) => x.p.date).filter(Boolean).sort();
    const start = found[0] ?? now;
    const span = Math.max(1, days(start, now) + 1);
    const dayList = Array.from({ length: span }, (_, k) => addDay(start, k));
    const appsByDay = new Map<string, { live: number; rejected: number; waiting: number; other: number }>();
    for (const x of applied) {
      const d = x.p.applied;
      if (!d || d < start) continue;
      const b = appsByDay.get(d) ?? { live: 0, rejected: 0, waiting: 0, other: 0 };
      if (LIVE.includes(x.st)) b.live++;
      else if (x.st === "rejected") b.rejected++;
      else if (x.st === "applied") b.waiting++;
      else b.other++;
      appsByDay.set(d, b);
    }
    const foundByDay = new Map<string, Record<string, number>>();
    for (const x of posts) {
      if (!x.p.date) continue;
      const b = foundByDay.get(x.p.date) ?? { strong: 0, maybe: 0, unchecked: 0, poor: 0 };
      b[x.fit] = (b[x.fit] ?? 0) + 1;
      foundByDay.set(x.p.date, b);
    }
    const appDays = [...appsByDay.keys()];
    const firstApp = applied.map((x) => x.p.applied).filter(Boolean).sort()[0] ?? "";

    // Every posting once, by its current stage, split by fit.
    const stageRows = STAGES.map((st) => {
      const by: Record<string, number> = { strong: 0, maybe: 0, unchecked: 0, poor: 0 };
      for (const x of posts) if (x.st === st) by[x.fit] = (by[x.fit] ?? 0) + 1;
      return { st, by, n: Object.values(by).reduce((a, b) => a + b, 0) };
    }).filter((r) => r.n > 0);

    // Companies.
    const appliedCos = new Map<string, number>();
    for (const x of applied) if (x.p.company) appliedCos.set(x.p.company, (appliedCos.get(x.p.company) ?? 0) + 1);
    const postsBy = new Map<string, number>();
    for (const x of posts) if (x.p.company) postsBy.set(x.p.company, (postsBy.get(x.p.company) ?? 0) + 1);
    const coName = new Map(cos.map((c) => [c.slug, c.title]));
    const topCos = [...postsBy]
      .map(([slug, n]) => ({ slug, name: coName.get(slug) ?? posts.find((x) => x.p.company === slug)?.p.companyName ?? slug, n, applied: appliedCos.get(slug) ?? 0 }))
      .sort((a, b) => b.n - a.n || b.applied - a.applied || a.name.localeCompare(b.name));

    // Pay and score.
    const payOf = (x: { p: Item }) => x.p.measures?.pay?.max ?? 0;
    const paid = (xs: typeof posts) => xs.filter((x) => payOf(x) > 0);
    const payEdges: [number, string][] = [
      [149999, "< $150K"],
      [179999, "$150–180K"],
      [199999, "$180–200K"],
      [249999, "$200–250K"],
      [Infinity, "$250K+"],
    ];
    const scoreOf = (x: { p: Item }) => x.p.measures?.score.value;
    const scored = posts.filter((x) => scoreOf(x) != null && !x.p.measures?.score.draft);
    const scoreEdges: [number, string][] = [
      [39, "0–39"],
      [59, "40–59"],
      [69, "60–69"],
      [79, "70–79"],
      [89, "80–89"],
      [100, "90–100"],
    ];

    const resumes = ofKind("resume");
    const reviews = ofKind("review");
    const sent = new Set(applied.map((x) => x.p.resume).filter(Boolean));
    const reviewScores = reviews.map((r) => r.score).filter((n): n is number => typeof n === "number");

    return {
      posts,
      cos,
      applied,
      rejected,
      live,
      awaiting,
      heard,
      rounds,
      upcoming: rounds.filter((r) => r.iv.date >= now && !r.iv.outcome).length,
      funnel: [
        { label: "Postings found", n: posts.length, href: postingsLink("all") },
        { label: "Strong or maybe", n: worth.length, href: "/postings?status=all&fit=strong,maybe" },
        { label: "Picked to apply", n: picked.length },
        { label: "Applied", n: applied.length },
        { label: "Heard back", n: heard.length },
        { label: "Interviewing", n: applied.filter((x) => LIVE.includes(x.st) || x.p.interviews?.length).length },
        { label: "Offer", n: applied.filter((x) => x.st === "offer").length, href: postingsLink("offer") },
      ],
      toReject,
      toReply,
      waitAge,
      waitBuckets: bucketize(waitAge, [
        [7, "0–7 days"],
        [14, "8–14 days"],
        [21, "15–21 days"],
        [28, "22–28 days"],
        [Infinity, "29+ days"],
      ]),
      rejectBuckets: bucketize(toReject, [
        [1, "0–1 days"],
        [3, "2–3 days"],
        [6, "4–6 days"],
        [10, "7–10 days"],
        [Infinity, "11+ days"],
      ]),
      dayList,
      appsByDay,
      foundByDay,
      appDays: appDays.length,
      firstApp,
      stageRows,
      coFit: count(cos, (c) => fitKey(c.fit)),
      coStatus: count(cos, (c) => c.status || "none"),
      coReach: count(cos, (c) => ({ checked: "Checked", snapshot: "Snapshot", none: "None found", "": "Unchecked" })[c.reach ?? ""] ?? "Not checked"),
      coWithPosts: postsBy.size,
      coApplied: appliedCos.size,
      topCos,
      via: count(applied, (x) => x.p.via || "Not recorded"),
      source: count(posts, (x) => x.p.source || "Not recorded"),
      place: count(posts, (x) => x.p.measures?.place ?? "unknown"),
      placeApplied: count(applied, (x) => x.p.measures?.place ?? "unknown"),
      payAll: paid(posts),
      payApplied: paid(applied),
      payBuckets: bucketize(paid(applied).map(payOf), payEdges),
      floor: ix?.floor ?? 0,
      payOf,
      scored,
      scoreBuckets: bucketize(
        scored.map((x) => scoreOf(x)!),
        scoreEdges,
      ),
      scoreAppliedMedian: median(scored.filter((x) => x.p.applied || APPLIED.includes(x.st)).map((x) => scoreOf(x)!)),
      scoreMedian: median(scored.map((x) => scoreOf(x)!)),
      resumes: resumes.length,
      resumesFinal: resumes.filter((r) => r.status === "final").length,
      sent: sent.size,
      reviews: reviews.length,
      reviewAvg: reviewScores.length ? reviewScores.reduce((a, b) => a + b, 0) / reviewScores.length : null,
      research: ofKind("research").length,
      sources: ofKind("source").length,
      answers: posts.reduce((n, x) => n + (x.p.answered ?? 0), 0),
      claims: count(ix?.claims ?? [], (c) => c.status || "none"),
      claimTotal: ix?.claims.length ?? 0,
      gaps: (ix?.profile ?? []).filter((c) => c.id.startsWith("GAP")).length,
      answersBank: (ix?.profile ?? []).filter((c) => c.id.startsWith("ANS")).length,
    };
  });

  const [moreCos, setMoreCos] = createSignal(false);
  const n = () => s();
  let page!: HTMLDivElement;

  return (
    <div class="page st" ref={page}>
      <div class="st-kpis">
        <div class="st-kpi st-title">
          <h1>
            <button
              type="button"
              class="icon-btn st-copy"
              data-no-png
              title="Copy as PNG"
              aria-label="Copy as PNG"
              onClick={(e) => copyPng(toPng(page), e.currentTarget).catch((err) => showError(`Copy failed: ${(err as Error).message}`))}
            >
              <CopyIcon />
            </button>
            Job hunt stats
          </h1>
          <span class="st-k-sub num">{n().firstApp ? `since ${fmtDate(n().firstApp)} · as of ${fmtDate(today())}` : `as of ${fmtDate(today())}`}</span>
        </div>
        <Kpi label="Companies" value={fmt(n().cos.length)} sub={`${fmt(n().coApplied)} applied to`} href="/companies" />
        <Kpi label="Postings" value={fmt(n().posts.length)} sub={`${fmt(n().posts.filter((x) => x.st === "new").length)} untriaged`} href={postingsLink("all")} />
        <Kpi label="Applied" value={fmt(n().applied.length)} sub={`${Math.round(n().applied.length / Math.max(1, n().appDays))} a day`} />
        <Kpi label="Heard back" value={pct(n().heard.length, n().applied.length)} sub={`${fmt(n().heard.length)} of ${fmt(n().applied.length)}`} />
        <Kpi label="Rejected" value={fmt(n().rejected.length)} sub={`median ${median(n().toReject) ?? "–"} days`} href={postingsLink("rejected")} tone="bad" />
        <Kpi label="Live" value={fmt(n().live.length)} sub={`${n().rounds.length} rounds · ${n().upcoming} upcoming`} href="/" tone="good" />
        <Kpi label="Awaiting" value={fmt(n().awaiting.length)} sub={`${n().waitAge.filter((d) => d > 28).length} past 28 days`} href={postingsLink("applied")} />
      </div>

      <div class="st-grid">
        <Section class="w3" title="Applications by day" note={`${fmt([...n().appsByDay.values()].reduce((t, b) => t + b.live + b.rejected + b.waiting + b.other, 0))} since ${fmtDate(n().dayList[0])}`}>
          <DayChart
            days={n().dayList}
            series={[
              { key: "live", label: "Talking or interviewing", cls: "s-good" },
              { key: "rejected", label: "Rejected", cls: "s-bad" },
              { key: "waiting", label: "Awaiting", cls: "s-accent" },
              { key: "other", label: "Ghosted or closed", cls: "s-none" },
            ]}
            value={(d) => n().appsByDay.get(d) as Record<string, number> | undefined}
          />
        </Section>

        <Section class="w3" title="Postings found by day" note="by fit">
          <DayChart
            days={n().dayList}
            series={[
              { key: "strong", label: "Strong", cls: "s-good" },
              { key: "maybe", label: "Maybe", cls: "s-warn" },
              { key: "unchecked", label: "Unchecked", cls: "s-none" },
              { key: "poor", label: "Poor", cls: "s-bad" },
            ]}
            value={(d) => n().foundByDay.get(d)}
          />
        </Section>

        <Section class="w2" title="Funnel" note="share of the step above">
          <div class="st-wide x">
            <For each={n().funnel}>
              {(f, k) => {
                const prev = () => (k() ? n().funnel[k() - 1].n : f.n);
                const body = (
                  <>
                    <span class="st-lab">{f.label}</span>
                    <span class="st-track">
                      <Show when={f.n}>
                        <span class="st-bar" style={{ width: `${(100 * f.n) / Math.max(1, n().funnel[0].n)}%` }} />
                      </Show>
                    </span>
                    <span class="num st-n">{fmt(f.n)}</span>
                    <span class="num st-p">{k() ? pct(f.n, prev()) : ""}</span>
                  </>
                );
                return f.href ? (
                  <A href={f.href} class="st-row link">
                    {body}
                  </A>
                ) : (
                  <div class="st-row">
                    {body}
                  </div>
                );
              }}
            </For>
          </div>
        </Section>

        <Section class="w2" title="Postings by stage">
          <Legend items={FITS.map((f) => ({ label: FIT_LABEL[f], cls: FIT_CLS[f] }))} />
          <div class="st-wide">
            <For each={n().stageRows}>
              {(r) => {
                const max = () => Math.max(1, ...n().stageRows.map((x) => x.n));
                const body = (
                  <>
                    <span class="st-lab">{STAGE_LABEL[r.st]}</span>
                    <span class="st-track st-split" style={{ width: `${(100 * r.n) / max()}%` }}>
                      <For each={FITS.filter((f) => r.by[f])}>{(f) => <span class={`st-seg ${FIT_CLS[f]}`} style={{ "flex-grow": r.by[f] }} />}</For>
                    </span>
                    <span class="num st-n">{fmt(r.n)}</span>
                  </>
                );
                // The Postings "closed" tab also holds rejected, ghosted, and dropped, so a link there would show another count.
                return r.st === "closed" ? (
                  <div class="st-row">
                    {body}
                  </div>
                ) : (
                  <A href={postingsLink(r.st)} class="st-row link">
                    {body}
                  </A>
                );
              }}
            </For>
          </div>
        </Section>

        <Section title="Awaiting a reply" note="days waiting">
          <Bars rows={n().waitBuckets.map((b, k) => ({ label: b.label, n: b.n, tone: k >= 4 ? "warn" : "" }))} total={n().awaiting.length} />
          <p class="st-foot-note num">
            {fmt(n().heard.length)} replies · median {median(n().toReply) ?? "–"} days
          </p>
        </Section>

        <Section title="Time to a rejection" note={`median ${median(n().toReject) ?? "–"} days`}>
          <Bars rows={n().rejectBuckets.map((b) => ({ label: b.label, n: b.n, tone: "bad" }))} total={n().toReject.length} />
        </Section>

        <Section title="Fit score" note={`${fmt(n().scored.length)} with a full fit check`}>
          <Bars rows={n().scoreBuckets.map((b, k) => ({ label: b.label, n: b.n, tone: k === 0 ? "bad" : "" }))} total={n().scored.length} />
          <p class="st-foot-note num">
            median {n().scoreMedian ?? "–"} overall · {n().scoreAppliedMedian ?? "–"} for applications
          </p>
        </Section>

        <Section title="Pay of applications" note="top of range">
          <Bars rows={n().payBuckets.map((b, k) => ({ label: b.label, n: b.n, tone: k < 2 ? "bad" : "" }))} total={n().payApplied.length} />
          <p class="st-foot-note num">
            {pct(n().payApplied.filter((x) => n().payOf(x) >= n().floor).length, n().payApplied.length)} at the ${Math.round(n().floor / 1000)}K floor · median ${Math.round((median(n().payApplied.map(n().payOf)) ?? 0) / 1000)}K
          </p>
        </Section>

        <Section title="Where the work is" note="all · applied">
          <Bars rows={n().place.map(([label, v]) => ({ label: cap(label), n: v, extra: n().placeApplied.find((p) => p[0] === label)?.[1] ?? 0 }))} total={n().posts.length} />
        </Section>

        <Section title="Applied through" note={`${fmt(n().applied.length)} applications`}>
          <Bars rows={n().via.map(([label, v]) => ({ label, n: v }))} total={n().applied.length} />
        </Section>

        <Section title="Found on" note={`${fmt(n().posts.length)} postings`}>
          <Bars rows={n().source.map(([label, v]) => ({ label: cap(label.replace(/-/g, " ")), n: v }))} total={n().posts.length} />
        </Section>

        <Section title="Companies by fit">
          <Bars rows={n().coFit.map(([label, v]) => ({ label: FIT_LABEL[label] ?? cap(label), n: v, tone: label === "strong" ? "good" : label === "poor" ? "bad" : label === "maybe" ? "warn" : "none" }))} total={n().cos.length} />
        </Section>

        <Section title="People routes" note={`${fmt(n().cos.length)} companies`}>
          <Bars rows={n().coReach.map(([label, v]) => ({ label, n: v, tone: label === "Checked" ? "good" : label === "Unchecked" ? "none" : "" }))} total={n().cos.length} />
        </Section>

        <Section class="w2" title="Most postings by company" note="green: applied">
          <div class="st-wide x">
            <For each={moreCos() ? n().topCos.slice(0, 40) : n().topCos.slice(0, ROWS)}>
              {(c) => (
                <A href={`/companies?sel=${encodeURIComponent(`companies/${c.slug}.md`)}`} class="st-row link st-co">
                  <span class="st-lab">
                    <Logo slug={c.slug} name={c.name} size={14} />
                    <span class="st-co-name">{c.name}</span>
                  </span>
                  <span class="st-track">
                    <span class="st-bar" style={{ width: `${(100 * c.n) / Math.max(1, n().topCos[0]?.n ?? 1)}%` }} />
                    <Show when={c.applied}>
                      <span class="st-bar s-good st-over" style={{ width: `${(100 * c.applied) / Math.max(1, n().topCos[0]?.n ?? 1)}%` }} />
                    </Show>
                  </span>
                  <span class="num st-n">{fmt(c.n)}</span>
                  <span class="num st-p">{c.applied ? fmt(c.applied) : ""}</span>
                </A>
              )}
            </For>
          </div>
          <Show when={n().topCos.length > ROWS}>
            <button class="link-toggle st-more" onClick={() => setMoreCos(!moreCos())}>
              {moreCos() ? "Show fewer" : `Show ${Math.min(40, n().topCos.length) - ROWS} more`}
            </button>
          </Show>
        </Section>

        <Show when={store.index()?.lengthTest}>{(t) => <LengthSection test={t()} />}</Show>

        <Section class={store.index()?.lengthTest ? "w2 st-one" : "w3"} title="Work behind it" note="what the agents and you have written">
          <dl class="st-facts">
            <Fact label="Resumes drafted" value={fmt(n().resumes)} sub={`${fmt(n().sent)} sent · ${fmt(n().resumesFinal)} final`} href="/resumes" />
            <Fact label="Application answers" value={fmt(n().answers)} sub={`${fmt(Math.round(n().answers / Math.max(1, n().applied.length)))} per application`} />
            <Fact label="Interview rounds" value={fmt(n().rounds.length)} sub={`${n().upcoming} upcoming`} href="/" />
            <Fact label="Resume reviews" value={fmt(n().reviews)} sub={n().reviewAvg ? `average screen ${n().reviewAvg!.toFixed(1)} / 10` : ""} />
            <Fact label="Research runs" value={fmt(n().research)} sub={`${fmt(n().sources)} sources saved`} href="/research" />
            <Fact label="Claims" value={fmt(n().claimTotal)} sub={n().claims.map(([k, v]) => `${v} ${k}`).join(" · ")} href="/claims" />
            <Fact label="Saved answers" value={fmt(n().answersBank)} sub={`${n().gaps} known gaps`} />
          </dl>
        </Section>
      </div>
    </div>
  );
}

const cap = (t: string) => (t ? t[0].toUpperCase() + t.slice(1) : t);

function Section(props: { title: string; note?: string; class?: string; children: JSX.Element }) {
  return (
    <section class={`st-sec ${props.class ?? ""}`}>
      <h2 class="st-h">
        <span class="st-t">{props.title}</span>
        <Show when={props.note}>
          <span class="st-note">{props.note}</span>
        </Show>
      </h2>
      {props.children}
    </section>
  );
}

function Kpi(props: { label: string; value: string; sub?: string; href?: string; tone?: string }) {
  const body = (
    <>
      <span class="st-k-label">{props.label}</span>
      <span class="st-k-value num" classList={{ [`t-${props.tone}`]: !!props.tone }}>
        {props.value}
      </span>
      <span class="st-k-sub num">{props.sub}</span>
    </>
  );
  return props.href ? (
    <A href={props.href} class="st-kpi link">
      {body}
    </A>
  ) : (
    <div class="st-kpi">{body}</div>
  );
}

function Fact(props: { label: string; value: string; sub?: string; href?: string }) {
  return (
    <div class="st-fact">
      <dt>{props.href ? <A href={props.href}>{props.label}</A> : props.label}</dt>
      <dd>
        <span class="num st-fact-v">{props.value}</span>
        <span class="st-fact-sub num">{props.sub}</span>
      </dd>
    </div>
  );
}

// The randomized resume length test: 1 page against 2 pages. Rates count only applications whose
// 28 days have passed, so there is no rate or difference before then.
function LengthSection(props: { test: NonNullable<Index["lengthTest"]> }) {
  const t = () => ("error" in props.test ? null : props.test);
  const p1 = (x: number) => (100 * x).toFixed(1);
  const signed = (x: number) => `${x < 0 ? "−" : "+"}${p1(Math.abs(x))}`;
  const rows = () =>
    t() && [
      { label: "Sent", v: t()!.arms.map((a) => fmt(a.sent)) },
      { label: "Positive so far", v: t()!.arms.map((a) => fmt(a.positive)) },
      { label: "Rejected so far", v: t()!.arms.map((a) => fmt(a.rejected)) },
      { label: "Past 28 days", v: t()!.arms.map((a) => fmt(a.closed)) },
      { label: "Positive rate", v: t()!.arms.map((a) => (a.closed ? `${p1(a.closedPositive / a.closed)}%` : "–")) },
    ];
  // Both lengths need a closed window, so the later of the two first closes.
  const from = () => (t()!.arms.every((a) => a.firstClose) ? t()!.arms.map((a) => a.firstClose).sort()[1] : "");
  const foot = () => [t()!.diff && `p ${t()!.diff!.p.toFixed(3)}`, t()!.goal && `decide at ${fmt(t()!.goal)} each`].filter(Boolean).join(" · ");
  return (
    <Section title="Resume length" note="random test">
      <Show when={t()} fallback={<p class="st-foot-note st-wrap">{(props.test as { error: string }).error}</p>}>
        <table class="st-len">
          <thead>
            <tr>
              <td />
              <th scope="col">1 page</th>
              <th scope="col">2 pages</th>
            </tr>
          </thead>
          <tbody>
            <For each={rows()}>
              {(r) => (
                <tr>
                  <th scope="row">{r.label}</th>
                  <For each={r.v}>{(v) => <td class="num">{v}</td>}</For>
                </tr>
              )}
            </For>
          </tbody>
        </table>
        <p class="st-foot-note num">
          {t()!.diff
            ? `2 pages ${signed(t()!.diff!.value)} pts (${signed(t()!.diff!.interval[0])} to ${signed(t()!.diff!.interval[1])})`
            : from()
              ? `Rates start ${fmtDate(from())}`
              : "Nothing to compare yet"}
        </p>
        <Show when={foot()}>
          <p class="st-foot-note num">{t()!.diff ? foot() : cap(foot())}</p>
        </Show>
      </Show>
    </Section>
  );
}

// One row per value: label, a bar scaled to the largest row, the count, and its share of the total.
function Bars(props: { rows: { label: string; n: number; tone?: string; extra?: number }[]; total: number }) {
  const max = () => Math.max(1, ...props.rows.map((r) => r.n));
  const [more, setMore] = createSignal(false);
  const capped = () => props.rows.length > ROWS + 2;
  const shown = () => (more() || !capped() ? props.rows : props.rows.slice(0, ROWS));
  return (
    <>
      <div class="st-bars">
        <For each={shown()}>
          {(r) => (
            <div class="st-row" classList={{ x: r.extra !== undefined }}>
              <span class="st-lab">{r.label}</span>
              <span class="st-track">
                <Show when={r.n}>
                  <span class={`st-bar ${r.tone ? `s-${r.tone}` : ""}`} style={{ width: `${(100 * r.n) / max()}%` }} />
                </Show>
                <Show when={r.extra}>
                  <span class="st-bar s-good st-over" style={{ width: `${(100 * (r.extra ?? 0)) / max()}%` }} />
                </Show>
              </span>
              <span class="num st-n">{fmt(r.n)}</span>
              <Show when={r.extra !== undefined}>
                <span class="num st-p">{fmt(r.extra!)}</span>
              </Show>
            </div>
          )}
        </For>
      </div>
      <Show when={capped()}>
        <button class="link-toggle st-more" onClick={() => setMore(!more())}>
          {more() ? "Show fewer" : `Show ${props.rows.length - ROWS} more`}
        </button>
      </Show>
    </>
  );
}

// Series key, drawn top right over the section's heading line.
function Legend(props: { items: { label: string; cls: string }[] }) {
  return (
    <div class="st-legend">
      <For each={props.items}>
        {(s) => (
          <span class="st-key">
            <span class={`st-sw ${s.cls}`} />
            {s.label}
          </span>
        )}
      </For>
    </div>
  );
}

// Stacked columns, one per day; Mondays carry the date ticks.
function DayChart(props: { days: string[]; series: { key: string; label: string; cls: string }[]; value: (d: string) => Record<string, number> | undefined }) {
  const total = (d: string) => props.series.reduce((t, s) => t + (props.value(d)?.[s.key] ?? 0), 0);
  const max = createMemo(() => Math.max(1, ...props.days.map(total)));
  const nice = () => {
    const m = max();
    const step = m <= 10 ? 2 : m <= 25 ? 5 : m <= 60 ? 10 : m <= 150 ? 25 : m <= 300 ? 50 : 100;
    return { top: Math.ceil((m * 1.12) / step) * step, step };
  };
  const ticks = () => Array.from({ length: nice().top / nice().step + 1 }, (_, k) => k * nice().step);
  return (
    <div class="st-chart">
      <Legend items={props.series} />
      <div class="st-plot">
        <div class="st-y">
          <For each={ticks()}>{(t) => <span class="num st-ytick" style={{ bottom: `${(100 * t) / nice().top}%` }}>{t}</span>}</For>
        </div>
        <div class="st-cols" style={{ "--n": props.days.length }}>
          <For each={ticks()}>{(t) => <span class="st-grid-line" style={{ bottom: `${(100 * t) / nice().top}%` }} />}</For>
          <For each={props.days}>
            {(d) => {
              const v = () => props.value(d);
              return (
                <div
                  class="st-col"
                >
                  <div class="st-stack" style={{ height: `${(100 * total(d)) / nice().top}%` }}>
                    <For each={props.series}>{(s) => <Show when={v()?.[s.key]}>{(c) => <span class={`st-seg ${s.cls}`} style={{ "flex-grow": c() }} />}</Show>}</For>
                  </div>
                  <Show when={total(d) >= max() * 0.5 || total(d) === max()}>
                    <span class="st-top num" style={{ bottom: `${(100 * total(d)) / nice().top}%` }}>
                      {total(d)}
                    </span>
                  </Show>
                </div>
              );
            }}
          </For>
        </div>
        <div />
        <div class="st-x" style={{ "--n": props.days.length }}>
          {/* A tick on every day; Mondays get a longer tick and the date. */}
          <For each={props.days}>
            {(d) => {
              const monday = new Date(`${d}T12:00:00`).getDay() === 1;
              return <span classList={{ "st-xt": true, major: monday }}>{monday ? fmtDate(d) : ""}</span>;
            }}
          </For>
        </div>
      </div>
    </div>
  );
}
