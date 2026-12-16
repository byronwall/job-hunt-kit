---
name: review-applications
description: Review every job application an apply worker logged since the last review in the data folder, fix the record, fold new facts into profile/answers.md, and mark each one reviewed. Use when the user says "review recent applications", "QA the applications", "check what the workers applied to", or similar.
---

# Review applications

Goal: the user says one line, and every application logged since the last review gets checked and marked. The user does not paste a handoff prompt. The queue is the set of applied postings with no `qa:` date.

## Steps

0. Read `agent-notes/review-applications.md` in the data folder if it exists. Its rules add to this skill and win where they differ.
1. List the queue with the mechanical checks: `pnpm jh qa`. Each posting shows `ok` or its failures (status, date, via, final resume, uploaded PDF linked and committed, answers with sources, cover letter claims, uncommitted changes).
2. For each posting in the queue, add the checks that need reading:
   - **Uploaded PDF matches the resume.** Read the PDF from the Applied log line. Its text must match the resume Markdown line for line (summary, bullets, skills, education), with the real contact line from the contact answer in `profile/answers.md`.
   - **Resume layout.** Run the `draft-resume` step 5 layout gate, including its browser permission and output-path check. A sent resume cannot change, so a `FILL` or `DANGLING` line is a lesson, not a fix: report how many, and check that `draft-resume` would have caught it.
   - **Answers are honest.** Each free-text answer and the cover letter must rest on the claims in its `source`. Flag a number, scope, or ownership claim that the cited claims do not support.
   - **Answers do not hedge.** Flag any sentence that says something was not measured, not tracked, or not known. The user counts a hedge as worse than leaving the sentence out. Log each one as a lesson for the next application.
   - **Facts match the store.** Contact, location, work authorization, years, and pay must match the matching ANS blocks in `profile/answers.md`.
   - **The worker's copy matches the record.** When `tmp/<date>-<company>-application-answers.json` exists, every saved answer must match it exactly, including paragraph breaks.
3. Fold what the application taught into the store:
   - A new fact the user gave (a phone number, a start date, a pay rule) goes into its ANS block with `status: confirmed`.
   - A new reusable answer that the worker wrote (a screening answer, a "why this company" paragraph) becomes a new ANS block with `status: draft`, so the user can confirm it later.
4. Fix what you can. Edit only through `pnpm jh` for the posting record. A wrong answer cannot be changed after submission; say so and log it with `pnpm jh log`.
5. Mark each clean posting: `pnpm jh qa <posting.md> --pass --note "<one line: what you checked>"`. Do not pass a posting with an open problem. Leave it in the queue and report it.
6. Run `pnpm jh check` and commit as the data folder's own rules say, with the user's git identity.

## Report

One row per posting: company and role, pass or open, and the problem if any. Then list the new ANS blocks and anything the user must decide. Keep it short when everything passed.
