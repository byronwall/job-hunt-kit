# Job Hunt kit: agent guide

Two folders: this kit (code, skills, prompts) and your data folder (Markdown). Run commands from your data folder. Read the data folder's `AGENTS.md` and `agent-notes/` first; they win over this file.

The data folder is a private job-search workspace. Its Markdown files are the only store. The kit's code reads the data folder through `JH_ROOT` (default: the current directory). `pnpm jh ...` works from the data folder.
Agents (Claude Code, Codex) do the thinking: research, fit checks, resume drafts, answers.
The `jh` CLI checks, searches, and exports the files. The web app reads them, and writes only these:
the `status:` line of a posting, company, resume, or review, audit and review checkboxes,
a claim's `- status:` field, the user's answers to a claim's `Open:` questions, a posting's
`## Jev draft` section (Draft with Jev), a posting's `applied:` and `resume:` (Mark applied), and
lines appended to the `## Log` of a posting or company (notes), a `## Log` line for each posting status change,
and review notes on saved application writing in `data/writing-review.md` (the Writing page).

## Setup

- The kit keeps skills in `skills/`. In the kit they are linked as `.agents/skills` and `.claude/skills`. Link them the same way in the data folder.
- `agent-notes/<skill-name>.md` in the data folder holds the user's personal rules for one skill. Prompts use `agent-notes/prompt-<name>.md`. Every kit skill tells the agent to read its note first.
- The data folder's `AGENTS.md` holds the user's personal rules and points to this file for formats, CLI, and app.
- Develop the kit on trunk while it is new. Work in the kit folder on `main`, and commit and push each improvement to `origin/main` as it lands. Do not create a branch, worktree, or PR unless the user asks for one.

## Rules

These are defaults. The data folder's `AGENTS.md` can change them.

- Never send a message, post, or contact anyone. The user sends every message.
- Never click Submit on an application unless the user tells you to in that application's chat ("Submit it"). That word covers one form only; an approval on another form grants nothing. Otherwise the user clicks Submit.
- For a posting the user names, agents may fill that employer's application form: type the user's saved contact details, location, profile links, work authorization and sponsorship answers, pay, screening and voluntary answers, and written answers, and upload that posting's resume and cover letter. The user reviews the repeated answers in chat, then clicks Submit or tells the worker to.
- Create an applicant account on an employer's ATS only when the user allows it. See the `apply-and-log` skill.
- When the data folder has no remote, commit your own changes without asking. Commit only your own files.
- Application workers do not run `pnpm jh verify` or any other TypeSafe Jev call. It sends claim text to api.typesafe.ai. Check resume lines against their cited claims locally.
- Never invent experience. Every resume line and posting answer cites claim IDs.
- Missing evidence does not prove inability. Mark it as a gap, and write a question for the user.
- A tool named as an example in a posting is not a requirement. Judge the capability.
- Keep employer research apart from claims about the user.
- The search is quiet in public. Never publish a post, profile text, or other public content that says the user is looking. A 1:1 message that the user sends may say it only if the user allows it.
- Keep raw downloads in `cache/` (ignored). Keep only reviewed content in tracked folders.

## Layout

```text
profile/target.md            # what the user wants: roles, pay floor, location, deal-breakers, red flags, and the settings below
profile/answers.md           # reusable answers to common posting questions (ANS-NN)
profile/gaps.md              # known gaps and weak areas (GAP-NN)
experience/<context>.md      # one file per role, project group, or education; holds claims
companies/<slug>.md          # one company
postings/<company>/<slug>.md # one posting
research/<date>-<slug>/      # one research run: README.md plus optional sources/*.md
resumes/<date>-<slug>.md     # a drafted resume; lines cite claim IDs
reviews/<date>-<slug>.md     # a review of one or more resumes: screen, honesty, outside, or process
today/<date>.md              # old daily briefs, kept as history; the app no longer shows them
audits/<date>-<slug>.md      # an audit of the user's public presence (LinkedIn, X, a personal site); the app shows it on Audits
audits/assets/               # banner sources and other files an audit drafts
data/feeds.json              # ATS job feeds (Ashby, Greenhouse, Lever, Workday), with optional tags
data/linkedin-network.json   # cache of signed-in LinkedIn searches: 1st- and 2nd-degree people per company
data/resume-length.csv        # the drawn page length of each posting in the resume length test; written only by `jh length`
data/writing-review.md       # the user's review notes on saved application writing (Writing page)
cache/                       # raw feed JSON and fetched pages (ignored by git)
agent-notes/<skill>.md       # the user's personal rules for one skill (prompts: prompt-<name>.md)
AGENTS.md                    # the user's personal rules; points to this file
```

