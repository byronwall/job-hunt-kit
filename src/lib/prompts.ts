// Prompts that hand work to an agent (Claude Code or Codex), and the next steps the folder's state calls for.
// Pure: the app reads the index from the store, and `jh next` builds it on the server. One function, two views.
import type { Claim, Context, Index, Item } from "./types.ts";
import { applyPrompt } from "./codex.ts";

export type Prompt = { id: string; label: string; text: string };

// Each prompt names the data folder, so it still works when pasted into an agent opened somewhere else.
export const inFolder = (root: string, text: string) => `In my job-search folder ${root}: ${text}`;

export const prompts = {
  setup: (root: string): Prompt => ({
    id: "setup",
    label: "Set up my profile",
    text: inFolder(root, "use the setup skill. Ask me for my resume file and what I want next, then fill in my profile and claims."),
  }),
  interview: (root: string): Prompt => ({
    id: "interview",
    label: "Tell the agent about my work",
    text: inFolder(root, "use the evidence-interview skill. Ask me short questions to add or sharpen claims about my work, starting with open questions and gaps."),
  }),
  research: (root: string): Prompt => ({
    id: "research",
    label: "Find jobs",
    text: inFolder(root, "ask me what kind of roles or companies to look at, then use the research-run skill to find postings that fit profile/target.md."),
  }),
  fitCheck: (root: string, path: string): Prompt => ({ id: "fit-check", label: "Check fit", text: inFolder(root, `use the fit-check skill on ${path}.`) }),
  resume: (root: string, path: string): Prompt => ({
    id: "draft-resume",
    label: "Draft a resume",
    text: inFolder(root, `use the draft-resume skill for ${path}. Start from the closest earlier resume (pnpm jh resumes near ${path}).`),
  }),
  review: (root: string, path: string): Prompt => ({ id: "resume-eval", label: "Review the resume", text: inFolder(root, `use the resume-eval skill on ${path}: a blind screen and an honesty check.`) }),
  apply: (root: string, path: string): Prompt => ({ id: "apply", label: "Fill in the application", text: inFolder(root, applyPrompt(path)) }),
  answer: (root: string, path: string): Prompt => ({ id: "answer", label: "Answer a question", text: inFolder(root, `use the answer-question skill for ${path}. Ask me to paste the question.`) }),
  prep: (root: string, path: string): Prompt => ({ id: "interview-prep", label: "Prepare for the interview", text: inFolder(root, `use the interview-prep skill for ${path}.`) }),
  followUp: (root: string, path: string): Prompt => ({ id: "follow-up", label: "Draft a follow-up", text: inFolder(root, `use the follow-up skill for ${path}. Draft only; I send every message myself.`) }),
  email: (root: string): Prompt => ({ id: "reconcile-email", label: "Check my email for replies", text: inFolder(root, "use the reconcile-email skill to match replies in my inbox to my applications.") }),
  audit: (root: string): Prompt => ({ id: "audit", label: "Audit my profile", text: inFolder(root, "audit my LinkedIn profile and personal site with the job-hunt kit's docs/prompts/presence-audit.md. Ask me for the links first.") }),
  foldWork: (root: string, path: string): Prompt => ({
    id: "fold-work",
    label: "Fold in a work report",
    text: inFolder(root, `fold a work evidence report into ${path}, as the job-hunt kit's docs/prompts/work-evidence.md says under "After the report comes back". I paste the report next. I already removed anything confidential.`),
  }),
  next: (root: string): Prompt => ({ id: "next", label: "What should I do next?", text: inFolder(root, "use the next skill: run pnpm jh next, show me the steps, and start the first one when I agree.") }),
};

export type Step = { why: string; prompt?: Prompt; href?: string; path?: string };

const LIVE = ["shortlist", "applied", "talking", "interviewing", "offer"];
const fitChecked = (p: Item) => !!p.measures?.reqs.total && !p.measures.reqs.draft;

