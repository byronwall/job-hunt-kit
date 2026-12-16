---
name: hiring-team
description: Map the people on the other side of a posting in the job-hunt data folder — the likely hiring manager, the recruiter, and team members — with a confidence level, evidence, and where to reach each one. Writes a `## Hiring teams` block in the company file. Use when the user shortlists a posting, asks who the hiring manager is, asks who is on a team, wants people to reach out to for a role, or asks for the next hiring-team run over strong-fit postings.
---

# Hiring team

Goal: for each posting that matters, a best guess at who owns the role and who is near it, so the user can reach out. Warm links come first. Cold outreach is the normal fallback. Agents research; the user sends every message.

This is employer research. It is not about the user's own network; that is the `connections` skill and the `## People to ask` section. The two meet in the `link:` field.

## Step 0. Read the user's notes

Read `agent-notes/hiring-team.md` in the data folder if it exists. Its rules add to this skill and win where they differ.

## Start

1. Run `pnpm jh team clues <posting.md>`. It prints the job board's team and department, "reporting to" sentences, `#LI-` recruiter tags, the company's existing team blocks and People to ask routes, and ready search links. When the company file has a `linkedin:` id, the LinkedIn links carry the company filter. When it has none, find it with one company people search (the `currentCompany` value in the result URL) and save it as `linkedin: <id>` in the company front matter.
2. Read the company file. If a `### <team>` block already covers this posting's team, refresh it instead of making a new one. Sibling postings (same team, other level or location) share one block.

## Source ladder

Work down the list. Stop for a team when it has a `likely` or better manager, a recruiter, and two or three team members, or after two passes that find nothing new.

Signed-in LinkedIn search gives dated titles and warm links that public web sources do not. Web sources give hooks (posts, talks, commits) but rarely a `likely` manager. Do step 2 first when Chrome is available.

