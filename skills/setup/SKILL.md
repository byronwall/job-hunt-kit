---
name: setup
description: Set up a new job-search data folder for the job-hunt kit from the user's resume and a few questions. Writes claims in experience/, the target in profile/target.md, and basic answers, then starts the app. Use when the user says "set me up", "use the setup skill", gives a resume to start with, or when profile/target.md still has `setup: todo`.
---

# Setup

The user may not know the terminal, YAML, or the kit's commands. Do every command yourself. Ask only for facts about the user.

0. Read `agent-notes/setup.md` in the data folder if it exists. Its rules add to this skill and win where they differ.
1. **Find the folder.** Work in the data folder: the folder whose `AGENTS.md` names the kit and whose `profile/target.md` has `setup: todo`. If there is none, make one: run `<kit>/scripts/new-data-folder.sh ~/job-search` (ask before you pick another path), then work there. If `pnpm` or Node 22+ is missing, install them first; ask before any command that needs an admin password.
2. **Read the resume.** Ask for the resume file (PDF, Word, or text) if the user has not given it. Also accept a LinkedIn profile URL or export, and links to projects or a personal site. Read them in full.
3. **Write claims.** One `experience/<org-slug>.md` file per job (`kind: role`), one `experience/projects.md` for side projects (`kind: project`), and one `experience/education.md` (`kind: education`). Use the claim format in the kit's `AGENTS.md`. For each job:
   - Pick a short ID prefix from the employer (`ACME`), and number claims `ACME-01`, `ACME-02`, ...
   - Write one claim per piece of work the resume shows. Keep the resume's own facts and numbers. Never add a number, tool, or result the resume or the user did not state.
   - Set `status: draft` and `source: resume, <today>`. Copy the resume bullet as the first `Resume lines:` item.
   - Add one or two `Open:` questions where a metric, the user's own part, or the result is missing.
   - Projects use the prefix `PROJ`; education uses `EDU`.
4. **Ask about the target, in one message.** Keep it short and plain, with an example answer for each:
   - Roles you want next, and the level (senior, staff, ...).
   - The lowest base pay you would accept.
   - Where you live (city and state), and whether you want remote, hybrid, or onsite.
   - Anything that rules a job out (contract work, on-call, an industry).
   - Anything that makes a job more attractive (company stage, stack, domain).
   - Work authorization: can you work in the US without sponsorship?
   - Name, email, phone, LinkedIn URL, and site, for application forms.
5. **Write `profile/target.md`.** Fill every field from the answers. Delete `setup: todo`. Write the `triage` block (`about`, `works_from`, `home_city`, `home_state`), `resume_links` (LinkedIn and project links), and put every `PROJ` claim in a `resume_projects` tier (`featured` unless the user says otherwise). Set `updated:` to today.
6. **Write `profile/answers.md`.** Add `ANS-01 · Work authorization and location` and `ANS-02 · Contact details` from the answers, with `status: confirmed`.
7. **Check.** Run `pnpm jh check` in the data folder and fix every error in the files you wrote.
8. **Open the app.** Run `pnpm dev` in the data folder in the background and give the user the URL it prints. Tell them the home page lists the next steps, and each step has a button that opens Claude Code or Codex with the prompt filled in.
9. **Commit** if the folder is a git repository: `git add -A && git commit -m "Set up job search"`.
10. **Report** in a few lines: the claims written (count per job), the open questions, and the first next step. Suggest the `evidence-interview` skill to turn draft claims into confirmed ones.

## Rules

- Never invent experience. A claim states only what the resume or the user said.
- Missing evidence is an `Open:` question, not a guess.
- Never send a message, apply, or post anything.
