---
name: research-run
description: Run a broad job-search research request in the job-hunt data folder, such as "research data viz jobs in cyber security" or "find AI interface roles at dev-tool companies". Finds good postings for the user, keeps near-misses that test the resume, and reports which filter blocks the rest. Use whenever the user asks to research a market, niche, role type, or set of companies.
---

# Research run

Goal: find good postings for the user. Keep searching until you have about 10, or until the market runs dry. Then tell the user which filter blocked the rest.

## Terms

- **Good posting:** passes location and pay (see the location rule and the pay-range rule in `profile/target.md`), is in a target role at the target level, and is not a deal-breaker. Fit `strong` or `maybe`.
- **Near-miss:** passes location and pay, but fails on skills, stack, level, or scope (for example a stack the user lacks, heavy on-call, research-only work). These show the user where the evidence is thin.
- **Filtered:** fails location or pay. These teach nothing about the resume. Do not save them as posting files.

## Steps

0. Read `agent-notes/research-run.md` in the data folder if it exists. Its rules add to this skill and win where they differ.
1. Read the data folder's `AGENTS.md` and `profile/target.md`. The target's deal-breakers, red flags, and pay-range rule drive every call.
2. Create `research/<YYYY-MM-DD>-<slug>/README.md` with `status: running`, `topic`, `query` (the user's words), `date`, `agent`.
3. Search in rounds. Each round is one new angle: a web search phrasing, a market map, a job board (Built In, Wellfound, TrueUp), a funding list, or a set of new company feeds.
   - Write or update `companies/<slug>.md` for each company worth tracking: `website:`, what they make, why it matches, remote policy, stage, size, ATS feed, `fit`, `why`, `concerns`. Add the run slug to `research:`. If the file exists, only add the slug and append one note line that starts with the run slug.
   - Add feeds with `pnpm jh feeds add "<Name>" <slug> --tag <tag>`. Use `pnpm jh feeds probe <slug>` first. Try other slug forms (`<name>hq`, `<name>inc`, `<name>-labs`) when probe finds nothing.
   - Scan with `pnpm jh feeds scan <terms...> --any --tag <tag> --fit`. Jev answers location, pay, level, role type, and red flags for every job, and code sorts them into Good (ranked, with a strong or maybe fit), Near-miss (with the reason), and Filtered (by reason). Start from its calls; change one only when the posting text clearly says otherwise, and say why in `fit_why`. Do not read `cache/feeds/*.json` directly.
   - Save good postings and near-misses with `pnpm jh posting add <url> --research <run>`. For boards with no feed, write the posting file by hand with the full posting text.
   - Keep a running tally of good postings and of the funnel counts.
4. Stop when you have about 10 good postings, or after 3 rounds in a row add no new good posting. Do not pad. A thin market is a finding.
5. Fit pass on every saved posting: set `fit`, `fit_why`, `dealbreakers`, `red_flags`. A near-miss is `poor` or `maybe` with a `fit_why` that names the skill or scope gap. Run the `fit-check` skill on the 3–5 strongest good postings and on 1–2 near-misses that test the resume best.
6. Never set or change `status:`. New postings stay `new`. The user triages.
7. Save a source to `research/<run>/sources/<slug>.md` (`url`, `title`, `kind` front matter, summary, quotes under 15 words) only when it changed a company or fit call. Quote every YAML title.
8. Finish the README:
   - `## Top picks` first: each good posting with link, comp, and one line. If there are none, say so in the first line.
   - `## Summary`: 5–8 lines on what the market looks like for the user.
   - `## Filter funnel`: one table with the counts per stage (matched → location ok → pay ok → role and level ok → good), then a table of filtered jobs (company, title, location, comp, reason). Name the filter that blocks the most, and what relaxing it would open up.
   - `## Near-misses`: each near-miss with the gap it shows.
   - `## Method`: rounds run, queries, boards, feeds, and why you stopped.
   - `## Open questions`: questions for the user.
   Set `status: done`.
9. Run `pnpm jh triage --research <run> --write` so each saved posting gets its `jev:` answers, and `pnpm jh evidence --research <run> --write` so each gets a quick-pass `## Jev draft` table (the app shows both). Then run `pnpm jh check` and fix errors in your own files. If the data folder's `AGENTS.md` names a planning task or log for progress, record the run there.

Never contact anyone or apply. Never write private contact details.
