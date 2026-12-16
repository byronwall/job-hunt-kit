---
name: evidence-interview
description: Interview the user to add or sharpen claims in the job-hunt data folder. Turns gaps, open questions, and needs-evidence rows into short questions, then writes the user's answers into claims. Use when the user wants to strengthen evidence, close a gap, or prepare stories for interviews.
---

# Evidence interview

0. Read `agent-notes/evidence-interview.md` in the data folder if it exists. Its rules add to this skill and win where they differ.
1. Fold in answers the user already typed in the app: `  - answer:` lines under `Open:` questions in claims and `profile/gaps.md`. Treat each as the user's direct account.
2. Collect open items: `Open:` lists in claims, `profile/gaps.md`, and `needs-evidence` rows in recent fit checks. Rank by how many target postings they block.
3. Ask 3–5 questions at a time. Each asks for a situation, a decision, scale, or an outcome to recall. Never suggest the answer.
4. Write answers into the claim: update the paragraph, fields (`metric` and `basis` for numbers, `limits` for ownership), and resume lines. Remove answered `Open:` items. Set `status: confirmed` when the user states it directly.
5. New work becomes a new claim with the next free ID in that context.
6. Run `pnpm jh check`.

When a question needs facts that live in an employer's repos (which PRs are the user's, tests, measured results), give the user the work-evidence prompt: `pnpm jh work-prompt <role>` prints it, or the app's Claims page (pick the role, then Ask your work GitHub). It runs on the work computer, never from this folder. Fold the cleaned report in as `docs/prompts/work-evidence.md` says.

For interview preparation, use the `interview-prep` skill and any research run in `research/` on interview methods to choose stories and rehearsal gaps. A practice suggestion or simulated answer is not evidence about the user.
