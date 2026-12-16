import { Show } from "solid-js";
import { store } from "../lib/client.ts";
import { prompts, type Prompt } from "../lib/prompts.ts";
import { AskAgent } from "./AskAgent.tsx";
import { Empty } from "./ui.tsx";

// What an empty page says. Before setup, every page points to setup. After it, the page says what fills it
// and offers the agent prompt that does so.
type Page = { title: string; text: string; prompt?: (root: string) => Prompt };
const PAGES: Record<string, Page> = {
  postings: { title: "No postings yet", text: "An agent searches job boards for roles that fit your target and saves them here. You shortlist or drop each one.", prompt: prompts.research },
  companies: { title: "No companies yet", text: "Companies appear here as an agent finds postings at them.", prompt: prompts.research },
  claims: { title: "No claims yet", text: "A claim is one piece of work you can prove. Every resume line and answer cites one.", prompt: prompts.interview },
  resumes: { title: "No resumes yet", text: "Shortlist a posting, then use Draft resume on it. An agent writes a one-page resume from your claims." },
  research: { title: "No research runs yet", text: "A research run searches one market, such as data tools in healthcare, and saves the postings it finds.", prompt: prompts.research },
  audits: { title: "No audits yet", text: "An audit reviews your LinkedIn profile or personal site and lists what to change.", prompt: prompts.audit },
};

export function StartHere(props: { page: keyof typeof PAGES }) {
  const root = () => store.index()?.root ?? "";
  const setup = () => !!store.index()?.setup;
  const pg = () => PAGES[props.page];
  return (
    <Empty>
      <div class="start">
        <p class="start-title">{setup() ? "Set up your profile first" : pg().title}</p>
        <p>{setup() ? "An agent reads your resume, writes claims about your work, and asks what job you want next." : pg().text}</p>
        <Show when={setup() ? prompts.setup(root()) : pg().prompt?.(root())}>
          {(p) => <AskAgent class="btn btn-sm primary" label={p().label} text={() => p().text} />}
        </Show>
      </div>
    </Empty>
  );
}
