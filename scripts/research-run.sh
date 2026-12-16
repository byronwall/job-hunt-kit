#!/bin/zsh
# Usage: run.sh <slug> <tag> <request>
# Runs one research run on Codex in the data folder (JH_ROOT, else the current folder).
slug=$1
tag=$2
request=$3
dir=${JH_ROOT:-$PWD}
kit=${0:A:h:h}
out=$dir/tmp/research-batch
mkdir -p "$out"
prompt="You are running one research run in the user's job-search data folder (the current directory). The user's request: \"${request}\"

Follow ${kit}/skills/research-run/SKILL.md exactly. Read AGENTS.md here and ${kit}/AGENTS.md (file formats) and profile/target.md (deal-breakers and red flags) first.
- Run slug: ${slug}. Create research/${slug}/README.md first.
- Tag every feed you add with: --tag ${tag}. Use pnpm jh feeds probe, feeds add, feeds pull, feeds scan <terms> --any --tag ${tag} --fit, and posting add --research ${slug}.
- Goal: about 10 good postings (pass location, pay, and senior IC level, fit strong or maybe). Search in rounds, one new angle each. Stop at about 10, or after 3 rounds in a row add no new good posting. Do not pad to a count. A thin market is a finding.
- Save good postings and near-misses (pass location and pay, but fail on skills, stack, or scope). Do not save jobs that fail location or pay: list them in the README filter table instead.
- Fit pass: set fit, fit_why, dealbreakers, and red_flags for every saved posting. Run the full fit-check skill on the 3-5 strongest good postings and 1-2 near-misses. Never set or change status:. New postings stay new.
- README order: Top picks, Summary, Filter funnel (counts per stage and the filtered-jobs table; name the filter that blocks the most), Near-misses, Method (rounds and why you stopped), Open questions.
- Other research runs may work in this repo at the same time. If a companies/ file already exists, do not rewrite it: only add ${slug} to its research: list and append one note line that starts with ${slug}. Never edit experience/, profile/, resumes/, src/, scripts/, or other runs' research folders. Do not run git commands.
- Never contact anyone, apply, or post. No private contact details. Quotes under 15 words. Quote every YAML title.
- Finish with pnpm jh triage --research ${slug} --write and pnpm jh evidence --research ${slug} --write, then pnpm jh check, and fix errors in your own files. Set the README status: done.
Reply with: the funnel counts, good postings found and how many rounds it took, why you stopped, the 5 strongest postings with links and one-line why, and the filter that blocks the most."
codex exec -m gpt-5.6-sol --skip-git-repo-check -s workspace-write \
  -c sandbox_workspace_write.network_access=true -c web_search=live \
  -C "$dir" -o "$out/${slug}.md" "$prompt" < /dev/null > "$out/${slug}.log" 2>&1
echo "$slug exit $?"