Slugs are lowercase, words joined by `-`. Dates are `YYYY-MM-DD`.

## Experience files and claims

A claim is one piece of work the user can prove. It is the unit that resumes and answers cite.

```markdown
---
id: acme
kind: role            # role | project | education
org: Acme Corp
title: Full Stack Engineer
start: 2025-04
end: present          # YYYY-MM or present
location: Remote
summary: One line on the role.
---

## Claims

### ACME-01 · Model inspector in SolidJS
- status: confirmed       # confirmed | draft | needs-detail | retired
- skills: solidjs, typescript, d3, data-viz
- themes: ai-interfaces, semantic-models
- source: user interview, 2026-09-09
- metric: Used by the internal field team on customer onboarding
- basis: the user's direct account; no usage telemetry
- limits: Did not write the query parser or compiler

Paragraph account: situation, what the user did, how, and the result. Keep estimates and ownership limits.

Resume lines:
- Built SolidJS inspectors that turn models into compact, accurate visualizations.

Open:
- What changed for the field team after release?
```

- The claim heading is `### <ID> · <title>`. IDs are `<PREFIX>-NN`, unique across the repo.
- Use the prefix of the context (for example `ACME`, `PROJ`, `EDU`).
- The bullet list right after the heading holds fields. `skills` and `themes` are comma lists.
- `Resume lines:`, `Open:`, and `Avoid:` are optional lists. The first resume line is the preferred one. `Avoid:` holds wording a review rejected, as `- "phrase" — reason (source, date)`; `pnpm jh check` warns when a draft resume line that cites the claim uses it. ANS and GAP blocks can hold an `Avoid:` list too; it applies to every line of a draft.
- The app writes the user's answer as an indented line under the question: `  - answer: ...`. Fold each answer into the claim (account, fields, resume lines), then delete the question and its answer line.
- When a fact changes, edit the claim. Add `- supersedes: ACME-12` only when you merge two claims.

## Target, answers, and gaps

`profile/target.md` front matter is the fit filter: `roles`, `salary_floor`, `location`, `dealbreakers`, `red_flags`, `prefer`.
Its `resume_projects` puts every PROJ claim in one tier: `featured`, `optional`, or `hidden`. Featured projects lead every resume unless a posting gives a real reason. `jh check` fails a resume that cites a hidden project and warns on a PROJ claim with no tier.
`resume_length` is `1` (the default), `2`, or `random` (see "Resume length test"). Optional `resume_length_goal` is the number of applications per length, with their 28 days passed, at which to decide.
Three more keys hold personal settings:

```yaml
triage:                       # the candidate text and home area for Jev triage questions
  about: "Senior full-stack engineer with 8 years in data-heavy web apps."
  works_from: "remote from the home area"
  home_city: Springfield
  home_state: Illinois
resume_links:                 # links that resume-pdf adds to each resume
  linkedin: https://www.linkedin.com/in/example/
  projects: { Project Name: https://example.com/project }
people_url: https://contacts.example.com/people/   # URL prefix of the user's contacts system
```

`profile/answers.md` and `profile/gaps.md` use the same `### <ID> · <title>` blocks as claims, with `ANS-NN` and `GAP-NN` IDs.

## Companies

```markdown
---
name: Northwind Analytics
website: https://example.com/northwind
fit: strong          # strong | maybe | poor | unknown
status: watch        # watch | pursue | dropped
why: Reporting product with a dedicated charts team.
concerns: [on-call culture]
remote: remote-us    # remote-us | remote-global | hybrid | onsite | unknown
stage: private, late stage
size: 1000-5000
ats: greenhouse:northwind
linkedin: 1234567      # optional: LinkedIn company id (currentCompany in people search); jh team clues uses it
tags: [reporting, data-viz]
updated: 2026-11-11
---
Notes, sources, people to ask (as links into the user's contacts system).
```

`facts:` is an optional last key in a company's front matter, filled from public sources (company site, press releases, Wikipedia, funding news). Amounts are plain USD numbers. Omit what you cannot source; `sources` is required when `facts` exists. The app shows it as the company profile and as chips in the Companies list.

```yaml
facts:
  founded: 2019
  hq: San Francisco, CA
  ceo: Jane Doe
  employees: 450
  funding: 203000000          # total raised
  last_round: { stage: Series C, amount: 82000000, date: 2025-06 }
  valuation: { amount: 1250000000, date: 2025-06 }   # market cap for public companies
  investors: [Accel, Sequoia Capital]
  ticker: NASDAQ:DDOG
  revenue: { amount: 2680000000, year: 2024 }
  sources: [https://...]
  as_of: 2026-11-12
```

