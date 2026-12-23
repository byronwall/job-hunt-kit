---
name: draft-resume
description: Draft a one-page or two-page resume for a target posting from the user's claims in the job-hunt data folder. Every bullet cites claim IDs. Use when the user asks for a resume, a tailored resume, or resume context for a posting.
---

# Draft resume

## Step 0. Read the user's notes

Read `agent-notes/draft-resume.md` in the data folder if it exists. Its rules add to this skill and win where they differ.

## Step 0b. Get the page length

Run `pnpm jh length <posting path>` before you draft or revise. It prints `pages: 1` or `pages: 2`. With `resume_length: random` in `profile/target.md`, it draws the length once and saves it in `data/resume-length.csv`. The user compares response rates by that length, so:

- Use the length it prints, even when the other one looks better for the posting. Never edit or delete a row to get another draw.
- Run it only when you are ready to draft: after the eligibility checks, and not for a form that takes the public generic resume.
- For 2 pages, put `pages: 2` in the resume's front matter and follow "Two pages" in step 3. For 1 page, leave `pages` out.
- A base of the other length is fine. Cut or extend it to the length you got, and fix `pages` and the section order.

## Step 1. Start from an earlier resume

Earlier resumes carry fixes from their reviews. Start from the best one, not from a blank page.

- `pnpm jh resumes near <posting path>` ranks saved resumes by shared claims with the posting's fit check. It also lists resumes that already target this posting.
- A resume for this posting exists: revise it in place, or write a new file only for a new angle.
- Else take the top one as the base when it shares most of the fit check's claims. Read its open review items (`reviews/*.md` that list it in `resumes:`): an open **Fix in claims** item means that claim's wording is still suspect.
- Copy the base, then re-run the steps below on it. The base gives structure and wording that passed review. The new posting's fit check still decides the content: reorder, cut, and add for it.
- The claims win over the base. A base carries wording from the day it was written. For each bullet you keep, compare it with the claim's current `Resume lines` (the first line is the preferred one) and its `Avoid:` list. When they differ, take the claim's wording.
- Set `base:` to the base resume's path. With no good base, leave it out and draft from claims.

Read these inputs:

- The posting text and its full `## Fit check` table. If the table is missing, empty, or only a `## Jev draft` exists, run the `fit-check` skill first. During an application, assess the saved draft or posting against local claims without calling Jev.
- `profile/target.md` and `profile/gaps.md`.
- The claims: `pnpm jh claims --brief` lists all of them. Load the full text of the ones you may use with `pnpm jh claims --ids A-01,B-02,...`. Start from the fit check's Claims column, then add any claim whose title fits the posting.

## Step 2. Map coverage before you write

Write a short list: each fit-check row → the claim and the planned line that carries it. A row that only one claim covers must keep that claim. When you cut for space, re-check the map: no row may lose its last confirmed claim. A row that drops from two or more claims to one goes in `## Omitted` with the claim it lost. If the posting stresses an ask the fit check has no row for (such as recruiting), add it to the map as a row. Rank the rows by how much the posting text stresses them (listed first, repeated, or in the title). The top 3 must show in the summary or the first bullets of a role. If a top row has no evidence, do not stretch a claim to cover it: name it in `## Questions`.

## Step 3. Write `resumes/<YYYY-MM-DD>-<company>-<role-slug>.md`

Name the file from the posting's company and 3–5 key words of its title (`2026-12-01-northwind-reporting.md`). Front matter: `target` (posting path), `date`, `claims` (exactly the IDs the body cites; `pnpm jh check` fails otherwise), `status: draft`, `angle` (a few words on the positioning, such as `design systems` or `AI tooling`; the app shows it), and `base` when step 1 found one. The user sets `final` or `retired` in the app. Variants for one posting are separate files with different `angle` values; retire the ones the user does not pick.

Layout, in this order:

```markdown
# <Full name>

<City, ST> · [email] · [phone] · <site> · <profile links>

<Summary: 2 lines. Say what the bullets cannot: the kind of product and users, how the user works, the posting's top ask. Do not repeat a bullet. Use no level word (Senior, Staff) that the user's current title does not carry.> [IDs]

## Experience

### <Employer> — <Title> (<Location>) | <Start> – Present
### <Employer> — <Title> | <Start> – <End>
(one heading per role, newest first; an older or part-software role gets a description line with citations)

## Selected projects
## Skills
## Education
## Omitted
## Questions
```

