#!/bin/sh
# Make a new data folder for the job-hunt kit.
# Usage: scripts/new-data-folder.sh <path> [--example]
#   Default: a blank folder from template/. The setup skill fills it in from your resume.
#   --example: a copy of example/, a fictional person, to look around first.
set -e
dest=$1
[ -n "$dest" ] || { echo "usage: $0 <path> [--example]"; exit 1; }
[ ! -e "$dest" ] || { echo "$dest already exists"; exit 1; }
kit=$(cd "$(dirname "$0")/.." && pwd)
src=$kit/template
[ "$2" = "--example" ] && src=$kit/example
cp -R "$src" "$dest"
cd "$dest"

# Agents find the kit's skills here, and AGENTS.md names the kit folder.
mkdir -p .agents .claude
ln -s "$kit/skills" .agents/skills
ln -s "$kit/skills" .claude/skills
printf '@AGENTS.md\n' > CLAUDE.md
awk -v kit="$kit" '/^Machinery:/ { print "Machinery: " kit " (code, skills, prompts). Read " kit "/AGENTS.md for formats, CLI, and app."; next } { print }' AGENTS.md > AGENTS.md.tmp
mv AGENTS.md.tmp AGENTS.md

# pnpm jh, pnpm dev, and pnpm resume-pdf run the kit on this folder.
cat > package.json <<JSON
{
  "private": true,
  "type": "module",
  "scripts": {
    "jh": "node $kit/scripts/jh.ts",
    "dev": "JH_ROOT=\$PWD pnpm -C $kit dev",
    "resume-pdf": "node $kit/scripts/resume-pdf.ts"
  }
}
JSON
printf 'node_modules/\ncache/\ntmp/\n.env\n.DS_Store\n' > .gitignore
git init -q
echo "Made $dest. Next: open it in Claude Code or Codex and say \"use the setup skill\"."