### People to ask

People live in the user's contacts system (`people_url` in `profile/target.md`). A company file keeps only its routes into that company, in a `## People to ask` section at the end of the body. Agents write it; the app reads it.

```markdown
## People to ask

Source: [contact list](https://contacts.example.com/docs/...) · [research process](../research/<run>/README.md)

- [Alex Chen](<people_url><id>)
  - route: snapshot        # current | former | snapshot | connector | none
  - job: Member of Design Staff · LinkedIn export, 2026-07-25
  - relationship: Longtime friend · the user, 2026-11-14
  - checked: 2026-11-14
  - next: Confirm the current role, then match an eligible posting.
  - note: optional limit, such as "may not know the user is looking"
- No known route
  - route: none
  - job: No company-name match in the LinkedIn export of 2026-07-25.
  - checked: 2026-11-14
  - next: Check People career history for former employees and connectors.
```

- `snapshot` means only an old export lists the job. `current` needs a dated source after that; a signed-in LinkedIn search counts. `connector` is someone who can introduce the user, such as the mutual connection LinkedIn names for 2nd-degree people at the company.
- Live LinkedIn searches are the source of who works where. The `connections` skill caches them in `data/linkedin-network.json`; the contacts system keeps relationship facts.
- Keep relationship evidence apart from job evidence. Shared employers do not prove people know each other.
- A `current` or `connector` route moves a maybe-fit company up in the app's lists. It never changes `fit:`.
- Never write "contacted" or "replied" from research. Only a real message makes that true.

### Hiring teams

People on the other side of a posting: the likely hiring manager, the recruiter, and the team. This is employer research, apart from `## People to ask` (whom the user knows). The `hiring-team` skill writes it; the app shows it as the posting's "Hiring team" row.

```markdown
## Hiring teams

### GRC
- postings: senior-ii-fullstack-software-engineer-grc
- org: Engineering › GRC · posting text, 2026-11-15
- checked: 2026-11-15
- searched: posting, LinkedIn people search (signed in), blog
- gap: No team members found.

- [Pat Morgan](https://www.linkedin.com/in/example-pat-morgan/) · Senior Engineering Manager
  - role: hiring-manager     # hiring-manager | recruiter | skip-level | team-member | partner | insider
  - confidence: likely       # confirmed | likely | possible | guess
  - evidence: LinkedIn people search, signed in, 2026-11-15: Sr EM since 2025-09, core GRC
  - reach: https://www.linkedin.com/in/example-pat-morgan/
  - link: none
  - hook: optional talk, post, or repo to open with

### All teams
- checked: 2026-11-15
(recruiters, VPs, and insiders who apply to every posting at the company)
```

- `postings:` is the only link between a posting and its team. Each slug sits in one team. `### All teams` has no `postings:`.
- `role`, `confidence`, and `evidence` are required for each person. `reach` holds public profile URLs only; `jh check` rejects emails and phone numbers.
- Cold candidates live here. Create a contacts record only after the user reaches out.
- Agents never message, follow, or connect with anyone.

## Postings

```markdown
---
title: Senior Product Engineer, Reporting
company: northwind-analytics
url: https://example.com/northwind/jobs/1234
source: greenhouse
found: 2026-11-11
status: new          # new | shortlist | applied | talking | interviewing | offer | rejected | ghosted | dropped | closed
fit: strong          # strong | maybe | poor | unchecked
fit_why: One line.
dealbreakers: { remote: yes, salary: unknown, fulltime: yes }   # yes | no | unknown
red_flags: [on-call rotation]
comp: $150K-$200K
location: Remote (US)
tags: [data-viz, react]
research: [2026-11-11-dataviz-cybersecurity]
---

## Fit check 2026-11-11

| Requirement | Status | Claims | Note |
| --- | --- | --- | --- |
| 5+ years building data visualization UIs | meets | ACME-01, ACME-02 | |
| Experience with Go | gap | | GAP-03 |

## Posting text

The full posting text, as fetched.
```

- Status values in the fit table: `meets | partial | needs-evidence | gap`.
- `comp:` holds only pay the employer published. When none is published, put an estimate in `comp_est:` as `"$X–$Y base · <confidence> · <source>"`. `jh triage` reads pay in code: `comp:` first, then dollar ranges in the posting text (`textPayRange` in `src/lib/measures.ts`), never `comp_est:`. Jev only answers whether pay is stated. The range goes in the `jev:` block, so `--backtest` re-bands pay when the floor changes.
- `## Jev draft <date>` is the quick pass: the same table, written by `pnpm jh evidence --write` from Jev's
  claim matching. The app shows it as hatched bars marked "full check needed". A full `## Fit check`
  replaces it: the fit-check skill deletes the draft section when it writes the check.
