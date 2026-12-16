---
name: resume-eval
description: Review drafted resumes in the job-hunt data folder and save each review in reviews/, then fold the findings into the resume, claims, gaps, and the draft-resume skill. Use when the user asks for an eval, a review, a blind screen, or an honesty audit of one or more resumes, or asks to fold open review items.
---

# Resume eval

A review is one reviewer's read of one or more resumes. Save every review in `reviews/`. Never leave one only in `tmp/` or in chat: `tmp/` is not tracked, and the app shows only `reviews/`.

## 0. Read the user's notes

Read `agent-notes/resume-eval.md` in the data folder if it exists. Its rules add to this skill and win where they differ.

## 1. Pick the reviewers

Run the ones the user asks for. With no instruction, run `screen` and `honesty` for each resume. Run each reviewer as a fresh subagent, so it does not see the drafter's reasons.

| type | Reviewer sees | Reviewer answers |
| --- | --- | --- |
| `screen` | The posting text and the resume with citations removed. Nothing else. | Five-second story, phone screen yes/no, a 1–10 score, a requirements table, and the doubts a hiring manager will have. |
| `honesty` | The resume and the full text of every claim it cites (`pnpm jh claims --ids ...`). | Per line: ok, risky wording, overstates, unsupported, wrong cite. Check `limits`, ownership verbs, numbers on the wrong noun, merged clauses, draft claims stated as fact. |
| `outside` | Same as `screen`, but another model (for example Codex) or a general resume-review skill. | Its own format. Keep its score if it gives one. |
| `process` | All the reviews of one eval round. | What repeats across resumes, and what to change in claims, the skill, or the checks. |

A `screen` score of one sample moves by a point or two from noise. Do not treat a 1-point change as a result.

## 2. Write `reviews/<YYYY-MM-DD>-<type>-<slug>.md`

```markdown
---
title: Blind screen · Northwind Reporting
date: 2026-11-17
type: screen              # screen | honesty | outside | process
reviewer: Opus subagent, blind hiring manager
resumes: [resumes/2026-12-01-northwind-reporting.md]   # saved resumes; a process review lists all it covers
reviewed: tmp/x.md        # optional: the draft the reviewer read, when it is not the saved resume
score: 7                  # optional: the reviewer's 1–10 screen score
verdict: Phone screen yes (lean)
status: open              # open | done
summary: One line.
---
## Summary
## Fix in resume           # - [ ] one change, quote the line briefly
## Fix in claims           # - [ ] cite the ID: the claim's own wording caused the problem
## Weaknesses              # - [ ] a real gap wording cannot fix; cite GAP-NN or say "new gap"
## Questions for the user  # - [ ] a fact only the user has; cite the claim ID it changes
## Process                 # - [ ] a change to the draft-resume skill, a check, or the template
## Findings                # the reviewer's evidence as written: tables, line verdicts
```

- Omit an action section with no items. One checkbox per line, no nested bullets.
- Sort each finding by where its fix belongs, not by who found it. If the claim's `Resume lines` or fields caused the problem, it goes in **Fix in claims**, even when the resume shows it. A fix made only in one resume comes back in the next draft.
- A weakness is not a failure of the draft. Name it plainly, so the user can decide to answer it, cover it in a cover note, or accept it.
- Run `pnpm jh check`.

## 3. Fold

When the user says to fold a review (or the app's "Copy fold prompt"):

1. **Fix in resume:** edit the resume, then run `pnpm jh check`, `pnpm jh verify <resume>`, and the PDF render.
2. **Fix in claims:** edit the claim (`Resume lines`, `limits`, `basis`). Then grep the other resumes for the same wording and list them in the review's Findings as "same problem in ...".
   - Put the better wording first in `Resume lines`. Put the rejected wording in the claim's `Avoid:` list, so `pnpm jh check` warns when a later draft uses it. One item per phrase, quoted, then the reason and the source:

     ```markdown
     Avoid:
     - "7 minutes" — a deploy time with no before figure means nothing to a reader (blind screen review)
     ```

   - The phrase is a plain, case-insensitive substring of a resume line that cites the claim. Keep it short and specific, so it does not match good lines. Wording that is wrong in any line, such as a summary sentence, goes in the `Avoid:` list of the ANS or GAP block that owns the fact.
3. **Weaknesses:** add or update the `GAP-NN` block in `profile/gaps.md`, with the review as its source. Do not repeat a gap that exists; add the new evidence to it.
4. **Questions for the user:** add the question to the claim's `Open:` list, so the app shows it on the Claims page. Do not ask it in chat as well.
5. **Process:** edit the `draft-resume` skill (or the user's `agent-notes/draft-resume.md` for a personal rule) or the check. One rule per finding, in the skill's own style.
6. Check each item `- [x]` as you fold it. When none are open, set `status: done`.

Check the rendered PDF against the bullet-length rule in the draft-resume skill. Flag short last lines under **Fix in resume** and check the revised render.

Do not fold an item you disagree with. Leave it open and add one line to Findings that says why.

## 4. Report

List each review file with its type, score, and open items. Lead with the weaknesses that repeat across resumes: those are the facts the user should supply next.
