---
kind: gaps
updated: 2026-12-10
---

# Gaps

Known weak areas. A gap is not proof of inability.

### GAP-01 · Large-scale distributed systems
- status: open
- closest: ACME-02

Postings for platform roles ask for systems with millions of users. Sam's largest system served about 4,000 daily users.

Open:
- Did any Acme service handle bursts larger than normal daily load?
  - answer: Yes, the 2025 carrier replay; see ACME-02.

### GAP-02 · No production Go or Rust
- status: open
- closest: ACME-02

Back-end postings for platform and data roles ask for Go or Rust. Sam writes Node.js and TypeScript services and has used Go only in side scripts.

Open:
- Is there a small Go or Rust service Sam could build to have something to show?

### GAP-03 · LLM-powered product features
- status: open
- closest: PROJ-02

AI product roles ask for shipped LLM features. Sam has built none in production. He has prototyped a chat view in a side project.

Open:
- Would Sam want AI-feature roles at all, or only roles where charts and reports lead?
