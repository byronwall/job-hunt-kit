---
name: fit-check
description: Check one job posting against the user's claims and target in the job-hunt data folder. Writes a requirement table with claim citations, deal-breaker checks, red flags, and a strong/maybe/poor verdict. Use when the user asks how well a posting fits, or after saving a promising posting.
---

# Fit check

0. Read `agent-notes/fit-check.md` in the data folder if it exists. Its rules add to this skill and win where they differ.
1. Read the posting file, `profile/target.md`, `profile/gaps.md`, and the claims (`pnpm jh claims --brief`, then `pnpm jh claims --ids ...` for detail).
2. During an application, do not call Jev or `pnpm jh evidence`: it sends claim text to an external service. Use a saved `## Jev draft` if present; otherwise extract the requirements from the posting yourself. Outside application work, run `pnpm jh evidence <posting path>` first. Treat the result as a draft: drop boilerplate rows, add real requirements it missed (6–12 in all), and read the cited claims before you keep them. Do years-of-experience math yourself from role dates; Jev does not count. For an "N+ years" row, count only the years the user's notes or `profile/answers.md` say count toward the bar.
3. For each, set status `meets | partial | needs-evidence | gap` and cite claim IDs. Missing evidence is `needs-evidence`, not `gap`, unless the user's record shows the user lacks it. Example tools are not requirements.
4. Check deal-breakers against the target (`profile/target.md`: location and remote policy, base pay against `salary_floor` and the pay-range rule, full-time, track). Write `dealbreakers:` in the front matter.
5. List `red_flags` from the target that the text shows.
6. Verdict: `strong` when deal-breakers pass and every required row meets, except years-of-experience and user-scale rows; preferred, bonus, and "helps" rows do not count. `maybe` when a required row other than years or scale is partial, needs evidence, or is a gap. `poor` when a deal-breaker fails or the level or domain clearly misses. Write a one-line `fit_why` that names the blocking rows.
7. Replace the `## Fit check <date>` section with the table, and delete the `## Jev draft` section if there is one. Add questions for the user that would close `needs-evidence` rows under `## Questions`.
8. Run `pnpm jh check`.

## Fit score

The code computes a 0–100 fit score from the table (`src/lib/fit-score.ts` in the kit). Do not write a score by hand. It sits beside `fit:` and does not change the verdict.

- Write requirement text so its kind is plain: "N+ years …" for years rows, "at scale" or "millions of users" for user-scale rows, and "(preferred)", "(bonus)", "(nice to have)", or "helps" for optional rows. Every other row counts as required.
- If the text alone gives the wrong kind, start the Requirement cell with a tag: `[req]`, `[pref]`, `[years]`, or `[scale]`. The app hides the tag.
- Check the result with `pnpm jh fit <posting path>`.