1. **Posting and job board.** Named team or product, "reporting to the …" sentences, `#LI-XX1` tags (recruiter initials), "you'll work with …".
2. **LinkedIn, signed in (Claude in Chrome).** The user is signed in to LinkedIn in Chrome; the built-in browser shows only the guest view.
   - **Company people search.** Open `linkedin.com/company/<slug>/people/`, type a keyword in "Search associated members by keyword", and press Return. The result URL carries `currentCompany=["<id>"]`; reuse it with new keywords (`engineering manager`, the team or product name, `director`). Read pages 1–2. Each card has a dated summary ("Engineering Manager at X since 2025-09, …") and "<name> is a mutual connection". Search results do not count as profile views.
   - **Job page "In your network".** Open the posting on LinkedIn (`/jobs/view/<id>/`). "Meet the hiring team" shows only on jobs posted on LinkedIn; ATS jobs say "Responses managed off LinkedIn". "People you can reach out to → Show all" lists 1st-degree connections, company alumni (from the user's past employers), and school alumni at the company. Record them in `### All teams` as `insider`.
   - Read cards with page text or one script that pairs each `/in/<slug>` link with its "since" line. Tool output that contains a query string comes back blocked; strip `?`, `=`, `&`.
   - Do not open profiles unless a card is not enough. Follow any no-profile rule in the user's notes.
3. **Employer pages.** Engineering blog bylines, team and leadership pages, changelogs and release notes, docs authors, careers-page stories, press releases on new leaders. These give the best `hook`.
4. **Public work.** GitHub org members and top committers on the product's repos, conference and meetup speaker pages, podcasts, YouTube talks.
5. **Search-engine X-ray.** `site:linkedin.com/in "<company>" ("engineering manager" OR director) "<team or product>"`. Search engines often ignore `site:`; a snippet is a lead with "date unknown".
6. **Social.** X and Bluesky bios and posts that name the team. Personal sites.
7. **Aggregators.** The Org, Crunchbase people, RocketReach public pages. Leads only. The Org states 42% accuracy for manager links on unverified charts, and a pilot found a wrong start date there.
8. **The user's network.** Run the 1st- and 2nd-degree searches from the `connections` skill (live LinkedIn sweep) unless `data/linkedin-network.json` has the company from the last 30 days. A person who is 1st or 2nd degree gets `link:` with the mutual connection's name. Check the user's contacts system (`people_url` in `profile/target.md`), if any, for relationship facts. An old LinkedIn export is a fallback only.

## Confidence

| Level | Evidence needed |
| --- | --- |
| `confirmed` | The posting names the person, LinkedIn lists them on the hiring team, or the person says so in public |
| `likely` | A dated current source gives a title or summary that names this team or product. A signed-in LinkedIn search card with a "since" date counts. |
| `possible` | The right title at the company, but the team is not clear; or a team match from an undated snippet |
| `guess` | Inferred from org shape: the only manager in the area, a skip-level, a recent hire's manager |

Aggregators alone reach `possible` at most. A shared employer never proves two people know each other.

## Format

In the company file, after `## People to ask` (or at the end of the body):

```markdown
## Hiring teams

### Control Plane
- postings: full-stack-software-engineer-control-plane
- org: Engineering › Cloud › Control Plane · posting text, 2026-11-15
- checked: 2026-11-15
- searched: posting, LinkedIn guest view, X-ray, blog, GitHub
- gap: No recruiter found.

- [Jane Doe](https://www.linkedin.com/in/janedoe) · Engineering Manager, Cloud Control Plane
  - role: hiring-manager
  - confidence: likely
  - evidence: LinkedIn people search, signed in, 2026-11-15: Engineering Manager since 2025-09, Cloud Control Plane; blog byline "Scaling the console", 2026-08
  - reach: https://www.linkedin.com/in/janedoe · https://x.com/janedoe
  - link: none
  - hook: Wrote "Scaling the console", 2026-08
```

- Team fields: `postings` (comma list of posting slugs in this company folder), `org`, `checked` (required), `searched`, `gap`.
- Map only the teams you researched. A posting with no team block shows as "not mapped" in the app; do not write empty blocks.
- `### All teams` holds people who apply to every posting at the company: an engineering-wide recruiter, a VP, and `insider`s. It has no `postings:` line. Do not repeat these people in each team.
- Person bullet: `- [Name](public profile URL) · current title`, or `- Name · title` when no profile URL exists.
- Person fields: `role`, `confidence`, and `evidence` are required. `reach`, `link`, `hook` are optional.
- Roles: `hiring-manager` (a candidate for the role's manager), `recruiter`, `skip-level` (the manager's manager or above), `team-member`, `partner` (product, design, or a peer manager on a partner team), `insider` (works at the company off this team; a way in, such as a LinkedIn connection or alumnus).
- `reach` holds public profile URLs only: LinkedIn, X, Bluesky, GitHub, a personal site. Never an email address or phone number.
- `link`: `none`, or how the user connects: a link to the user's contacts system record and the evidence, for example `[Jane Roe](<people_url>…) works here · People to ask`.
- Put each posting's slug in exactly one team's `postings:` list. That list is the only link; postings carry no team key. `pnpm jh check` checks that every slug names a posting in `postings/<company>/`.
- Order people: manager candidates first (best confidence first), then recruiter, then team members.

## Quiet rules

- Never send a message, follow, like, connection request, or InMail. The user does all outreach.
- LinkedIn: use Claude in Chrome, where the user is signed in. Go slowly, a few searches per company, by hand. No scripted crawling or bulk paging. Profile views show the user's name unless the user set Private mode; never change that setting.
- No contact-data brokers. No emails or phone numbers in the repo.
- Cold candidates stay in the company file. Create a contacts-system record only after the user reaches out.
- Never write "contacted" or "replied" from research.

## Finish

Run `pnpm jh check`. For a run over several postings, write `research/<YYYY-MM-DD>-hiring-teams-<n>/README.md`: postings covered, counts per confidence level for managers, which sources paid off, and teams with no manager found. Add the run slug to each company's `research:`. If the data folder keeps a daily brief (`today/<date>.md`), add at most three questions for the user to the newest one, only ones research could not answer. If the data folder's `AGENTS.md` names a planning task or log for progress, record the run there.
