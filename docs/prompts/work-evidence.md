# Work evidence check (run on the work machine)

Read `agent-notes/prompt-work-evidence.md` in the data folder first, if it exists. It holds the user's question list and rules for this prompt.

The user runs this prompt in a coding agent on a current-employer machine. The agent reads the employer's repos and PR history as the GitHub account signed in there, and writes one short report. The user reads the report, removes anything confidential, and pastes what is left into a job-hunt session. The job-hunt agent folds it into the matching `experience/<context>.md` file.

The data folder never touches work systems. Work content reaches it only through the user.

## Get the prompt

`workEvidence()` in `src/lib/prompts.ts` builds the prompt for one role. It asks one question per unanswered `Open:` item in that role's claims, or a general set when there are none. It tells the work agent to read only, to name no other person, to leave out customer names, secrets, internal URLs and code, and to mark numbers that may be confidential with `[CONFIDENTIAL?]`.

- In the app: Claims, pick the role, then **Ask your work GitHub**, then **Copy**.
- In a terminal: `pnpm jh work-prompt <role>`. The role is the `id` of an `experience/` file with `kind: role`.

Add the questions from `agent-notes/prompt-work-evidence.md` before you hand the prompt over, if that file has any.

## After the report comes back

Paste the cleaned report into a job-hunt session and ask to fold it. The app's **Fold in a work report** button opens that session. The agent adds each fact to its claim with `source: work evidence report, <date>`, clears the matching `Open:` item, and keeps every number the user marked confidential out of `Resume lines`.