- Keep `[email]` and `[phone]` as placeholders. The user fills them before sending.
- Take titles and dates from the experience file front matter. The renderer puts the text after `|` on the right. Never change a title or add a suffix to it.
- Keep one `## Experience` section in date order.
- Bullets per role: the current role gets the most (4–6). A middle role gets 3–5. An older role, or one that was only partly software, gets a description line plus 1–2 bullets.
- Projects: `resume_projects` in `profile/target.md` sets each project's tier: `featured`, `optional`, or `hidden`. List the featured projects first unless the user says otherwise for a posting. Put the one that fits the posting first. Give each 1–2 lines with its link.
  - Every URL in the PDF is clickable. `scripts/resume-pdf.ts` links bare domains, adds the profile links from `resume_links` in `profile/target.md` to the contact line, and links a project's bold name to its page (`resume_links.projects`) when the bullet has no URL. Add a new project's page to `resume_links.projects`.
  - A further project must come from `featured`, and only when it covers a fit-check row the first ones do not. Use an `optional` project only when no featured project covers that row. Never use a `hidden` project; `pnpm jh check` fails on one.
  - Replace a lead project only for a legit reason: it covers no fit-check row and a featured project covers a top-3 row. Name the reason in `## Omitted`.
  - If the user built a project with coding agents under the user's direction, use "built" or "designed", never "hand-wrote". Keep benchmark numbers with their condition ("at 100,000 rows", "on a 100-node graph").
  - Use a confirmed claim about a project's origin or lineage when a posting values the story behind it.
- Skills: one or two lines. Each skill needs a confirmed claim, or a project claim if you write it as side-project use. Cite every claim the line rests on. Each skill the posting names also needs a bullet on the page that shows it in use; a skill with no bullet reads as filler. Add the bullet or drop the skill.
- **Two pages** (`pages: 2`): about 1.5 to 1.6 pages of content. Page 2 stays open so it does not feel crowded. The rules above hold, with these changes:
  - Order: summary, Experience, Selected projects, Education, Skills. Skills is the last section.
  - Page 1 is for the most recent software work: the current role gets 8–12 bullets and the previous software role 6–11. Put the strongest first in each role. A reader who stops at page 1 must have the whole case.
  - Older or part-software roles stay thin: a description line plus 1–2 bullets. Do not use them to fill the page.
  - Projects: 2 or 3 that fit the posting, 3–4 lines each. Say what it is and who it is for, then what the user built, then one result.
  - Skills: two short lines, each with a bold label.
  - Extra room is for more evidence, not longer wording. Each added bullet needs its own confirmed claim and a reason this employer would care. Do not say one thing twice.
- Every line with a fact ends with its citations, for example `[ACME-01]`. This includes the summary, projects, skills, and education.

## Step 4. Word each line from the claim, not past it

Start from each claim's `Resume lines`, then check them against the claim's account and fields. `limits` win over `Resume lines`.

- **Limits:** let the verb carry a limit ("Implemented", "Contributed to"). Do not paste the limit in as a disclaimer, such as "Solely built" or "designed together with a colleague".
- **Ownership:** use the verb the account supports. "Led" ≠ "built" ≠ "helped build". "From scratch" or "solely" only when the account says so, and never in a way that implies the user wrote it alone when team size is open.
- **Agent assistance:** say "agent-assisted" only where the agentic process is part of the story. Do not label ordinary coding as agent-assisted.
- **Numbers:** keep each number on the noun the claim gives it ("~60k-line frontend", not "60k-line platform"). Keep "about" or "~" on estimates. Never apply a metric to a wider group than `limits` allow.
- **Metrics a reader can judge:** a number needs a before figure, a scale, or a count of users. A bare duration ("a ready instance in about 7 minutes") means nothing to a reader; say what the work lets people do instead. A user count beats a feature list.
- **Avoid lists:** a claim's `Avoid:` list, and ANS or GAP blocks' lists, hold wording a review rejected, with the reason. Never use it. `pnpm jh check` warns when a draft resume does.
- **Merges:** you may join two claims in one bullet. Re-read the result: no clause may borrow scope from the other.
- **Adjectives:** no "fast", "scalable", "complex", or "end to end" unless the claim has a basis for it.
- **Draft and needs-detail claims:** their `Resume lines` often come from an old resume, so do not trust them. Never let one carry a fit-check row alone or a role's first bullet. Use the account's cautious wording, and list each one you use in `## Questions` as "confirm <ID>".
- **Open questions:** if a claim's `Open` asks where or whether something happened (which employer, whether it is the same project), do not place it under one role until the user answers.
- **Person:** write in implied first person: start with the verb and drop the pronoun ("Built", "Own", "Write"). Never use third person: no "he", "she", "they", "his", "him", the user's name, and no standalone verb with an -s ending ("Builds", "Owns"). A relative clause after a noun ("Engineer who builds ...") is fine. When a possessive is needed, use "my" ("my PR format"). Claim notes (`basis`, `limits`, account) stay in third person; turn them into first person when you copy them into a line. `Resume lines` in claims follow this rule too.
- **Joins:** do not join two unrelated claims with a semicolon to save a line. Keep one tense in a bullet.
- **Tense:** in the current role, use present tense for ongoing duties ("Own", "Review") and past tense for shipped work. Earlier roles use past tense.
- **Discretion:** name only the user. No teammate, outside contributor, mentee, or user of the work by name. No private names, no internal incident detail at the current employer, nothing that says the user is looking for work.
- **Verbs:** do not start adjacent bullets with the same verb. Use one verb no more than twice in a role.
- **Length:** aim for one line per bullet. A bullet that wraps must fill at least half of its last line. The layout gate in step 5 finds every one that does not.

