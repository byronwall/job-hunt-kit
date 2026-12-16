---
name: follow-up
description: Pick 1-3 people for one job posting (hiring manager, recruiter, team member), find them on LinkedIn or X, draft a short targeted message for each, and record the drafts and later events in the posting's ## Outreach section in the data folder. The user chooses whom to contact and sends every message. Use when the user asks for follow-up messages, outreach, who to message about a posting, or to log a message they sent or a reply they got.
---

# Follow-up

Goal: a few well-chosen people per posting, a message the user can send as is, and a record of every touch on the posting page.

## Rules

- The user sends every message. Never send, connect, follow, like, or InMail.
- Draft only for people the user picks. Propose the people first, then draft.
- Keep the search quiet: the message is about this role, not a general job hunt. Never say the user is looking elsewhere, and never publish anything public that says so.
- `--url` holds a public profile URL only. No emails or phone numbers.
- Write outreach only through `pnpm jh reach`.

## Steps

0. Read `agent-notes/follow-up.md` in the data folder if it exists. Its rules add to this skill and win where they differ.
1. Read the posting and its company file. Read `## Hiring teams` for the team that lists this posting slug, and `### All teams`. If there is no team for the posting, run the `hiring-team` skill first.
2. Read `## Outreach` on the posting: do not draft again to a person already there unless the user asks for a follow-up.
3. Propose 1-3 people, best first: a likely hiring manager, then the recruiter, then a team member with a hook (a post, a talk, a repo). For each: name, role, confidence, profile URL, and why this person. Wait for the user to pick.
4. For each picked person, draft one message:
   - LinkedIn connection note: 300 characters or less. LinkedIn message or X DM: 3-5 short sentences.
   - Say the role by name and that the user applied (when they have).
   - Give one specific, true link between the user's work and the team, with a claim behind it. Use the person's hook if there is one.
   - End with one small ask, such as a short call or who owns the role.
   - Plain voice: short sentences, no flattery, no hype.
5. Record each draft:

   ```bash
   pnpm jh reach postings/acme/staff-engineer.md drafted --name "Jane Doe" --role "Engineering Manager" \
     --url https://www.linkedin.com/in/janedoe --channel linkedin --text "Hi Jane, ..." --next 2026-12-07
   ```

   `--next` is the date to check for a reply (about 7 days after send).
6. Show the user the drafts with the claim IDs behind them.
7. When the user says they sent one: `pnpm jh reach <posting.md> sent --name "Jane Doe" --channel linkedin`. If they changed the text, pass the sent text with `--text`.
8. A reply: `pnpm jh reach <posting.md> replied --name "Jane Doe" --text "<summary>"`. A second follow-up after no reply: draft again with `drafted`, and set a new `--next`.
9. Run `pnpm jh check`.

Sent and replied events also add a line to the posting's `## Log`, so the posting's timeline shows them.
