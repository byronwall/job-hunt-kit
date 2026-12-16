// Links that open a new ChatGPT desktop (Codex) thread in this repo with a prompt, and the posting in
// Codex's browser. The app's "Apply in Codex" button and `jh codex` both use them.
export const applyPrompt = (path: string) =>
  `read the job-hunt kit's docs/prompts/application-worker.md (AGENTS.md here names the kit folder) and follow its kickoff for ${path}. Check the employer’s application limits before drafting. I review the resume and free-text answers, and I press Submit.`;

export function codexLink(root: string, prompt: string, browserUrl?: string) {
  const q = new URLSearchParams({ path: root, prompt });
  if (browserUrl) q.set("browserUrl", browserUrl);
  return `codex://threads/new?${q.toString().replace(/\+/g, "%20")}`;
}

// Claude Code: claude-cli://open?cwd=&q= opens a terminal in the data folder with the prompt filled in; the user
// presses Enter. The handler registers after the first interactive `claude` session. q holds at most 5,000 characters.
export function claudeLink(root: string, prompt: string) {
  return `claude-cli://open?cwd=${encodeURIComponent(root)}&q=${encodeURIComponent(prompt.slice(0, 5000))}`;
}
