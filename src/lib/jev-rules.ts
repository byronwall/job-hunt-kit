// Jev questions, thresholds, and the truth table for job postings. Pure: no file or network access,
// so the app can import it too. All wording lives here. Change a question -> bump VERSION.
// Follows .agents/skills/typesafe-ai: atomic questions, Nouls where several can be true, decisions in code.

export const MODEL = "jev-1.14.0";
export const VERSION = "v6";
export const YES = 0.7;
export const NO = 0.3;

// The candidate and home area, from the `triage:` block of profile/target.md. Jev reads them as state and in location().
//   about: one line on who the candidate is and what role they want.
//   works_from: where they can work.
//   home_city, home_state: the home area for hybrid roles (US only).
export type Home = { about: string; works_from: string; home_city: string; home_state: string };
export const owner = (h: Home) => ({ about: h.about, works_from: h.works_from });


export const noul = (instructions: string) => ({ type: "noul", instructions });
export const choice = (instructions: string, criteria: Record<string, string>) => ({ type: "choice", instructions, criteria });

// Nouls: high = yes. Each one is one judgment a person could make at a glance.
export const NOULS = {
  location_stated: "Does `job.location` or `job.text` say where the person hired can work from?",
  engineering_role: "Is `job` a software engineering role whose main work is writing production code? A sales engineer, solutions engineer, support engineer, designer, or product manager is not.",
  senior_level: "Does `job` ask for senior, staff, or principal level experience? An intern, new graduate, junior, or mid-level role does not.",
  junior_role: "Is `job` for an intern, a new graduate, or a junior engineer? A posting titled only \"Software Engineer\" with no stated level is not junior.",
  manager_role: "Is managing people a main duty of `job`?",
  contract: "Is `job` a contract, contract-to-hire, or consulting role rather than full-time employment?",
  user_facing: "Does the person in `job` build features that end users see and use in a web or desktop app?",
  ai_features: "Does the person in `job` build product features that use LLMs or AI agents?",
  platform_infra: "Is most of the work in `job` on infrastructure, an internal platform, or reliability?",
  data_engineering: "Is `job` mainly data engineering, such as building data pipelines, warehouses, or ETL?",
  backend_first: "Is most of the code the person in `job` writes back-end or server code?",
  years_5: "Does `job` ask for five or more years of professional experience?",
  years_8: "Does `job` ask for eight or more years of professional experience?",
  customer_facing: "Does the person in `job` spend a large part of the time with customers, as in sales engineering, solutions, or forward-deployed work?",
  ml_modeling: "Does the person in `job` train, tune, or research machine learning models?",
  on_call: "Does `job.text` say the role takes part in an on-call rotation or 24/7 operations?",
  go_java_main: "Is Go or Java the main programming language for `job`?",
  travel: "Does `job` require regular travel, such as visits to customers or sites every month? Travel to a company offsite once or twice a year is not regular travel.",
  native_mobile: "Does `job` require native iOS or Android development experience?",
  react_ts: "Does the person in `job` write front-end code in React, TypeScript, or SolidJS?",
  data_devtools: "Does the company in `job` sell a product for data, analytics, or developer tools?",
  viz: "Does the person in `job` build charts, dashboards, or data visualizations?",
  // Pay itself is read in code (comp field, then dollar ranges in the text). Jev only says whether pay is stated,
  // so a range code could not read shows up as "pay stated but not read".
  pay_stated: "Does `job.text` state a salary or pay range for the role?",
} as const;

export const location = (h: Home) =>
  choice(
    "Where can the person hired for `job` work from, based on `job.location` and `job.text`? Some remote roles list the states or countries they cannot hire in.",
    {
      remote_us: `Fully remote, and open to people who live in ${h.home_state} or anywhere in the US.`,
      local: `In an office or hybrid in the ${h.home_city}, ${h.home_state} area.`,
      remote_excludes_home: `Remote in the US, but the text says it cannot hire in ${h.home_state}, or lists the allowed states and ${h.home_state} is not one.`,
      office_elsewhere: `Onsite or hybrid at an office outside the ${h.home_city} area.`,
      outside_us: "Only open to people in countries other than the US.",
    },
  );


export type Answers = { location: string; pay: string; n: Record<keyof typeof NOULS, number> };
// The posting facts decide() reads in code. bigTech: the company file has the `big-tech` tag.
export type Post = { title: string; bigTech: boolean };