- `fit: poor` needs a `fit_why` that names the reason (deal-breaker, red flag, or level).
- The code computes a weighted fit score (0–100) from the fit table. It sits beside `fit:` and never changes it. Agents never write a score into a file.
  - A row earns its kind weight times its status share. Kind weights: required 3, preferred 1, years 1, scale 1. Status shares: meets 1, partial 0.5, needs-evidence 0.25, gap 0.
  - The kind comes from the requirement text: "preferred", "bonus", "nice to have", "helps", or "a plus" make a preferred row; "N+ years" or "years" a years row; "at scale", "large-scale", or "millions of" a scale row. All other rows are required. Start the Requirement cell with `[req]`, `[pref]`, `[years]`, or `[scale]` to set the kind by hand.
  - A deal-breaker set to `no` sorts the posting below every other score. A score from a `## Jev draft` table shows muted, as a draft.
  - All weights and the kind rules live in `src/lib/fit-score.ts`. Change them there only.

### Resume length test

`resume_length: random` in `profile/target.md` turns on a randomized test of one-page against two-page resumes. The code is in `src/lib/resume-length.ts`.

- **Draw:** `pnpm jh length <posting>` draws once per posting, before its resume is drafted, and appends a row to `data/resume-length.csv`. Each block of 4 draws holds two of each length. A posting that is already applied cannot draw, and neither can a second file for the same job URL under another company slug.
- **Length on the resume:** `pages: 2` in the resume's front matter (no key means 1). The layout gate, `jh check`, and `jh qa` report a resume or PDF that does not match the draw.
- **Primary outcome:** a positive response is the first `Talking`, `Interviewing`, or `Offer` line in the posting's `## Log`, at most 28 days after `applied:`. A later rejection does not remove it. A receipt, or a next step sent to every applicant (`jh log`), does not count.
- **Secondary outcomes:** rejections in the window, and median days to a positive response and to a rejection.
- **Who is compared:** every sent application with a draw whose 28 days have passed, in the arm it drew, even when the PDF had the other length. Applications with no draw (older ones) are never compared. A form that takes only a link to the public resume is left out too: put `generic: true` in the front matter of that resume record.
- **Reading it:** the test compares the two formats as a whole: length, extra evidence, and section order. Positive responses are rare, so `jh length` prints how many applications each arm needs. Decide on the final count, not on an early p-value. The Stats page shows the same numbers in its "Resume length" section; both read `lengthTest()`.
- **Check:** `node scripts/check-length.ts` tests the draw, the export, and the statistics on a throwaway folder. Run it after a change to this code.

### Applications and notes

For application batches, use the [batch orchestrator instructions](docs/prompts/apply-orchestrator.md). Keep the target number of workers running while eligible postings remain (the prompt sets the default). A form waiting for the user frees a slot immediately. Keep its chat open until the worker finishes, then archive it.

Steps an employer asks for after an application (an assessment, an ATS account, self-identification, an EEO survey) go in the data folder's `docs/prompts/application-follow-ups.md` (start from the kit's template) as `- [ ] user` or `- [ ] worker` items. A batch kickoff lists every open item and adds those employers to its authorization line. The orchestrator reads the file at startup.

Agents fill in applications with the `apply-and-log` skill and stop before Submit. The user submits, or tells the agent to submit that one form. Write every application record through `pnpm jh` (`apply`, `answer`, `status`, `log`, `reach`, `interview`), never by hand. The app and the CLI use the same writers in `src/lib/server.ts`.

A second application at a company is allowed only when the data folder's `AGENTS.md` says so. The usual rule: a wait since the most recent application there, a different requisition, and the employer's `## Application limits` still apply. A batch picks new companies first.

`profile/answers.md` is the store of vetted application facts and answers: contact details, authorization and location, pay, years. Read it before asking the user. Save any new fact the user gives during an application there, with `status: confirmed`, so the user gives it once.

The upload copy of a resume is `resumes/applications/<First>-<Last>_<Company>_<Role-Title>_Resume_<YYYY-MM-DD>.pdf`, committed. `jh apply --pdf` links it from the Applied log line. A cover letter is typed into the form's text field and saved as an answer, not made as a PDF.

A logged application waits for review while it has no `qa:` date. `pnpm jh qa` lists the queue with mechanical checks. The `review-applications` skill reads each one and records `qa: <date>` with `pnpm jh qa <posting> --pass`.

