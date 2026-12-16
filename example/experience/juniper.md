---
id: juniper
kind: role
org: Juniper Labs
title: Software Engineer
start: 2018-06
end: 2021-02
location: Boulder, CO
summary: Front-end and API work on an inventory forecasting product for small retailers.
---

## Claims

### JUN-01 · Forecast explorer UI
- status: confirmed
- skills: angular, typescript, d3, data-viz
- themes: dashboards, user-facing
- source: Sam interview, 2026-12-03
- metric: Retail customers used it weekly to set reorder points
- basis: Customer success notes
- limits: Co-built with one other front-end engineer

Sam built the forecast explorer: a chart view where merchants compare predicted and actual demand per product and adjust reorder points.

Resume lines:
- Built an interactive forecast explorer that merchants used weekly to set reorder points.

### JUN-02 · Angular to React migration
- status: confirmed
- skills: react, typescript, migration
- themes: platform, leadership
- source: Sam interview, 2026-12-03
- metric: Migrated about 60 screens over 7 months with no feature freeze
- basis: Release notes
- limits: Sam led the plan; four engineers did the work

Sam planned and led a screen-by-screen migration from AngularJS to React, running both frameworks side by side behind one shell.

Resume lines:
- Led a seven-month, screen-by-screen migration of about 60 screens from AngularJS to React with no feature freeze.

Open:
- What did the migration cost in bundle size during the overlap?
  - answer: Roughly 140 KB gzip extra for about five months. Dropped after the last screen moved.

### JUN-03 · A/B experiment framework
- status: draft
- skills: react, node, experimentation
- themes: product, growth
- source: Sam interview, 2026-12-03
- metric: Ran about 20 experiments in a year
- basis: Sam's recollection
- limits: Needs numbers from the team

Sam built a small experiment framework: assignment in the API, exposure logging, and a React hook for variants.

Resume lines:
- Built an experiment framework with API-side assignment and a React variant hook; the team ran about 20 tests in a year.

Open:
- What was the biggest win from an experiment?

### JUN-04 · Test and CI overhaul
- status: confirmed
- skills: testing, ci, playwright
- themes: quality, platform
- source: Sam interview, 2026-12-03
- metric: CI time fell from 38 to 14 minutes
- basis: CI dashboard
- limits: Shared the work with a platform engineer

Sam split a slow test suite into parallel shards, replaced flaky end-to-end tests with component tests, and added Playwright for the critical flows.

Resume lines:
- Cut CI time from 38 to 14 minutes by sharding tests and replacing flaky end-to-end checks.

### JUN-05 · Inventory sync service
- status: confirmed
- skills: node, postgres, api-design
- themes: backend
- source: Sam interview, 2026-12-03
- metric: Synced 2M product records nightly
- basis: Job logs
- limits: Did not design the schema

Sam built the nightly sync that imports product records from retailer systems, with retries and a per-retailer error report.

Resume lines:
- Built a nightly sync service for about 2M product records with retries and per-retailer error reports.