// Level at big tech (profile/target.md): target Senior (L5, E5) and the level below
// (L4, E4, Software Engineer II or III). A title above Senior is a level miss there; a mid-level title is in target.
// Title checks, not Jev questions: the title says the level plainly.
export const ABOVE_SENIOR = /\b(staff|principal|distinguished|fellow|architect|lead)\b/i;
export const MID_LEVEL = /\b(ii|iii|l4|e4|p2|p3|ic2|ic3|mid[- ]level)\b/i;

//   filtered: fails a deal-breaker or is out of scope; list it in the README, do not save.
//   near-miss: passes location and pay, but the work or stack is off; save it, it tests the resume.
//   good: save it; fit is strong or maybe.
export type Decision = {
  bucket: "good" | "near-miss" | "filtered";
  fit: "strong" | "maybe" | "poor";
  reason: string; // why filtered or near-miss; empty for good
  flags: string[]; // red flags
  open: string[]; // unsettled answers (between NO and YES)
  dealbreakers: { remote: string; salary: string; fulltime: string };
  score: number; // ranks within a bucket
};

export function decide(a: Answers, post: Post): Decision {
  // At big tech, a mid-level title is in target: Jev's junior answer does not count against it.
  const midOk = post.bigTech && MID_LEVEL.test(post.title);
  const n = midOk ? { ...a.n, junior_role: 0 } : a.n;
  const yes = (k: keyof Answers["n"]) => n[k] >= YES;
  const no = (k: keyof Answers["n"]) => n[k] < NO;
  const open = (Object.keys(n) as (keyof Answers["n"])[]).filter((k) => ["location_stated", "junior_role", "engineering_role", "contract", "manager_role"].includes(k) && n[k] >= NO && n[k] < YES);
  const placeOk = a.location === "remote_us" || a.location === "local" || no("location_stated");
  const dealbreakers = {
    remote: no("location_stated") ? "unknown" : placeOk ? "yes" : "no",
    salary: a.pay === "above_floor" ? "yes" : a.pay === "below_floor" ? "no" : "unknown",
    fulltime: yes("contract") ? "no" : no("contract") ? "yes" : "unknown",
  };
  const FLAG = { on_call: "on-call rotation", go_java_main: "Go or Java main language", travel: "regular travel" } as const;
  const flags = (Object.keys(FLAG) as (keyof typeof FLAG)[]).filter(yes).map((k) => FLAG[k]);
  // A red flag in the unsettled band is a "possible" flag: it blocks strong, but does not count toward near-miss.
  const maybeFlags = (Object.keys(FLAG) as (keyof typeof FLAG)[]).filter((k) => !yes(k) && !no(k)).map((k) => `possible ${FLAG[k]}`);
  const score = 0.3 * n.user_facing + 0.25 * n.ai_features + 0.2 * n.react_ts + 0.15 * n.data_devtools + 0.1 * n.viz - 0.15 * flags.length;
  const base = { flags: [...flags, ...maybeFlags], open, dealbreakers, score };
  const filtered = (reason: string): Decision => ({ ...base, bucket: "filtered", fit: "poor", reason });

  if (!placeOk) return filtered(a.location.replace(/_/g, " "));
  if (a.pay === "below_floor") return filtered("pay below floor");
  if (yes("contract")) return filtered("contract");
  if (yes("manager_role")) return filtered("people manager");
  if (no("engineering_role")) return filtered("not an engineering role");
  if (yes("junior_role")) return filtered("junior or intern role");
  if (yes("customer_facing")) return filtered("customer-facing role");
  if (yes("ml_modeling") && !yes("user_facing")) return filtered("ML modeling role");

  const productWork = yes("user_facing") || yes("ai_features");
  if (!productWork && yes("platform_infra")) return { ...base, bucket: "near-miss", fit: "poor", reason: "infrastructure work, little product scope" };
  if (yes("data_engineering") && !yes("user_facing")) return { ...base, bucket: "near-miss", fit: "poor", reason: "data engineering, little product scope" };
  const above = post.bigTech && post.title.match(ABOVE_SENIOR);
  if (above) return { ...base, bucket: "near-miss", fit: "poor", reason: `level miss: ${above[1].toLowerCase()} title at big tech, where the target is senior or the level below` };
  // Default rule: 8+ years of mostly back-end work is a level miss for a product engineer.
  if (yes("years_8") && yes("backend_first")) return { ...base, bucket: "near-miss", fit: "poor", reason: "8+ years of back-end work asked" };
  if (yes("native_mobile")) return { ...base, bucket: "near-miss", fit: "poor", reason: "native mobile required" };
  // Go or Java main is a flag, not a near-miss: the user would take the role, but the odds are lower.
  // As a flag it blocks strong and counts toward the two-flag near-miss below.
  if (flags.length >= 2) return { ...base, bucket: "near-miss", fit: "poor", reason: flags.join(", ") };

  // A 5+ years bar or a back-end-first role keeps a good posting at maybe.
  // At big tech the level below senior is in target, so a mid-level posting can be strong.
  const strong = (post.bigTech || !no("senior_level")) && productWork && (yes("react_ts") || yes("ai_features")) && a.pay === "above_floor" && !flags.length && !maybeFlags.length && !open.length && !yes("years_5") && !yes("backend_first");
  return { ...base, bucket: "good", fit: strong ? "strong" : "maybe", reason: "" };
}

