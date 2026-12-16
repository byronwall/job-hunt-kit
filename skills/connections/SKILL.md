---
name: connections
description: Find and refresh the user's people routes into target companies in the job-hunt data folder. Runs signed-in LinkedIn searches for 1st- and 2nd-degree people at each company, caches them in `data/linkedin-network.json`, reads the user's contacts system for relationship facts, and writes the `## People to ask` section in company files. Use when the user asks who they know at a company, to refresh contacts, to run the next batch of connections, or when a posting is shortlisted and its company has no checked route.
---

# Connections

Goal: for each company that matters, know who the user can ask, how solid that route is, and what is still unknown. Agents do the research. The user answers only what research cannot settle.

## Step 0. Read the user's notes

Read `agent-notes/connections.md` in the data folder if it exists. Its rules add to this skill and win where they differ.

## Where things live

- **Live LinkedIn (default source).** The user is signed in to LinkedIn in Claude in Chrome. A signed-in search shows who works at a company today, with dated "since" summaries, degree, and the mutual connection. It replaces any older export as the source of who works where.
- **`data/linkedin-network.json`** caches those searches per company: the LinkedIn company id, `checked` date, `first` (1st-degree connections there now: name, url, title, since) and `second` (page 1 of 2nd-degree people there: name, url, title, mutual). It is the local record of the user's network. Read it before searching; refresh a company when `checked` is over 30 days old.
- **The user's contacts system** (`people_url` in `profile/target.md`, if any) owns relationship memory: how the user knows someone, interactions, and facts the user gave. If the user has a contacts tool or MCP server, use it to search people and read relationship facts. Create a record when the user confirms they know someone or contact them, not for every search result. With no contacts system, keep relationship facts in the `relationship:` line of the route.
- **Company files** own routes: the `## People to ask` section. Its format is in the kit's `AGENTS.md` under Companies. `pnpm jh check` validates it.
- **LinkedIn export, fallback only.** If the user has a LinkedIn data export (`Connections.csv`, `messages.csv`), it misses connections made after the export date. `messages.csv` still shows who the user has talked with. Its jobs are a snapshot, not current jobs.
- **Earlier runs:** look in `research/` for earlier connections runs. Follow the process of the first one.

## Modes

### Live LinkedIn sweep (default first step for any company)

1. Find the company's LinkedIn id: the `linkedin:` front matter key, the cache, or one company people search (`linkedin.com/company/<slug>/people/`, type a keyword, read `currentCompany` from the result URL). Save it as `linkedin:` in the company file.
2. 1st degree: open `linkedin.com/search/results/people/?currentCompany=%5B%22<id>%22%5D&network=%5B%22F%22%5D`. Every result is someone the user is connected to who works there now.
3. 2nd degree: the same URL with `network=%5B%22S%22%5D`. Read page 1. Each card names one mutual connection ("X is a mutual connection" or "X and 3 other mutual connections").
4. Write both lists to `data/linkedin-network.json`. Read cards with a short script; tool output is cut near 1,000 characters, so return 5 cards per call.
5. Write routes in `## People to ask`:
   - Each 1st-degree person: `route: current`, `job:` the title and "since" date with "LinkedIn search, signed in, <date>", `relationship: 1st-degree LinkedIn connection`.
   - Each mutual connection who links to 2 or more people there, or to a manager, recruiter, or founder: `route: connector`, `job:` their own job when known, `note:` whom they link to, for example "Mutual connection of Jane Doe (CTO) and Sam Lee (CEO) · LinkedIn 2nd-degree search, 2026-12-08".
   - No 1st-degree person and no connector: `route: none`, and say what was searched.
6. Cards only. Do not open profiles: a profile view shows the user's name. Search results do not count as profile views.

### Refresh one company

Use when the user asks about a company, or shortlists a posting whose company has no `current` or `connector` route.

1. Read the company file and its `## People to ask` section.
2. For each person: read the contacts system, if any, for newer career history and relationship facts. Then check the current job from a public source the person or employer maintains (company team page, conference speaker page, personal site, recent public post). Search snippets are leads, not proof.
3. Set `route:` from the evidence:
   - `current`: a dated source after the last export shows the job.
   - `former`: they left; they may still know the team.
   - `snapshot`: only an old export shows the job.
   - `connector`: they do not work there but can introduce the user, with evidence.
   - `none`: no route found; say what was checked.
4. Write `job:` and `relationship:` with their sources and dates, apart. Update `checked:` to today. Keep older evidence in the line when it still matters.
5. Write `next:` as one concrete step: a research step, or a question only the user can answer.
6. If the contacts system has a newer fact, record it there, not here.

### Next batch of 100

Use when the user asks for the next round. Do not process every connection; most work at companies that do not matter for the user's search.

1. List people already in a `## People to ask` section (`grep -h "<people_url>" companies/*.md`, using `people_url` from `profile/target.md`).
2. Rank the remaining connections by usefulness for the user's target (`profile/target.md`): people in the target roles and fields; people at saved companies with `fit: strong` or `maybe`; people at funded companies that hire for the user's level and location; people the user has messaged; former coworkers who moved into the target field. Include coworkers at the user's current employer (see the notes file for how to treat them).
3. Take the top 100. For each, find or create the record in the contacts system (search by name and profile URL first; create only when none exists). Keep old-export jobs marked as a snapshot.
4. Match each person to a company file. When a useful company has no file, create one with the research-run company format, `fit: unknown`, and the run slug.
5. Write routes for every matched company with the refresh steps above. Check current jobs for at least the people at strong and maybe companies.
6. Write `research/<YYYY-MM-DD>-connections-<n>/README.md`: how you ranked, the 100 names as links, companies covered, companies with no route, and the questions for the user. Add the run slug to each company's `research:`.

## Rules

- A shared employer does not prove two people know each other. A connection date does not prove closeness.
- Never write "contacted", "replied", or a referral offer from research. Never send a message, connection request, or invitation. Draft only when the user asks, and the user sends.
- Never write private contact details (email, phone) in this repo. They stay in the contacts system.
- A mutual connection proves only that both are connected on LinkedIn, not that they are close. Ask the user before a draft leans on one.
- Never change a company's or posting's `fit:` or `status:` for a route. A checked route already moves a maybe fit up in the app's lists.
- Quiet search: do not tell anyone the user is looking unless the user chooses to.

## Questions for the user

Ask only after research. Good questions are ones only the user can answer:

- "How well do you know Jane Doe: would you message her directly?"
- "Sam Lee's public talks match the data platform team. Would you ask him about it?"

If the data folder keeps a daily brief (`today/<date>.md`), add at most three people questions to the newest one under `## Questions`, each ending with the research that could not answer it, for example ` — public sources show his team; only you know if you'd ask`. Fold the user's answers into the route's `relationship:` and `next:` and into the contacts system, then remove the question.

## Finish

Run `pnpm jh check` and fix errors in your files. If the data folder's `AGENTS.md` names a planning task or log for progress, record the run there.
