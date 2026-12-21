---
name: interview-prep
description: Prepare the user for an engineering interview or run a targeted practice/debrief session using the job-hunt claims and current target. Researches the company, role, and each named interviewer, writes semi-scripted answers in the user's voice with claim IDs, writes a voice-mode practice prompt, and evaluates practice transcripts. Use for upcoming screens, technical rounds, project stories, practice transcripts, or live-coding practice.
---

# Interview preparation

Read `agent-notes/interview-prep.md` in the data folder if it exists. Its rules add to this skill and win where they differ.

Read the data folder's `AGENTS.md`, `profile/target.md`, `profile/gaps.md`, and `profile/answers.md`. If `research/` holds a run on interview methods, read it and use its preparation workflow. It is a recommended method, not an employer rubric. A finished earlier prep run for the user is a good example; look for one in `research/`.

The posting's `## Interviews` section is the record of each round (see the kit's `AGENTS.md`, Applications and notes). The app's home page shows the next round, its interviewers, and how far the prep has gone, from that section only. Write it with `pnpm jh interview`, never by hand.

## When a round is booked

1. **Record the round.** If the posting has no `### <date> · <round>` block for it yet, add one from the booking email or the user's words:
   `pnpm jh interview <posting.md> --date <date> --round "<round>" --when "<date> 15:30-16:00 ET" --format "<format>" --with "<Name> · <role>"`.
   Keep inferred priorities apart from facts. Draft any format or tool-policy questions for the user; never send them.
2. **Create the prep run** `research/<date>-interview-<company>-<round>/README.md` (front matter as any research run) and link it to the round: `pnpm jh interview <posting.md> --date <date> --round "<round>" --prep <run>`.
3. **Research the company and the role.** Read the company file, its `## Hiring teams`, the posting text, and the fit check. Add what the company ships now, its customers, and recent news, from public sources. Save each source in `sources/<slug>.md`.
4. **Research each named interviewer.** For each person in `with:`, find their current role, team, tenure, past employers, and public work (talks, posts, repos). A signed-in LinkedIn people search in Chrome is fine for reading. Never connect, follow, message, endorse, or react; the user clicks Connect personally. Save the profile URL with `--with "<Name> · <role> · https://www.linkedin.com/in/<id>/"` only when you opened that exact profile and it matches the name, the company, and the role. Write what each person likely cares about, and one question the user could ask them.
5. **Write the round brief** in the README with the fields from the workflow: round and format, the team's actual problem, stories to tell, unknowns, the company question, and the practice task.
6. **Write semi-scripted answers.** For each likely question (overview of yourself, why this company, the posting's top requirements, a failure, a conflict, pay and logistics), write the answer the user will say aloud: short spoken sentences in the user's voice (use a voice skill if the user has one), 45–90 seconds each, as bullets the user can glance at, not prose to read. Put the claim IDs after each answer, outside the spoken text. Every fact comes from a claim or `profile/answers.md`. Missing evidence is a gap and a question for the user (use `evidence-interview`), never an invented accomplishment. Keep ownership and confidentiality limits.
7. **Write the voice-mode practice prompt** under `## Practice prompt` in the README, ready to paste into a voice-mode chat tool. It plays the interviewer (name, role, and style from step 4), asks the scripted questions in a natural order, adds one question not in the script, and at the end gives the user three notes: what landed, what ran long or vague, and one answer to redo. It must not reveal the scripts. The user practices aloud to get the first bad drafts out of the way. The user answers in his or her own words and often reaches for their own stories. Give the coach no beats, stories, or facts from the scripts to check: the user cannot see them, so the coach's notes become a hidden answer key (in one drill, 10 of 13 notes asked for a beat, and the coach pushed one company's story onto another's). The coach judges structure only: did the answer address the question's own words, was the first sentence the point or setup, and did a story end on what the user did and what changed. It names one fix, never suggests a different story or detail, and does not supply new wording. Give it the posting facts a recruiter would know (pay range, location, stack) so it can answer the user's questions. The coach cannot change its voice from the prompt; the user picks the voice in the tool's settings before starting. In each round's scripts, give each answer its own proof point and use a repeated one (a headcount or scale figure, for example) only once.

   Voice coaches drift from a long prompt and make up their own questions. Write the prompt so that drift shows and can be fixed:
   - Put the numbered question list first.
   - Tell the coach to say "Question N of M" before each question, and to go back to the list after follow-ups.
   - Put the expected length in each question, in brackets the coach reads aloud ("[About a minute]", "[A story, a minute or two]", "[Short]"), so the user practices the length instead of guessing it.
   - Tell the coach to say nothing about length unless an answer clearly ran past 2 minutes. Voice coaches cannot time answers: one called a 65 s story long inside its 60–90 s band. Answers of about 100 s are normal in a 30-minute screen. Measure lengths from the thread JSON in the evaluation instead.
   - No follow-up questions and no interrupts. Voice mode takes a pause as the end of a turn and asks a follow-up 30–45 s into a story. Tell the coach that a pause is not the end of an answer.
   - Tell the coach to wait for "again" or "next" before it asks the next question.
   - Name a wrap-up phrase ("wrap up"). When the user says it, the coach gives the closing notes, then offers to practice the user's questions for the interviewer and runs them only if the user says yes.
   - Add a check for each story: does it end on what the user did and what changed? Flag a story that stops after the setup or the technical detail.
   - Tell the user to paste the prompt just before speaking, and to say "Question N" to jump back when the coach drifts.

## When the user sends a practice transcript

1. Save it as `research/<run>/sources/practice-<YYYY-MM-DD>.md` (front matter `title`, `kind: practice`, `date`), with the raw transcript under `## Transcript`. Add `-2` to the name for a second session that day.
2. Evaluate it under `## Evaluation` in the same file. A shared chat thread is read in Chrome. For a ChatGPT thread, read its JSON from the open page: fetch `/api/auth/session` for the access token, then `/backend-api/conversation/<id>`, and walk `mapping` from `current_node` to the root. This gets every turn and its `create_time`; the rendered messages are virtualized. Take answer lengths from the timestamps (end of the question to end of the answer), not from the coach's estimates, which are often wrong. Note which scripted questions the coach skipped. For each answer: did it answer the question, its length, whether every fact matches its claim, filler and hedges, and the one change that most improves it. Count how often the coach had to ask for the result or for the user's own action: that count shows a habit better than any one answer. Compare with earlier practice files for the same user, and name the habits that repeat. End with what to drill next. Record only what the transcript shows; do not claim a mock ran when only the prompt was prepared.
3. Link it to the round with a one-line verdict: `pnpm jh interview <posting.md> --date <date> --round "<round>" --practice "research/<run>/sources/practice-<date>.md · <verdict>"`.
4. Fold the lessons in. Update the scripts in the README. A sharper fact or wording goes into the claim (account, fields, `Resume lines:`) or into `profile/answers.md` with `status: confirmed` when the user said it. A weak spot goes to `profile/gaps.md` or a claim's `Open:` question. Wording to drop goes on the claim's `Avoid:` list.

## After the round

Debrief with separate observations, supplied feedback, hypotheses, and one next experiment. Record the result with `pnpm jh interview <posting.md> --date <date> --round "<round>" --outcome "<one line>"`. Preserve the current target and posting status; a status change comes from the employer's email (`reconcile-email`). Never infer why an employer rejected the user.

Run `pnpm jh check` after each edit. If the data folder's `AGENTS.md` names a planning task or log for progress, record progress there. Draft only: no contact, applications, or public updates.
