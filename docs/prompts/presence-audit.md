# Prompt: audit the user's public presence together

Read `agent-notes/prompt-presence-audit.md` in the data folder first, if it exists. It holds the user's personal rules for this prompt.

Hand this to Codex (or another agent) from the data folder root. Paste the text between the lines. It writes one audit file per surface that the app shows under Audits.

---

Audit the user's public presence for the job search. The surfaces are the user's LinkedIn profile, X profile, and personal site and blog. Read their URLs from `profile/target.md` (key `resume_links`) and the data folder's `AGENTS.md`. Find what stops these from getting the user interviews, rank the fixes, and draft the replacement text.

## Read first, in the data folder

- `AGENTS.md` (the data folder's, then the kit's): the rules, and the "Audits" section for the output format.
- `profile/target.md`: the roles the user wants, and the location.
- A positioning doc, if the data folder has one (for example `docs/positioning-*.md`): how to state years and titles.
- `experience/*.md`: the claims. Every line you draft must cite claim IDs, as resumes do. Read a claim's `limits:` before you use it.
- `audits/*.md`: the previous audits. Check which items are done, re-check the open ones, and do not repeat settled decisions.

## Hard rules

- **Read only.** Do not edit, post, follow, like, message, or connect on any site. The user makes every change.
- **The search is quiet.** Nothing you draft may say the user is looking or "open to work". Also flag indirect hints: posts or projects about resumes, job-search tools, or "my resume site".
- **Never invent experience.** Where a fact is missing, write the question that would get it.
- **Keep employer information confidential.** No internal screenshots, customer names, or incident details; follow each claim's `limits:`.
- **One story everywhere.** Titles, dates, and years must match across LinkedIn, X, the site, and the resume PDF. List every mismatch with each version.

## How to look

- LinkedIn and X show little when signed out. Use a browser where the user is signed in. If you cannot, say so and audit the public view only. On LinkedIn, read the main profile and `/details/experience/`, `/details/skills/`, and `/details/education/`.
- Act as four readers in turn: a recruiter (30 seconds), a hiring manager (3 minutes), a senior engineer on the panel (10 minutes), and an AI-product hiring manager looking for agent, LLM, and eval work. Record what each one sees, thinks, and does on each surface.
- Check the site at 1440 px and 375 px. Visit every main nav page, at least 5 projects, at least 8 posts, the experience and about pages, and the resume link (save the PDF you reviewed to `tmp/`).
- Sweep the site for placeholders ("coming soon", "TODO", "will be added", empty sections) and bad links (404s, `/Users/...` paths, `app://` links, URL typos). Private GitHub repos are expected: report them as "private or deleted".
- Blog: count posts by month and by topic (product work, AI/LLM engineering, front-end technique, personal tooling, hobby and family). Name the 5 posts a hiring manager should read first, and the posts that hurt or hint at the search.
- X: read every post. Judge the bio, header, pinned post, and whether the feed shows shipped work.
- Read og:title, og:description, and og:image on the home page, the index pages, and 2 project pages. Open each image.
- Save screenshots that support findings under `tmp/presence-audit/`.

## Output

Write one file per surface, in the format from the "Audits" section of the kit's `AGENTS.md`:

- `audits/<today>-linkedin.md` (subject: linkedin)
- `audits/<today>-x.md` (subject: x)
- `audits/<today>-site.md` (subject: site)

In each file:
- `## Summary`: a 3-sentence verdict, 0–10 scores with one-line reasons, and the quiet-search check.
- `## Reader walkthroughs`: one short paragraph per reader.
- `## Decisions`: `- [ ]` items only the user can decide.
- `## Actions`: `- [ ]` items ranked by effect on interviews, each with effort (under 1 hour, a day, more) and evidence.
- `## Drafts`: copy-ready text with claim IDs (LinkedIn headline, About, and each role; X bio and a pinned post; site hero, meta description, and project order).
- `## Findings by page` and `## Not checked`.

Then set `status: done` on any older audit whose items your new file replaces, run `pnpm jh check`, and fix any errors in your files. Do not commit.

Finish with a short report: the top 5 fixes across all surfaces, the cross-surface mismatches, and the decisions waiting on the user.
