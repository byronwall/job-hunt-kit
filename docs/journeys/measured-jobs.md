# Job Hunt kit jobs, measured

These are jobs that people do in Job Hunt kit, tried in the running app by agents. The agents saw only screenshots: no code, no page structure. Code checked the result, not the agent. The steps, the odds and the files behind each screen are in [measured-jobs.yaml](measured-jobs.yaml).

Runs: December 2026, at commit `6f4cbe83`, on the fictional example search, in a 1280 by 800 window.

| Job | Odds given first | Done, new to the app | Done, told what exists | Actions (new / told) |
| --- | --- | --- | --- | --- |
| Find the best-paid job of all and why it was passed on | 22% | 0 of 3 | 0 of 3 | 5 / 4–5 |
| Find what stands behind a resume line | 59% | 3 of 3 | 3 of 3 | 6–7 / 7–8 |
| Record that an application went out | 62% | 3 of 3 | 3 of 3 | 8 / 8 |

- **Odds given first** is srcly's estimate of one clean try, written from the code before the app was opened.
- **New to the app** means that the agent got only the job. **Told what exists** means that it also knew the feature exists, but not where.
- Each column is three runs of one model. Read a count as a sign, not a rate. An agent is also more patient than a person: a job done in 30 actions is a job many people would drop.

## What happened

### Find the best-paid job of all and why it was passed on

> Which saved job pays the most, whatever came of it, and why did I not go for it?

All six runs were sure and wrong. They opened All, which reads "All 24" but leaves out four poor fits, and named Saltbox Retail at $220K. The answer is Tidewater Logistics at $250K. No run touched the Poor toggle.

**Next change:** Make All mean all, or say "4 poor fits hidden" beside the count.

### Find what stands behind a resume line

> What is this number based on, and which part of the work was not mine?

Every run clicked the resume line or its [ACME-03] code first, and then the "5 claims" tab. Neither led to the claim. They then found it by name on Claims.

**Next change:** Make the claim code a link to its claim.

### Record that an application went out

> Can I log the day I sent it and the resume that went with it?

Every run used the All tab, not Shortlist, and corrected the date. The label "applied here 14d ago" on a posting nobody had applied to made several runs doubt they had the right one.

**Next change:** Say "applied to this company" on that label.

## Keep this current

Run `srcly journeys check . --map docs/journeys/measured-jobs.yaml` after a change to one of these screens. When a fix lands, run the job again and replace its row. The harness and the full set of jobs are in srcly's [`eval/journeys`](https://github.com/byronwall/srcly/tree/main/eval/journeys), under `apps/job-hunt-kit`.
