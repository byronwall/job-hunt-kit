# Prompt: audit the user's site for a job search

Read `agent-notes/prompt-site-audit.md` in the data folder first, if it exists. It holds the user's personal rules for this prompt.

Give this prompt to any agent with a browser (Claude, Codex, or another). It needs no repository access. Fill the bracketed parts from the data folder (`profile/target.md`, `experience/*.md`, `AGENTS.md`), then paste the text between the lines. Fold the report into `audits/<date>-site.md` (see "Audits" in the kit's `AGENTS.md`).

Before each run, check the "Career record" list against the claims. A title or date that waits on the user's decision in an earlier audit stays marked as pending.

---

You are auditing [the user's site URL], the personal site of [the user's name], a software engineer. Find what stops this site from getting [the user] interviews, and rank the fixes.

## Context

- [The user] wants a full-time [target roles from `profile/target.md`] role. [Location and remote rule from `profile/target.md`.]
- The strongest stories: [two to four stories, taken from confirmed claims].
- **Career record (source of truth for titles and dates).** Compare the site and the resume against this list:
  - [Employer, title, start – end, one line each, from `experience/*.md`]
  - Years: [the user's rule for stating years]
- **Level word.** [Which level words copy may use, and which it must not use.]
- **The search is quiet.** The site must not say the user is looking for work, and your fixes must not add "open to work" text. Also flag indirect hints: posts or projects about resumes, job search tools, or "my resume site".
- **Private repos are expected.** Some GitHub links may point to private repos. Report each GitHub 404, but say "private or deleted", not "broken".
- **Results.** For side projects with no users, a measured technical result (a speedup, a test count, an eval score) counts as a result.

## Readers to simulate

Act as each reader in turn. Record what each one sees, thinks, and does.

1. **Recruiter, 30 seconds.** Arrives from a resume link. Can they tell the level, role, current employer, and strongest skills from the first screen, on a phone and on a laptop? Do they find the resume?
2. **Hiring manager, 3 minutes.** Wants proof of product judgment and shipped work. Which project or post do they open first? Does it say the problem, what the user did personally, how, and the result? Is there a demo, a screenshot, or code?
3. **Senior engineer on the panel, 10 minutes.** Reads one or two posts and one project in depth. Is the writing clear and specific? Does it show judgment (trade-offs, measurement, what failed)? Is anything embarrassing, stale, or broken?
4. **AI-product hiring manager.** Looks for agent, LLM, and evals work. Can they find it, and is it real work or demos?

## What to check

Use two widths: **1440 px** (laptop) and **375 px** (phone). If your browser cannot reach 1440 px, say what width you used.

Visit every page in the main navigation, at least 5 project pages, at least 5 posts, the experience page, the about page, and the resume link. Then:

- **First screen.** The headline, the first two sentences, and the calls to action. Is the level clear? Do the years match the career record?
- **Consistency.** Titles and dates on the site and in the resume against the career record. List every mismatch.
- **Resume.** Save the file you reviewed. Is it current? Does it open fast on a phone?
- **Projects.** For each project you open: one-line value, the user's own role, a visual, a live or code link, and a result. Is the order right for the target roles?
- **Writing.** Count posts by month, and by these topics: product work, AI/LLM engineering, front-end technique, personal tooling, hobby and family. Do the newest and featured posts show what a hiring manager wants?
- **Placeholder sweep.** Search every page you visit for "coming soon", "TODO", "lorem", "placeholder", "will be added", and empty sections. List each with its URL.
- **Link sweep.** Check every link on the pages you visit. Report 404s, local file paths (`/Users/...`), `app://` links, and typos in URLs.
- **Contact.** Can a reader find a way to reach the user in under 10 seconds, without the site saying the user is looking?
- **Link previews.** Read the og:title, og:description, and og:image tags for the home page, each index page, and 2 project pages. Open each og:image URL and look at it. (You cannot test a real Slack unfurl.)
- **Search.** The page `<title>` and meta description. Search "[the user's name] software engineer" on Bing. Note any other person with the same name, and say whose results come first.
- **Quality.** Console errors, load times (warm cache, full load, in ms), layout breaks at 375 px, dark mode, keyboard focus, image alt text, and contrast.
- **Tone.** Anything that reads as a hobbyist, a student, or a job seeker, not a senior engineer.

## Rules

- Read only. Do not submit forms, sign in, or contact anyone.
- Give evidence for each finding: the URL, a quote or a screenshot, and the viewport.
- Do not invent achievements. Where a fact is missing, say what fact is needed.

## Report format

Return Markdown in this shape, so it can go straight into the job-hunt app:

```markdown
---
title: Personal site
subject: site
url: [the user's site URL]
date: YYYY-MM-DD
status: open
summary: One line.
---

## Summary
(3-sentence verdict, then a table of 0–10 scores with one-line reasons: first impression,
level and role, proof of shipped work, AI-product proof, writing, consistency with the
career record, contact path, link previews and search, technical quality, mobile.
Then the quiet-search check.)

## Reader walkthroughs
(One short paragraph per reader: what they saw, thought, and did.)

## Decisions
- [ ] (Choices only the user can make, one per line.)

## Actions
- [ ] **1. Fix** (effort: under 1 hour / a day / more): what to change, why, evidence.
(Top 10 ranked by effect on interviews, then the smaller fixes, one checkbox each.)

## Drafts
(Home headline, first paragraph, meta description, and project order.)

## Findings by page
(Everything else, grouped by page.)

## Not checked
(What you could not check, and why.)
```