## Step 5. Check

1. `pnpm jh check` — unknown IDs, and `claims` that do not match the body.
2. `pnpm jh verify --cited-only <resume path>` (skip it inside an application worker: `apply-and-log` uses the self-audit only) — Jev flags a line its claims do not support. Fix each flag. Do not fix a flag by trimming away the posting's top evidence: rewrite it, find stronger evidence in the local claims, or move the evidence to another line. Verify catches added facts well, so 0 flags is the normal result. A summary sentence that states counts no claim holds (for example total years of experience) may flag; the saved answer that holds the counts is the source, so leave that flag. Verify does not read `limits`, ownership, or scope drift: the self-audit below is the real check.
3. **Layout gate:** Run `node <kit>/scripts/resume-pdf.ts <resume path>` from the data folder, where `<kit>` is the kit's folder. In Codex, request permission for each renderer invocation with `sandbox_permissions: "require_escalated"`, so the headless renderer can launch. The renderer overwrites `tmp/<input basename>.html`, `.pdf`, and `.png`, so check those paths before running. Never overwrite a submitted PDF. Never show the user a resume until this prints `layout: ok` (exit code 0).
   - `pages` must match the length from step 0b (`LENGTH` when the front matter does not). Over: cut low-value lines before you cut evidence.
   - `FILL`, two pages: page 1 at least 87% full, and page 2 50–60% full. Add or cut whole bullets. A role never leaves one lone bullet on a page, so a short role moves to page 2 whole. `ORDER`: Skills is not last. Read both pages of the PDF.
   - `FILL`, one page: the page must be at least 93% full. Add claim-backed lines until it is: first another bullet in the current role, then one in the previous role, then a project. Do not pad wording.
   - `DANGLING`: a bullet or description line whose last line holds a few words. Fix each one: cut it to one line, add real detail until the last line is at least half full, or split it into two full bullets. A fix can make another line dangle or change the fill, so render again after each round.
   - When a one-page draft is short, read the fill and dangling-line results together. Shortening each wrap can leave the page even emptier. Use the coverage map to restore details that explain the scope, users, or implementation of the posting's top requirements. Add those details in complete lines, then render again.
   - Repeat until `layout: ok`. In your message to the user, give the fill percent and say the layout gate passed.
4. Self-audit: read every line beside the full text of the claims it cites. Remove a citation that supports nothing in the line. Check each role heading's title and dates against the experience front matter: no tool checks them. Check ownership, numbers, merges, adjectives, and drafts as in step 4. Check that every top-3 row from step 2 shows.

## Step 6. Close

- To review the draft, use the `resume-eval` skill. Its reviews go in `reviews/`, never only in `tmp/`.
- Before you cite a `GAP-NN`, confirm in `profile/gaps.md` that the ID names that gap.
- If the posting states a years threshold above the counted years in `profile/answers.md`, say so in `## Questions` and cite that answer. Do not ask the user again for a software share the saved answer already holds.
- `## Omitted`: strong claims you left out, and why. Do not say a claim is covered elsewhere unless a line cites it.
- `## Questions`: facts that would most change a reader's decision. Lead with the doubts a hiring manager will have (years of software work, level, scale, results), not only the claim's `Open` items.
