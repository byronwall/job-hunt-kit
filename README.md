# Job Hunt kit

A job search run by coding agents (Claude Code, Codex) on plain Markdown files. You review, and you press Submit.

**[Live demo and guide](https://byronwall.github.io/job-hunt-kit/)**: the real app on fictional data, in your browser.

- **Your data is Markdown.** Claims about your work, target companies, postings, fit checks, resumes, reviews, and applications live in one private folder you own.
- **Agents do the thinking.** Skills in `skills/` tell an agent how to research companies, check fit, draft a resume where every line cites a claim, prepare for interviews, and fill in applications. An agent never sends a message or submits a form without your go-ahead.
- **A CLI checks and searches.** `pnpm jh check` validates every file and every claim citation. `pnpm jh feeds` pulls Ashby, Greenhouse, Lever, and Workday job boards.
- **An app shows the pipeline.** A SolidStart app reads the folder: postings sorted by fit score, companies, resumes, interviews, and audits.

This repository is only the machinery. It holds no one's data except the fictional `example/` folder.

## Start: paste one prompt

Install [Claude Code](https://claude.com/claude-code) or the [Codex app](https://openai.com/codex), open it in any folder, and paste this. Put your resume's path on the last line.

```text
Set up the job-hunt kit for me.
1. Clone https://github.com/byronwall/job-hunt-kit to ~/job-hunt-kit, unless it is already there.
2. Make sure Node 22 or newer and pnpm are installed. Install what is missing; ask me before anything that needs my password.
3. In ~/job-hunt-kit, run `pnpm install`, then `scripts/new-data-folder.sh ~/job-search`.
4. In ~/job-search, follow ~/job-hunt-kit/skills/setup/SKILL.md.
My resume is at: <path to your resume>
```

The agent reads your resume, writes claims about your work, asks a few questions about the job you want, and opens the app.

## Every day after that

Open the app: `pnpm dev` in `~/job-search` (or ask the agent to start it). The home page lists your **next steps**: confirm claims, find jobs, check fit, draft a resume, apply, prepare for an interview. Each step has a button that opens **Claude Code** or **Codex** in your folder with the prompt filled in. Press Enter there to start. Postings, resumes, and outreach have the same buttons.

To back up claims about a job you still have, use your work GitHub. In Claims, pick the role and press **Ask your work GitHub**. Copy the prompt into a coding agent on your work computer. Remove anything confidential from its report, then press **Fold in a work report** and paste it.

In chat, ask "what should I do next?" The `next` skill reads your folder and starts the right step. You never need the `jh` commands; agents run them.

## Look around first

```sh
pnpm install
pnpm dev                                         # the app, on the fictional example/ data
scripts/new-data-folder.sh ~/job-search --example   # a data folder to play in
```

## What setup makes

`scripts/new-data-folder.sh <path>` copies `template/` (or `example/` with `--example`), links the kit's skills as `.agents/skills` and `.claude/skills`, and writes a `package.json` whose `jh`, `dev`, and `resume-pdf` scripts run the kit on that folder. Your folder holds:

- `profile/target.md`: the roles, pay floor, location, and deal-breakers, plus the `triage`, `resume_links`, and `people_url` settings.
- `experience/`: claims about your work. Every resume line and answer cites one.
- `AGENTS.md`: your own rules for agents. `agent-notes/<skill>.md` holds your rules for one skill.

The kit's code reads the data folder from `JH_ROOT`, else the current directory.

## Optional services

- **Jev (TypeSafe).** `jh triage`, `jh evidence`, and `jh verify` ask Jev questions about postings and claims. Put `TYPESAFE_API_KEY=...` in your data folder's `.env`. Without a key, triage falls back to rules on location and pay.
- **PDF rendering.** The resume renderer uses installed Google Chrome by default. To install Playwright's separate headless Chromium shell, run this in the kit:

  ```sh
  PLAYWRIGHT_SKIP_BROWSER_GC=1 pnpm exec playwright-core install --only-shell chromium
  ```

  Run `JH_PDF_RENDERER=shell pnpm resume-pdf resumes/<file>.md` in your data folder. Set the same variable when starting the app to use the shell there. Both renderers use Chromium and need permission to run outside the Codex macOS sandbox.

  For an HTML letter, run `JH_PDF_RENDERER=shell node <kit>/scripts/html-pdf.ts <input.html> <output.pdf> [output.png]`. Inspect the resulting PDF and screenshot.

## Where things are

| Path | What |
| --- | --- |
| `AGENTS.md` | File formats, rules, CLI, and app. Agents read it first. |
| `skills/` | Agent workflows: research, fit check, resume, interview prep, apply, follow-up. |
| `docs/prompts/` | Prompts for application workers, batch orchestrators, and audits. |
| `scripts/jh.ts` | The CLI. `pnpm jh` with no command prints its help. |
| `src/` | The app. `src/lib/` holds the shared readers and writers. |
| `example/` | A fictional data folder. |
| `template/` | The blank data folder that setup fills in. |
| `site/` | The GitHub Pages site and its live demo. See `site/README.md`. |
