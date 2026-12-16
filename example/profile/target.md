---
kind: target
updated: 2026-12-10
roles:
  - product engineer
  - full-stack engineer
level: senior IC
salary_floor: 150000
employment: full-time
location:
  remote: preferred
  hybrid: Denver area only
dealbreakers:
  - base salary below $150K
  - contract or consulting only
  - onsite, or hybrid outside Denver
  - people-manager track
red_flags:
  - heavy on-call
  - regular travel
prefer:
  - React or TypeScript front end
  - data products or developer tools
# Jev triage reads these. home_city and home_state set the hybrid area; local_match (a regex) is optional.
triage:
  about: "A senior full-stack engineer who lives near Denver, Colorado, USA. They want a full-time senior individual-contributor role."
  works_from: "Remote anywhere in the US, or a hybrid office in the Denver area."
  home_city: Denver
  home_state: Colorado
  local_match: "denver|boulder|aurora|\\bcolorado\\b|,\\s*CO\\b"
# scripts/resume-pdf.ts adds the LinkedIn link to the contact line and links bold project names.
resume_links:
  linkedin: linkedin.com/in/sam-rivera-example
  projects:
    Trailhead: https://example.com/trailhead
    Chartlet: https://example.com/chartlet
# Optional: the URL prefix of your contacts system. `jh check` then requires People to ask links under it.
people_url: https://contacts.example.com/people/
resume_projects:
  featured:
    Trailhead: [PROJ-01]
  optional:
    Chartlet: [PROJ-02]
    Pantry Log: [PROJ-03]
  hidden:
    Tideline: [PROJ-04]
---

# Target

Sam wants a senior product or full-stack role on a small team that ships to real users.
