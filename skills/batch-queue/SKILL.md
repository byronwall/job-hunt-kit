---
name: batch-queue
description: Build the next application batch in the data folder. Refreshes the feeds, finds new postings when the saved pool is thin, vets and shortlists the best N (one per company), and writes the queue file, the Today brief, and the orchestrator kickoff prompt. Use when the user asks for "40 more postings", "a round of applications tonight", "the next batch", or "the orchestrator prompt like other nights".
---

# Batch queue

Goal: one kickoff prompt the user pastes into the orchestrator chat, which runs the batch with the rules in the kit's `docs/prompts/apply-orchestrator.md`. The default batch is 40 postings plus 3 backups. This skill starts no workers, fills no forms, and contacts no one.

Earlier batches (`git log --grep 'batch'`, `docs/prompts/*-batch-*-kickoff.md` in the data folder) are the worked examples. Copy the newest kickoff's shape; do not invent a new one.

## Rules

- One posting per company. New companies first, then second applications. A second application is allowed when 7+ days have passed since the user's last application at that company, the requisition is different, and the company's `## Application limits` allow it.
- Every queued posting is live tonight: in a fresh feed, or its form reads with `pnpm jh form`, or you opened its page.
- The posting must meet `profile/target.md`: its roles, its location rule, pay top at or above `salary_floor` or unpublished, and its level. A required state list that excludes the user's state, an in-office rule, or a pay tier for the user's location under the floor is a hard no.
- Company-level reasons to skip live in `data/batch-skip.txt`, one line each with the source and date. Add a line when the user or a retro gives one; remove it when the reason ends. Do not re-derive them in the kickoff.
- A posting parked or held in an earlier batch (its `## Log` says parked, on hold, or hold off) needs the user's word before it goes back in a queue. List it in the report.
- Do not run `pnpm jh verify` or other claim checks that send claim text out. `triage` and `evidence` are fine: they are how saved postings get scores.

## Steps

