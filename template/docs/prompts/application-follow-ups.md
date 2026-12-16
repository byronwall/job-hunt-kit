# Application follow-ups

Open steps that employers asked for after an application. The `reconcile-email` skill adds them. The batch orchestrator reads this file at startup, and each batch kickoff lists the open items.

- `worker`: a worker can do it under the batch rules (an ATS account, voluntary self-identification, an EEO survey). The orchestrator dispatches one worker per item, ahead of the queue. It does not count as a new application.
- `user`: only the user can do it (an assessment, a personality test, a scheduling reply). The orchestrator lists it in its first status report and dispatches nothing.

When an item is done, check it, add the date, and log it on the posting with `pnpm jh log`.

Item format:

```markdown
- [ ] worker · Company · `postings/<company>/<slug>.md` — What the employer asked for, from which email and date.
```

## Open

