---
name: next
description: Tell the user what to do next in their job search and start it. Runs `pnpm jh next`, which reads the data folder's state (profile, claims, postings, resumes, interviews), shows the steps, and hands off to the right skill. Use when the user asks "what next?", "what should I do?", "where was I?", or seems unsure which skill to use.
---

# Next

0. Read `agent-notes/next.md` in the data folder if it exists. Its rules add to this skill and win where they differ.
1. Run `pnpm jh next` in the data folder. It prints numbered steps, most useful first. Each step has a reason, a posting path when it is about one posting, and the prompt for an agent.
2. Show the user the steps in plain words: one line each, without the prompt text.
3. Ask which one to start, with the first as the default. When the user agrees, follow that step's prompt here: it names the skill to use.
4. A step marked "In the app" is the user's own work, such as triaging new postings. Tell them where it is: the app's address and the page.
5. If the output says the profile is still the template, use the `setup` skill first.
