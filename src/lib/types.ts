// Shared shapes between the server routes and the pages.
import type { Facts } from "./facts.ts";
import type { Measures } from "./measures.ts";
import type { LengthTest } from "./resume-length.ts";
import type { AppAnswer, Contact, Interview, Interviewer, LogEntry, Near, Person, Practice, Route, Team } from "./store.ts";

export type { AppAnswer, Contact, Interview, Interviewer, LogEntry, Near, Person, Practice, Route, Team };
// How the user can reach a company: a checked route (current job or connector), only an old snapshot,
// a check that found no route, or "" when nobody has checked.
export type Reach = "checked" | "snapshot" | "none" | "";

export type Claim = {
  id: string;
  title: string;
  status: string;
  skills: string[];
  themes: string[];
  fields: Record<string, string>;
  text: string;
  lines: string[];
  open: string[];
  answers: string[]; // The user's answers to open questions, by index; an agent folds them into the claim
  context: string;
  path: string;
};

export type Context = { id: string; kind: string; org: string; title: string; start: string; end: string; path: string };

export type Item = {
  kind: "company" | "posting" | "research" | "source" | "resume" | "review" | "audit";
  path: string;
  slug: string;
  title: string;
  company?: string;
  companyName?: string;
  fit: string;
  status: string;
  why: string;
  remote: string;
  date: string;
  comp?: string;
  research: string[];
  flags: string[];
  dealbreakers?: Record<string, string>;
  url?: string;
  measures?: Measures;
  summary?: string; // research runs: the first lines of ## Summary
  facts?: Facts; // companies
  size?: string;
  stage?: string;
  tags?: string[]; // companies
  routes?: Route[]; // companies: ## People to ask
  teams?: Team[]; // companies: ## Hiring teams
  reach?: Reach; // companies, and postings from their company
  todo?: { open: number; total: number }; // audits and reviews: unchecked and total action items
  target?: string; // resumes: the posting path
  base?: string; // resumes: the earlier resume this one started from
  angle?: string; // resumes: the positioning this version takes
  resumes?: string[]; // reviews: the resumes reviewed
  score?: number; // reviews: the reviewer's 1-10 screen score
  type?: string; // reviews: screen | honesty | outside | process
  applied?: string; // postings: date applied
  via?: string; // postings: the ATS or route the application went through
  source?: string; // postings: where the posting was found (greenhouse, ashby, web, ...)
  resume?: string; // postings: the resume sent
  log?: LogEntry[]; // postings and companies: ## Log
  interviews?: Interview[]; // postings: ## Interviews, oldest first
  answered?: number; // postings: questions in ## Application answers
};

export type Index = {
  claims: Claim[];
  contexts: Context[];
  profile: Claim[]; // answers and gaps
  items: Item[];
  floor: number; // base salary floor from profile/target.md
  root: string; // absolute path of the data folder, for agent links
  setup: boolean; // profile/target.md is missing or still the template (`setup: todo`)

  lengthTest: LengthTest | { error: string } | null; // the resume length test; null when it is off and nothing was drawn
  queue: Queued[]; // research runs proposed in prompts/research-queue.md, not yet run
};

export type Queued = { title: string; why: string; slug: string; tag: string; request: string; command: string; group: string; recorded: string };

export type Req = { requirement: string; status: string; claims: string[]; note: string };
export type Task = { line: number; done: boolean; text: string; section: string; html?: string };
export type DocView = { path: string; meta: Record<string, any>; html: string; lead?: string; links?: string; reqs: Req[]; draft: Req[]; measures?: Measures; tasks?: Task[]; log?: LogEntry[]; near?: Near[]; answers?: AppAnswer[]; drafts?: AppAnswer[]; outreach?: Contact[]; interviews?: Interview[] }; // draft: the Jev quick-pass table
export type Hit = { type: string; title: string; path: string; id?: string; score: number; snippet: string; fit?: string };