When the user applies, the posting gets `status: applied`, `applied: YYYY-MM-DD`, `resume:` (the path of the resume sent), and `via:` (the ATS or route). `pnpm jh apply` and the app's Mark applied form write these and a log line. Later stages are `talking`, `interviewing`, `offer`, `rejected`, and `ghosted` (no reply after about 28 days; set only when the user agrees). Each status change writes a `## Log` line with its reason, so the log is the posting's status history. `pnpm jh applied` lists the pipeline with days since the last event.

`## Application answers` holds every question an application asked and the exact text entered, one block each. `source` cites the ANS or claim IDs. Write it with `pnpm jh answer` (`--file` takes a JSON list).

```markdown
## Application answers

### 2026-11-30 · Why are you interested in Acme?
- source: ANS-05, ACME-01

The exact text entered, as many lines as it had.
```

`## Outreach` holds each person the user contacts about a posting: one block per person, with dated events (`drafted`, `sent`, `replied`, `note`) and the message as `  > ` lines. `next:` is the date to check for a reply. Write it with `pnpm jh reach`. Sent and replied events also add a `## Log` line. The `follow-up` skill drafts the messages; the user sends them.

```markdown
## Outreach

### Jane Doe · Engineering Manager
- url: https://www.linkedin.com/in/janedoe
- next: 2026-12-07
- 2026-11-30 · drafted · linkedin
  > Hi Jane, I applied for the Staff Engineer role...
- 2026-12-01 · sent · linkedin
```

`## Interviews` holds each interview round: one `### <date> · <round>` block, oldest first, just above `## Log`. The app's home page shows the next round and every live application from it. Write it with `pnpm jh interview`; the same date and round update the block in place. The status change that booked the round already logs, so `--log` is optional.

```markdown
## Interviews

### 2026-12-15 · Tech lead interview
- when: 2026-12-15 15:30-16:00 ET
- format: Google Meet
- with:
  - [Jane Doe](https://www.linkedin.com/in/janedoe/) · Engineering Manager
  - Sam Lee · Recruiter
- prep: 2026-12-14-interview-acme-tech-lead
- practice:
  - research/2026-12-14-interview-acme-tech-lead/sources/practice-2026-12-14.md · Stories ran long; cut the setup
- outcome: Passed; onsite next
```

- `when`: the date, the start and end in 24-hour time, and the zone (`ET`, `PT`). A self-scheduled screen with no time is the date alone.
- `with`: one line per interviewer: name, then role. Link a name only to a public LinkedIn profile already found; never guess a URL. The app shows a LinkedIn people search for a name with no link.
- `prep`: the slug of the `interview-prep` research run. `practice`: one line per practice transcript in that run's `sources/`, with a one-line verdict.
- `outcome`: blank until the round is over. A round on or after today with no outcome is upcoming; a past one with no outcome shows "outcome not recorded".

The `reconcile-email` skill reads the user's Gmail in Chrome, matches each application email to a posting, runs `pnpm jh status`, records a booked interview with `pnpm jh interview`, and archives the email.

`## Log` is the last section of a posting or company: one dated line per event, oldest first.

```markdown
## Log

- 2026-11-18 · Applied with resumes/2026-12-01-northwind-reporting.md — Greenhouse
- 2026-11-21 · Recruiter screen booked for Dec 2 with Jane (recruiter)
```

- A note about one posting goes on the posting. A note about the company (a contact, a referral, a culture signal) goes on the company. The company pane shows both.
- Only real events go in the log. Research findings go in the body or `## Hiring teams`.

## Research runs

A research run answers one request such as "research data viz jobs in cyber security".

```markdown
---
topic: Data viz roles in cybersecurity
query: research data viz related jobs in cyber security
date: 2026-11-11
agent: claude
status: done         # running | done
---
## Summary
## Method
## Findings
```

- Write each company and posting the run finds to `companies/` and `postings/`, and list the run's slug in their `research:` field.
- Put articles, threads, and notes in `research/<run>/sources/<slug>.md` with `url`, `title`, `kind` front matter.
- Aim for breadth: a run should leave a large, searchable corpus for the user to review.

## Resumes

`resumes/<date>-<slug>.md` front matter: `target` (posting path), `date`, `claims` (list of IDs used),
`status` (`draft | final | retired`), `angle` (the positioning, a few words), and `base` (the earlier resume it started from).
Each bullet ends with its citations, for example `... in SolidJS. [ACME-01]`.

- A resume is "sent" when a posting's `resume:` names it. Do not store that on the resume.
- Start a new resume from the closest earlier one: `pnpm jh resumes near <posting>` (see the `draft-resume` skill).

