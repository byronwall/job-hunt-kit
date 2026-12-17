---
name: reconcile-email
description: Read the user's email in the browser for replies to their job applications (rejections, recruiter replies, interview requests), match each email to a posting in the data folder, update its status and log, and archive the email. Use when the user asks to reconcile email, check for rejections, or update application statuses from their inbox.
---

# Reconcile email

Goal: every application email is matched to its posting, the posting shows the new stage, and the inbox is clear of it.

## Rules

- Use the browser, where the user is signed in to their email. Do not sign in.
- Read and archive only. Never reply, forward, delete, label as spam, or unsubscribe.
- Archive an email only after its posting is updated. Leave an email you could not match in the inbox.
- Never click a link inside an email. A "View application" link can confirm a status, but ask the user first.

## Steps

0. Read `agent-notes/reconcile-email.md` in the data folder if it exists. Its rules add to this skill and win where they differ.
1. List the pipeline: `pnpm jh applied`. These are the postings an email can match.
2. In the user's email, search for application email since the last run (see the newest `Reconciled email` line in any posting's `## Log`, or use the last 14 days):

   ```text
   in:inbox newer_than:14d (application OR applying OR candidacy OR "next steps" OR interview OR unfortunately OR "move forward")
   ```

   Also search the sender domain of each company in the pipeline, for example `from:greenhouse.io` or `from:ashbyhq.com`.
3. For each email, find its posting: `pnpm jh applied <company word> [title word]`. Match on the company and the role title in the email. If two postings match and the email does not name the role, do not guess. Add it to the unmatched list.
4. Classify the email and update the posting:

   | Email says | Command |
   | --- | --- |
   | Rejection ("not moving forward", "other candidates") | `pnpm jh status <posting.md> rejected --why "Email <date>: <subject>"` |
   | Recruiter or manager wants to talk | `pnpm jh status <posting.md> talking --why "Email <date>: <subject>"` |
   | Interview scheduled | `pnpm jh status <posting.md> interviewing --why "Email <date>: <subject>"`, then record the round (below) |
   | Offer | `pnpm jh status <posting.md> offer --why "Email <date>: <subject>"` |
   | Receipt ("we received your application") | `pnpm jh log <posting.md> "Application received (email <date>)"` |
   | Next step (assessment, ATS account, self-identification, EEO survey) | `pnpm jh log <posting.md> "Email <date>: <what they asked>. Next: <step and due date>"`, then add a `- [ ] user` or `- [ ] worker` item to `docs/prompts/application-follow-ups.md` |
   | Reply from a person the user messaged | `pnpm jh reach <posting.md> replied --name "<name>" --channel email --text "<one-line summary>"` |

   For a booking confirmation (Ashby, Greenhouse, Calendly, GoodTime, or a recruiter's email with a time), record the round as well:
   `pnpm jh interview <posting.md> --date <round date> --round "<round name>" --when "<date> 15:30-16:00 ET" --format "<Google Meet, Zoom, phone, AI voice screen>" --with "<Name> · <role>"`.
   Take every value from the email; repeat `--with` for each interviewer. Add a LinkedIn URL to `--with` only when the company's `## Hiring teams` already has it. A self-scheduled screen with no fixed time gets `--when <date>` and the date it is due or done. A reschedule updates the same round: use its date and name. When the user reports how a round went, add `--outcome "<one line>"`. Then tell the user to run the `interview-prep` skill for the round.

   Use the email's date as `--date` (on `status`, `log`, and `reach`). Do not move a posting backward (for example from `interviewing` to `talking`).
   For each rejection, append a row to `data/rejections.csv`: posting path, `received_at` (time of the employer's receipt email, the best proxy for submit time), `rejected_at` (time of the rejection email), hours between them, and the subject. Use the email client's displayed local times, `YYYY-MM-DD HH:MM`. Archived receipts stay searchable with `in:anywhere`.
5. Mark every job email read. Archive receipts and rejections (the Archive button, or `e`). Leave next-step, interview, and personal replies in the inbox, read, until the user acts.
6. Postings in `pnpm jh applied` marked `ghost?` (28 or more days with no event): list them for the user. Set `ghosted` only when they agree: `pnpm jh status <posting.md> ghosted`.
7. Run `pnpm jh check`.

## Report

Tell the user in a short table: posting, new stage, email date and subject. Then list the unmatched emails (sender, subject, date) and the `ghost?` postings. Interview requests go first: they need the user's answer.
