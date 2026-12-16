# Work evidence check (run on the work machine)

Read `agent-notes/prompt-work-evidence.md` in the data folder first, if it exists. It holds the user's question list and rules for this prompt.

The user runs this prompt in a coding agent on a current-employer machine. The agent reads the employer's repos and PR history and writes one short report. The user reads the report, removes anything confidential, and pastes what is left into a job-hunt session. The job-hunt agent folds it into the matching `experience/<context>.md` file.

The data folder never touches work systems. Work content reaches it only through the user.

## Prompt

Fill the bracketed parts from the claims' `Open:` questions and the user's code host account.

```text
You are helping me record facts about my own work for my personal notes. Read only. Do not change, commit, push, comment, or message anything.

Use the repos and PR history you can reach as me (GitHub user [account]). For each question below, answer from git log, git blame, PR bodies, and files. Give the evidence for each answer: repo, path, PR number, or commit, with dates. If the repo cannot answer a question, write "not in repo" and move on. Do not guess.

Rules for the report:
- Describe only my work. Name no other person; write "a teammate".
- No customer names, no secret values, no internal URLs, no code.
- Mark any number that may be confidential (customer counts, usage, eval pass rates, error volumes) with [CONFIDENTIAL?] so I can decide.
- Keep each answer to 1–3 sentences plus its evidence.

Questions:

1. [One question per open item. Ask which parts are the user's, which tests exist, which PRs show the work, and which measured results exist.]

Write the report as Markdown with one "## Q<n>" section per question.
```

## After the report comes back

Paste the cleaned report into a job-hunt session and ask to fold it. The agent adds each fact to its claim with `source: work evidence report, <date>`, clears the matching `Open:` item, and keeps every number the user marked confidential out of `Resume lines`.