0. Read `agent-notes/batch-queue.md` in the data folder if it exists. Its rules add to this skill and win where they differ.
1. **Read the last batch.** The newest `docs/prompts/*-batch-*-kickoff.md`, its `*-queue.txt`, its `*-retro.md` (outcomes, new facts, the user's messages, agent traps), and `docs/prompts/application-follow-ups.md`. Use the last worker number in the report, including backups. Check the report and posting log before carrying over a shortlist. A worker can park a role without changing its status.
2. **Refresh the feeds.** `pnpm jh feeds pull`, in the background. It pulls tonight's plan, up to a budget of 3,000 requests: new boards, boards with saved postings, boards not pulled in 14 days, then the boards most likely to hold a new US or remote software role. Each pull updates that board's rate, so boards that stop posting back off. `pnpm jh feeds plan` prints the plan first. Pass `--budget <n>` to spend more or less. Use `--all` only after a lost `cache/`; the plan then pulls everything once anyway.
3. **Size the pool.** `pnpm jh batch --all`. It prints one posting per eligible company with score, live state, pay, and notes, then the parked list and the skip list. `live` means the feed has it. `check` means no feed: confirm with `pnpm jh form <paths...>` (reads Greenhouse and Ashby forms) or open the page. A shortlisted posting that is gone or 404 gets `pnpm jh status <p> closed --why "<evidence>"`.
4. **Discover when the pool is short** (fewer than about 50 eligible companies, since vetting removes some). Name one research run, `research/<date>-batch-<k>-discovery/`, and start its README with `status: running`.
   - **Fresh first.** Roles posted in the last few days get more replies. Run the scan below with `--days 7` first; each row and each `pnpm jh batch` row shows `posted <date>` from the ATS. Fresh roles at employers past the 7-day wait count too.
   - **Hand-set fits.** When you set a fit by hand, remove `fit_by`, so a later `triage --write` leaves it alone.
   - **Tracked feeds.** `pnpm jh feeds scan <role keywords from profile/target.md> --any --remote --fit --limit 3000 > tmp/b<k>-scan.txt`. Keep the Good rows whose ATS id is not already in `postings/` and whose company is eligible. Skip role types the user has ruled out in `profile/target.md`. Save each with `pnpm jh posting add <url> --research <run>`, and fill the new company file (website, why, fit, remote).
   - **New sources.** Start the new feeds agent (Sonnet: scoped search and save work) with the brief below. Start the LinkedIn agent too only when the user asks or the pool is still short after the new feeds agent: it saved 2 postings in batch 14 and 0 in batch 15, since nearly every card it found was already saved. They save to the same run, write notes to `research/<run>/sources/`, and do not commit.
   - After they report, run `pnpm jh triage --research <run> --write` and `pnpm jh evidence --research <run> --write`, so every new posting has a score.
5. **Vet the top rows.** Run `pnpm jh batch --all` again. For each posting you might queue, read `pnpm jh fit <posting>` (a high Jev draft score can hide required rows the posting needs, such as a build tool or a language the user does not know) and its front matter and posting text for: an in-office rule behind a "Remote" label, a state or time-zone list, the pay tier for the user's location, the main language, level, and contract or agency status. A posting that fails gets `fit: poor` and a `fit_why` that names the reason. A company-wide reason goes in `data/batch-skip.txt`. Note the facts each worker needs (other careers page, account route, pay that crosses the floor, staff title, domain fit, small or unfunded company) for the kickoff's watch list.
   - Check what the employer sells against the industry deal-breakers in `profile/target.md`. Exclude clear matches. If the product or business model has a plausible concern against those deal-breakers, keep an otherwise eligible posting in the pool and flag the specific concern for the user. Cite the employer's product page or posting and state what remains unclear.
   - Show the flag beside the company in the user's Today list and in the kickoff watch list. For late additions, include the flag in the message presenting the new employers. A flag alone does not change fit, drop a posting, or add the company to the skip list.
6. **Pick.** When the user wants to start before discovery ends, queue what is vetted now and let the queue grow (see step 10). Take N (default 40) in `pnpm jh batch` order: new companies first, then second applications. The next 3 eligible postings are backups. Queue postings left over from the last batch only when they are still live and eligible, and say so.
7. **Shortlist.** For each pick: `pnpm jh status <p> shortlist --why "Batch <k> queue #<i>: live on its ATS <date>, <location rule met>, company eligible"`. Backups: `--why "Batch <k> backup"`.
8. **Write the files.**
   - `docs/prompts/<date>-batch-<k>-queue.txt`: one posting path per line, in queue order.
   - `today/<date>.md`: the Today brief. One `- [ ] Apply: <Company> · <Title> — <pay or "pay not published">; \`<path>\`` line per posting, a short paragraph on the batch, and `## Filtered out` with the reasons tonight's vetting found.
   - `docs/prompts/<date>-batch-<k>-kickoff.md`: copy the newest kickoff and change only what changed: the authorization paragraph (every queue and backup employer by name), the batch number, thread name, worker numbers (start after the last retro's highest), the retro to read first and its lessons as short bold-label bullets, the queue, the backups, the queue-check command's file, and the watch list from step 5. Keep the Workers and Report sections. Replace old refill and letter instructions with links to the "Before each refill" section of the kit's `docs/prompts/apply-orchestrator.md` and to the kit's `docs/prompts/application-worker.md`. Check the whole kickoff for conflicting overrides, including old directions about cover letters.
9. **Check and commit.** `pnpm jh check` must pass. Commit the queue, kickoff, Today brief, shortlisted postings, the run, new companies and postings, and `data/batch-skip.txt` changes. Commit only your own files.
10. **Grow the queue** when discovery reports after the user has started. Vet the new postings (step 5), append them to the queue file, shortlist them with the next numbers, add them to the Today brief, and commit. The kickoff tells the orchestrator to re-read the queue file and to hold a new line until the user names its employer. Give the user one line to paste: `Batch <k> additions: <Employer>, … (queue lines <a>–<b>).` Put any park request for a queued line in the same message.
11. **Report** to the user: the kickoff path to paste, counts (new companies, second applications, backups), what you left out and why, anything that needs their word (parked postings, held second applications, a rule you assumed), and the pool left for the next batch.

## Discovery briefs

Each brief gives: the data folder path, "read `AGENTS.md` and the `research-run` skill first", the target (from `profile/target.md`: location rule, pay floor or unpublished, level, role types; skip the role types in step 4), the run slug, the file of companies applied to in the last 7 days (write it to `tmp/b<k>-recent-companies.txt`), "skip `status: dropped` companies and `data/batch-skip.txt`", "save with `pnpm jh posting add <url> --research <run>`", "run triage, evidence, and `pnpm jh check` for the run", "do not edit the README or commit", and "report saved paths with company, title, location, pay, one-line fit, under 400 words".

Ask both discovery agents to include any industry concern from step 5 with the saved posting and its source.

- **New feeds agent.** Gather 300+ company names not in `data/feeds.json` (a monthly "Who is hiring" thread this month and last, YC companies hiring, VC portfolio job boards, recent Series A–C funding news). Probe with `pnpm -s jh feeds probe`, add boards with `pnpm jh feeds add "<Name>" <slug> --tag b<k>-new --if-hiring` (saves only boards that list a US or remote software role today; without it, batch 15 saved 2,881 boards and 256 listed one), scan with `--tag b<k>-new --fit`. Aim for about 25 good postings. Use an earlier discovery run in `research/` as the model.
- **LinkedIn agent.** The guest job search endpoint (`linkedin.com/jobs-guest/jobs/api/seeMoreJobPostings/search?keywords=<q>&location=<country>&f_WT=2&f_TPR=r1209600`), 12+ keyword queries, pages 0–2, descriptions for pay and onsite signals. Find each employer's own ATS URL before saving. Read only: no sign-in. Aim for about 20 good postings. Use an earlier LinkedIn run in `research/` as the model.

## Done when

- The queue file has N live postings, one per company, each `status: shortlist`, with 3 backups.
- The kickoff names every queue and backup employer in its authorization paragraph and points at the new queue file.
- `pnpm jh check` passes and the files are committed.
- The user has the kickoff path and the list of what needs their word.