// One plain line for fit_why, from the answers.
export function why(a: Answers, d: Decision): string {
  const work = [a.n.user_facing >= YES && "user-facing product work", a.n.ai_features >= YES && "AI features", a.n.react_ts >= YES && "React/TypeScript", a.n.viz >= YES && "data viz"].filter(Boolean).join(", ");
  const where = a.location === "local" ? "Local hybrid" : a.location === "remote_us" ? "Remote US" : a.location.replace(/_/g, " ");
  const unread = a.pay === "not_stated" && a.n.pay_stated >= YES;
  const pay = unread ? "pay stated but not read" : ({ above_floor: "pay above floor", crosses_floor: "pay range crosses floor", below_floor: "pay below floor", not_stated: "pay not stated" }[a.pay] ?? "pay unclear");
  const parts = [d.reason ? `${d.bucket === "filtered" ? "Out" : "Near-miss"}: ${d.reason}.` : "", `${where}; ${pay}.`, work && `${work[0].toUpperCase()}${work.slice(1)}.`, d.flags.length ? `Flags: ${d.flags.join(", ")}.` : "", d.open.length ? `Unsettled: ${d.open.join(", ").replace(/_/g, " ")}.` : ""];
  return parts.filter(Boolean).join(" ");
}

// How the app shows each answer. `want`: what the user wants the answer to be.
//   yes / no: a gate (color the miss red, the unsettled band amber)
//   more: a preference (color a yes green; a no is neutral)
//   flag: a red flag (color a yes red, the band amber; a no is neutral)
export const VIEW: { group: string; rows: { id: keyof typeof NOULS; label: string; want: "yes" | "no" | "more" | "flag" }[] }[] = [
  {
    group: "Gates",
    rows: [
      { id: "engineering_role", label: "Engineering role", want: "yes" },
      { id: "junior_role", label: "Junior or intern", want: "no" },
      { id: "manager_role", label: "People manager", want: "no" },
      { id: "contract", label: "Contract", want: "no" },
      { id: "customer_facing", label: "Customer-facing", want: "no" },
      { id: "ml_modeling", label: "ML modeling", want: "no" },
    ],
  },
  {
    group: "The work",
    rows: [
      { id: "user_facing", label: "User-facing product", want: "more" },
      { id: "ai_features", label: "AI features", want: "more" },
      { id: "react_ts", label: "React / TypeScript", want: "more" },
      { id: "viz", label: "Data viz", want: "more" },
      { id: "data_devtools", label: "Data or devtools co.", want: "more" },
      { id: "senior_level", label: "Asks for senior+", want: "more" },
      { id: "years_5", label: "Asks 5+ years", want: "no" },
      { id: "years_8", label: "Asks 8+ years", want: "no" },
    ],
  },
  {
    group: "Red flags",
    rows: [
      { id: "platform_infra", label: "Mostly infrastructure", want: "flag" },
      { id: "data_engineering", label: "Data engineering", want: "flag" },
      { id: "backend_first", label: "Back-end first", want: "flag" },
      { id: "on_call", label: "On-call", want: "flag" },
      { id: "go_java_main", label: "Go or Java main", want: "flag" },
      { id: "travel", label: "Regular travel", want: "flag" },
      { id: "native_mobile", label: "Native mobile", want: "flag" },
    ],
  },
];

export const LOCATION_LABEL: Record<string, string> = {
  remote_us: "Remote US",
  local: "Local hybrid",
  remote_excludes_home: "Remote, excludes home state",
  office_elsewhere: "Office elsewhere",
  outside_us: "Outside the US",
};
export const PAY_LABEL: Record<string, string> = { above_floor: "Above floor", crosses_floor: "Crosses floor", below_floor: "Below floor", not_stated: "Not stated" };