## Reviews

A review is one reviewer's read of one or more resumes. The `resume-eval` skill writes them.

```markdown
---
title: Blind screen · Northwind Reporting
date: 2026-11-17
type: screen          # screen | honesty | outside | process
reviewer: Opus subagent, blind hiring manager
resumes: [resumes/2026-12-01-northwind-reporting.md]
score: 7              # optional: the reviewer's 1–10 screen score
verdict: Phone screen yes (lean)
status: open          # open | done
summary: One line.
---
## Summary
## Fix in resume        # - [ ] items, each sorted by where its fix belongs
## Fix in claims
## Weaknesses           # cite GAP-NN
## Questions for the user  # cite the claim ID
## Process
## Findings             # the reviewer's evidence
```

- Every `- [ ]` line is a checkbox in the app. Folding an item moves its lesson to a durable place: the claim, `profile/gaps.md`, a claim's `Open:` question, or the `draft-resume` skill. Then check it.
- Keep raw reviewer output in `## Findings`. Never keep a review only in `tmp/`.

## Today brief

Earlier daily briefs live in `today/<YYYY-MM-DD>.md`. They stay as history. The app no longer shows them: its home page is the pipeline (see App). Ask the user before writing a new brief. The format, for reference:

```markdown
---
agent_ran: 7:05 AM
new_postings: 23
strong: 4
filtered: 19
---

## Do today

- [ ] Apply: Example Co Full Stack Engineer — resume drafted; closes Friday

## Questions

- Have you been on call at Acme? (GAP-01)
  - answer: (the app writes the user's answer here)

## Filtered out

- Example Co · Forward Deployed Engineer — onsite Denver
```

Text after ` — ` is the reason. Read answers back into claims, gaps, the target, or a company's People to ask route, then remove them from tomorrow's brief. A people question goes in only after research could not answer it (see the `connections` skill).

## Audits

An audit reviews one public surface (a profile, a site) and lists what to change. Everything the user should act on goes here, so the app shows it.

```markdown
---
title: LinkedIn profile
subject: linkedin     # linkedin | x | site | other
url: https://www.linkedin.com/in/example/
date: 2026-11-16
status: open          # open | done
summary: One line.
---
## Summary
## Decisions          # - [ ] items that wait on the user's choice
## Actions            # - [ ] items in the order to do them
## Drafts             # copy-ready text
## Findings by page   # evidence
```

- Every `- [ ]` line is a checkbox in the app, grouped by its `## ` section. The app writes `- [x]` back.
- Cite claim IDs in drafts, as in resumes. Keep the quiet-search rule: no "open to work" text.
- `docs/prompts/site-audit.md` is the prompt for an outside agent to audit the user's site. Fold its report into an audit file.
- `docs/prompts/work-evidence.md` gets facts about a role from the user's work GitHub. The prompt runs on the work computer; the user cleans its report and the agent folds it into that role's experience file. The app's Claims page (pick a role, then Ask your work GitHub) and `pnpm jh work-prompt <role>` build the prompt from the role's open questions.

## App

`pnpm dev` serves the viewer (set the port in your launch config). It reads files on each request and refreshes when the window regains focus.
The home page (Pipeline) is read-only: the next interview with its interviewers and prep, the live applications (offer, interviewing, talking) with their rounds, people, and links, and the applications awaiting a reply. Its nav badge counts upcoming interview rounds. Above them, Next steps lists what the folder needs next, each with an Ask button that hands the prompt to an agent. The agent does the work in chat.
The Writing page (`/writing`) compares the answers saved across applications: every `## Application answers` and `## Answer drafts` block in a scope (the newest record date, all dates, a date range, or a pasted list of posting paths), one row per block. A line above the list says how many blocks that pass the filters are on other dates. It defaults to letters, email bodies, written answers, and blocks the rules in `src/lib/writing.ts` cannot place; routine fields (contact, pay, eligibility, self-identification, files) show under All answers with their text hidden until clicked. The user marks each block Keep, Revise next time, or Check facts, with a reason and proposed wording. Notes go to `data/writing-review.md`, keyed by posting path, section, date, the question's occurrence, and a fingerprint of the question, text, and source. A note whose block changed stays in the file as stale and is never moved to another block. Handoff copies only the notes the user picks, without answer text unless asked and never routine fields. The page writes nothing else. `node scripts/check-writing.ts` checks the reader and the note file on throwaway records.

