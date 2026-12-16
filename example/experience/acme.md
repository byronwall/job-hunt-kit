---
id: acme
kind: role
org: Acme Logistics
title: Senior Software Engineer
start: 2021-03
end: present
location: Remote
summary: Full-stack work on the shipment tracking web app.
---

## Claims

### ACME-01 · Reporting dashboard in React
- status: confirmed
- skills: react, typescript, d3, data-viz
- themes: dashboards, user-facing
- source: Sam interview, 2026-12-01
- metric: Export-related support tickets fell from about 30 to about 8 a month
- basis: Support team's monthly ticket report
- limits: A designer owned the visual design

Sam built the customer reporting dashboard in React and TypeScript, with D3 charts and CSV export. Customers had asked support for weekly spreadsheets. After launch they pulled the data themselves.

Resume lines:
- Built a React and TypeScript reporting dashboard with D3 charts that cut export support tickets by about 70%.

### ACME-02 · Tracking event API
- status: confirmed
- skills: node, postgres, api-design
- themes: backend
- source: Sam interview, 2026-12-01
- metric: About 4,000 daily users
- basis: Product analytics
- limits: Did not own the database operations

Sam designed the Node.js API that serves shipment tracking events from Postgres, with cursor paging and caching for the busiest queries.

Resume lines:
- Designed a Node.js and Postgres tracking API with cursor paging for about 4,000 daily users.

Open:
- Did the API ever see a traffic burst well above the daily norm, such as a carrier outage replay?
  - answer: Yes. In March 2025 a carrier replayed about six hours of events at once. The cache and cursor paging held; p95 stayed under 400 ms. Sam added a rate limit on the ingest route afterwards.

### ACME-03 · Shared chart component library
- status: confirmed
- skills: react, typescript, d3, design-systems
- themes: dashboards, platform
- source: Sam interview, 2026-12-02
- metric: Adopted by 4 product teams in about 9 months
- basis: Internal adoption tracker
- limits: Sam wrote the components; a design lead set the tokens

Sam extracted the dashboard charts into a shared library with line, bar, and map components, a theming layer, and Storybook docs. Other teams swapped their one-off charts for it.

Resume lines:
- Extracted a shared React chart library with theming and docs that four product teams adopted within nine months.

Open:
- How many one-off chart implementations did the library replace?
  - answer: About eleven, counted from a grep of the monorepo before and after.

### ACME-04 · Async CSV export pipeline
- status: confirmed
- skills: node, postgres, queues, performance
- themes: backend, performance
- source: Sam interview, 2026-12-02
- metric: Exports of 500K rows finish in under 2 minutes; the web request no longer times out
- basis: Job logs
- limits: Used the company's existing queue service

Large exports used to run inside the web request and time out. Sam moved them to a background job that streams rows to object storage and emails a link.

Resume lines:
- Moved large CSV exports to a streaming background job, so 500K-row exports finish in under two minutes without request timeouts.

Open:
- What was the largest export a customer ran after the change?

### ACME-05 · Mentoring and code review
- status: confirmed
- skills: mentoring, code-review
- themes: leadership
- source: Sam interview, 2026-12-02
- metric: Mentored 3 engineers, 2 promoted
- basis: Sam's account; promotions confirmed by the manager
- limits: Not a formal lead role

Sam reviews most front-end pull requests on the team and pairs weekly with two newer engineers. Two of the three he has mentored since 2022 were promoted.

Resume lines:
- Mentored three engineers through code review and weekly pairing; two were promoted.

### ACME-06 · Carrier webhook ingestion
- status: draft
- skills: node, queues, webhooks
- themes: backend, integrations
- source: Sam interview, 2026-12-02
- metric: Handles events from 14 carriers
- basis: Sam's account
- limits: Needs a second pass on ownership

Sam extended the webhook ingestion service to accept events from new carriers, with signature checks and idempotent writes.

Resume lines:
- Extended a webhook ingestion service to 14 carriers with signature checks and idempotent writes.

Open:
- Which carriers did Sam add, and which part of the service did he write himself?
- Was there an on-call page tied to this service?
  - answer: Rarely. Two pages in 18 months, both carrier outages.