// The next steps for this folder, most useful first. The home page shows them; `jh next` prints them.
export function nextSteps(ix: Index): Step[] {
  const root = ix.root;
  if (ix.setup) return [{ why: "Your profile is still the blank template. An agent reads your resume and fills it in.", prompt: prompts.setup(root) }];
  const steps: Step[] = [];
  const confirmed = ix.claims.filter((c) => c.status === "confirmed").length;
  if (confirmed < 10) steps.push({ why: `${confirmed} confirmed claim${confirmed === 1 ? "" : "s"} about your work. Fit checks and resumes need about 10 to be useful.`, prompt: prompts.interview(root) });

  const postings = ix.items.filter((i) => i.kind === "posting");
  const open = postings.filter((p) => !["dropped", "closed", "rejected", "ghosted"].includes(p.status));
  if (!open.length) steps.push({ why: "No open postings yet.", prompt: prompts.research(root) });

  const resumes = new Set(ix.items.filter((i) => i.kind === "resume" && i.status !== "retired").map((i) => i.target));
  const short = postings.filter((p) => p.status === "shortlist");
  const unchecked = short.find((p) => !fitChecked(p));
  if (unchecked) steps.push({ why: `You shortlisted ${unchecked.title}; it has no fit check.`, prompt: prompts.fitCheck(root, unchecked.path), path: unchecked.path });
  const noResume = short.find((p) => fitChecked(p) && !resumes.has(p.path) && p.fit !== "poor");
  if (noResume) steps.push({ why: `${noResume.title} is checked and has no resume.`, prompt: prompts.resume(root, noResume.path), path: noResume.path });
  const ready = short.find((p) => resumes.has(p.path));
  if (ready) steps.push({ why: `${ready.title} has a resume and is not applied yet.`, prompt: prompts.apply(root, ready.path), path: ready.path });
  const today = new Date().toISOString().slice(0, 10);
  const round = postings.find((p) => LIVE.includes(p.status) && p.interviews?.some((iv) => iv.date >= today && !iv.prep));
  if (round) steps.push({ why: `${round.title} has an interview coming with no prep.`, prompt: prompts.prep(root, round.path), path: round.path });

  const fresh = postings.filter((p) => p.status === "new").length;
  if (fresh) steps.push({ why: `${fresh} new posting${fresh === 1 ? "" : "s"} to triage: shortlist or drop each one.`, href: "/postings?status=new" });
  if (open.length && !fresh && !short.length) steps.push({ why: "Nothing is waiting on you. Find more postings.", prompt: prompts.research(root) });
  return steps;
}

// Questions for a role with no open ones left: what a work repo can show about the user's part.
const WORK_QUESTIONS = [
  "Which repos, features, and services did I build or own? List the 5–8 biggest, with dates.",
  "For each one, which parts are mine, and which PRs show them?",
  "Which tests, docs, or design notes did I write for them?",
  "Which measured results (speed, size, adoption, error rates) appear in PRs, docs, or files in the repo?",
];

// The work-evidence prompt (docs/prompts/work-evidence.md). It runs in a coding agent on the work
// computer, not in the data folder, so it names no folder. One question per unanswered Open: item in
// the role's claims, else WORK_QUESTIONS. The app's Claims page and `jh work-prompt` both show it.
export function workEvidence(ctx: Context, claims: Claim[]): string {
  const open = claims.flatMap((c) => c.open.filter((_, i) => !c.answers[i]?.trim()).map((q) => `${q} (claim: ${c.title})`));
  const qs = (open.length ? open : WORK_QUESTIONS).map((q, i) => `${i + 1}. ${q}`).join("\n");
  return `You are helping me record facts about my own work as ${ctx.title} at ${ctx.org}, for my personal notes. Read only. Do not change, commit, push, comment, or message anything.

Use the repos and PR history that the GitHub account signed in here can reach. For each question below, answer from git log, git blame, PR bodies, and files. Give the evidence for each answer: repo, path, PR number, or commit, with dates. If the repos cannot answer a question, write "not in repo" and move on. Do not guess.

Rules for the report:
- Describe only my work. Name no other person; write "a teammate".
- No customer names, no secret values, no internal URLs, no code.
- Mark any number that may be confidential (customer counts, usage, eval pass rates, error volumes) with [CONFIDENTIAL?] so I can decide.
- Keep each answer to 1–3 sentences plus its evidence.

Questions:

${qs}

Write the report as Markdown with one "## Q<n>" section per question.`;
}