The Filter menu groups the list by similar questions, similar answers, or the same opening words. Similar groups come from a local embedding model, `Xenova/bge-small-en-v1.5`, run on the app's server by transformers.js (`src/lib/embed.ts`); the writing never leaves the machine. The model downloads once into `node_modules` (about 34 MB). Vectors are cached in `~/.cache/job-hunt-kit/` by a hash of each text, outside both repositories, so the first grouping of new text embeds about 50 answers a second and later ones are instant. Questions group by meaning alone; answers must also share specific words (TF-IDF), since the model rates most cover letters as close. Clicking a group head shows every answer in the group together, lists the sentences repeated word for word, and tints them in the text.
The Stats page (`/stats`) is read-only and fits one screen: the whole search in numbers (funnel, replies, applications and postings by day, stages by fit, pay, routes, the resume length test), computed in the browser from the same index (the test's numbers come from the server, in `lengthTest`). A count links to the Postings list only where that list shows the same count. The icon left of the title copies the page as a PNG (`src/lib/png.ts`).
The postings list sorts by fit score (the Score column), and the posting pane shows it as the "Fit score" row, with each row's points in its popover. The posting pane's fit breakdown uses one row per signal, the most useful parts inline, full detail in a popover on click. Keep new signals in that pattern.
Every popover, dropdown, menu, and hover card uses `src/components/Popover.tsx`. It draws in the browser's top layer, so a pane's `overflow` or `z-index` cannot hide it; never position one by hand. Mount it while open, give it `onClose`, and set its look and `--pop-*` values on its class. `pnpm typecheck` fails on a hand-built one (`scripts/check-popovers.ts`). Native `title` tooltips and `<select>` need nothing.
The user triages in the app: Shortlist and Drop set a posting's `status:`, ask for an optional one-line reason, and save it as `status_why:` with a `## Log` line. `jh triage --backtest` prints that reason next to each posting where Jev disagrees with the user. Treat `shortlist` as a request for a fit check, a resume draft, a `connections` refresh of its company when it has no checked route, and a `hiring-team` map when the posting has no team, and never move a posting the user dropped back to `new`.

## CLI

```bash
pnpm jh check                      # validate every file and every claim citation
pnpm jh work-prompt <role>         # the prompt to run on the work computer for a role's open questions
pnpm jh claims --skill d3          # print claims for a resume or answer (filters: --skill --theme --status --ids)
pnpm jh search "graph ui"          # ranked search across all Markdown
pnpm jh feeds pull [--budget 3000] [--all | --company a,b | --tag security]   # refresh cache/feeds: the boards most likely to hold a new role, each at least every 14 days; Greenhouse 3 at a time
pnpm jh feeds plan [--budget 3000] [--write]   # print tonight's pull plan and request count; --write rebuilds cache/feed-state.json from cache/feeds/
pnpm jh feeds scan frontend "full stack" --any --tag security --us --remote [--days 5]   # search cached postings; --days keeps roles first published in the last N days
pnpm jh feeds scan frontend "full stack" --any --tag security --fit   # apply target location, pay, and level (Jev when TYPESAFE_API_KEY is in .env)
pnpm jh feeds probe <slug...>      # find which ATS (Ashby, Greenhouse, Lever) a company uses
pnpm jh feeds add "Name" <slug|workday-url> [--tag t] [--if-hiring]   # save a feed, then pull it; --if-hiring skips a board with no US or remote software role
pnpm jh posting add <url> [--research <run>]   # fetch an Ashby, Greenhouse, Lever, or Workday posting
pnpm jh poor                       # list poor-fit companies and postings with reasons
pnpm jh fit [--sort score|fit] [--status new,shortlist] [--drafts]   # weighted fit scores, best first; --drafts adds Jev draft scores
pnpm jh fit <posting.md>           # one posting's rows with kind, status, and points
pnpm jh team clues <posting.md>    # hiring clues, team blocks, and LinkedIn and web search links for the hiring-team skill
pnpm jh triage [--research <run>] [--write]   # re-judge saved postings with Jev; --write updates fit fields where no fit check exists and the fit is unchecked or triage wrote it (`fit_by: jev-*`); a hand-set fit has no `fit_by`
pnpm jh triage --eval              # check the Jev questions against data/jev-canaries.json after any wording change
pnpm jh triage --backtest          # re-run decide() on saved Jev answers vs fit checks, the user's drops and canaries; no Jev calls
pnpm jh triage --labelled [--write]  # re-ask Jev only for postings the backtest can score; try new questions here first
pnpm jh evidence <posting.md> [--write]   # Jev quick-pass fit table; --write saves it as ## Jev draft
pnpm jh evidence --all --write     # quick pass for every posting with no fit check (--research <run> for one run, --force to redo)
pnpm jh verify [resume.md]         # check resume lines against their cited claims; no path checks every resume and claim line
pnpm jh resumes [--posting p.md]   # list resumes with base, sent, and review scores
pnpm jh resumes near <posting.md>  # rank earlier resumes as a starting point for a posting
node scripts/resume-pdf.ts <resume.md>   # render a resume to tmp/ HTML, PDF, and PNG; prints pages and how full each is
pnpm jh length <posting.md>        # the page length for a posting's resume; with `resume_length: random`, one saved draw
pnpm jh length [--csv [path]]      # the resume length test: responses by drawn length; --csv writes one row per draw (tmp/resume-length.csv)
pnpm jh apply <posting.md> --resume resumes/x.md --pdf resumes/applications/x.pdf [--via Greenhouse] [--note "..."] [--date]   # record an application
pnpm jh codex <posting.md> [--print]   # open a Codex apply-and-log thread in the ChatGPT desktop app; press Enter there
pnpm jh qa [posting.md] [--pass [--note "..."]]   # applications waiting for review, with mechanical checks; --pass records qa: <date>
pnpm jh answer <posting.md> --q "question" --a "text sent" [--source ANS-05] | --file answers.json   # save application answers
pnpm jh status <posting.md> <stage> [--why "reason"] [--date]   # change the stage and log it
pnpm jh log <posting.md> "text" [--date]   # add a dated line to ## Log
pnpm jh reach <posting.md> <drafted|sent|replied|note> --name "Jane Doe" [--role] [--url] [--channel linkedin] [--text] [--next YYYY-MM-DD]
pnpm jh interview <posting.md> --date YYYY-MM-DD --round "Recruiter screen" [--when "YYYY-MM-DD 15:30-16:00 ET"] [--format "Google Meet"] [--with "Name · role · https://www.linkedin.com/in/x/"]... [--prep <run>] [--practice "research/<run>/sources/practice-<date>.md · verdict"]... [--outcome "..."] [--log]   # add or update one interview round
pnpm jh applied [words...] [--all]  # the pipeline: stage, days since the last event, follow-ups due; words match company and title
pnpm jh batch [--n 40] [--date] [--all] [--paths]   # next batch's pool: one posting per eligible company, live state, pay; skips data/batch-skip.txt
```

Run `pnpm jh check` after every edit.

Jev questions and the truth table that turns answers into a fit call live in `src/lib/jev-rules.ts`; claim matching (evidence, verify) lives in `src/lib/jev-evidence.ts`, with its thresholds from `scripts/eval-evidence.ts`. Use the `typesafe-ai` skill before changing them. After a change to a question, bump `VERSION` and run `pnpm jh triage --eval`. `VERSION` keys the saved and cached Jev answers, so a bump re-asks Jev for every posting. After a change to `decide()` only, keep `VERSION`, run `pnpm jh triage --backtest`, and compare the agreement counts with the last run.

`decide()` also reads the posting title and the company's `big-tech` tag (the "Level at big tech" bullet in `profile/target.md`, if the user sets one). At big tech, a Staff, Principal, Lead, Distinguished, Fellow, or Architect title is a level miss (near-miss, poor). A mid-level title there (II, III, L4, E4) is in target, and the pay floor still applies.

## Skills

Agent workflows live in the kit's `skills/` (linked as `.agents/skills` and `.claude/skills`; the data folder links them the same way). Each skill reads `agent-notes/<skill-name>.md` first:
`research-run`, `fit-check`, `draft-resume`, `resume-eval`, `answer-question`, `evidence-interview`, `connections`, `hiring-team`, `interview-prep`, `apply-and-log`, `review-applications`, `reconcile-email`, `follow-up`, `batch-queue` (builds the next batch's queue and orchestrator kickoff), `setup` (fills in a new data folder from a resume), `next` (runs `pnpm jh next` and starts the first step).

`pnpm jh next` and the app's home page show the same next steps, from `nextSteps()` in `src/lib/prompts.ts`. Every prompt the app hands out lives there too, including `workEvidence()`, the work-GitHub prompt. The app's Ask buttons (`src/components/AskAgent.tsx`) open Claude Code (`claude-cli://open`) or Codex (`codex://threads/new`) in the data folder with the prompt filled in, or copy it.

## Landing page

`site/` holds the GitHub Pages site (https://byronwall.github.io/job-hunt-kit/) and its live demo: this app, built as static files on the fictional `example/` folder. `node site/scripts/build.ts` builds `site/dist`; `site/README.md` covers capture, check and deploy. After a UI change, reshoot the screenshots there.
