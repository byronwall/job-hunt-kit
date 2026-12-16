// Read a posting's application form from its job board before anyone opens it, so answers can be
// drafted ahead of time. Greenhouse and Ashby publish their questions; other boards return null.

export type FormField = { label: string; kind: string; required: boolean; options?: string[] };
export type Form = { board: string; fields: FormField[] } | { closed: true } | null;

const GH_KIND: Record<string, string> = {
  input_text: "text",
  textarea: "long text",
  input_file: "file",
  multi_value_single_select: "select",
  multi_value_multi_select: "multi-select",
  input_hidden: "hidden",
};
const ASHBY_KIND: Record<string, string> = {
  String: "text",
  LongText: "long text",
  Boolean: "yes/no",
  ValueSelect: "select",
  MultiValueSelect: "multi-select",
  File: "file",
  Email: "email",
  Phone: "phone",
  Location: "location",
  Date: "date",
  Number: "number",
};

// `ats` is the company's `ats:` field, such as "greenhouse:samsara", for company-site links with ?gh_jid=.
export async function fetchForm(url: string, ats = ""): Promise<Form> {
  const jid = url.match(/[?&]gh_jid=(\d+)/)?.[1];
  const board = ats.match(/^greenhouse:([\w-]+)/)?.[1];
  if (jid && board) return greenhouse(board, jid);
  const gh = url.match(/greenhouse\.io\/(?:embed\/job_app\?for=)?([^/?#]+)\/jobs\/(\d+)/) ?? url.match(/[?&]for=([^&]+).*[?&]token=(\d+)/);
  if (gh) return greenhouse(gh[1], gh[2]);
  const ab = url.match(/jobs\.ashbyhq\.com\/([^/?#]+)\/([0-9a-f-]{36})/i);
  if (ab) return ashby(decodeURIComponent(ab[1]), ab[2]);
  return null;
}

async function greenhouse(board: string, id: string): Promise<Form> {
  const r = await fetch(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}?questions=true`);
  if (r.status === 404) return { closed: true };
  if (!r.ok) throw new Error(`Greenhouse ${r.status} for ${board}/${id}`);
  const d = await r.json();
  const fields: FormField[] = [];
  for (const q of d.questions ?? []) {
    const f = q.fields?.find((x: any) => x.type !== "input_file") ?? q.fields?.[0];
    const kind = GH_KIND[f?.type] ?? f?.type ?? "text";
    if (kind === "hidden") continue;
    const opts = (f?.values ?? []).map((v: any) => String(v.label));
    fields.push({ label: String(q.label).replace(/\s+/g, " ").trim(), kind: q.fields?.some((x: any) => x.type === "input_file") ? "file" : kind, required: !!q.required, ...(opts.length && opts.length <= 15 && { options: opts }) });
  }
  for (const c of d.compliance ?? []) for (const q of c.questions ?? []) fields.push({ label: String(q.label), kind: "demographic", required: !!q.required });
  return { board: "greenhouse", fields };
}

const ASHBY_QUERY = `query ApiJobPosting($organizationHostedJobsPageName: String!, $jobPostingId: String!) {
  jobPosting(organizationHostedJobsPageName: $organizationHostedJobsPageName, jobPostingId: $jobPostingId) {
    applicationForm { sections { fieldEntries { ... on FormFieldEntry { field isRequired } } } }
  }
}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Ashby rate-limits bursts; wait and retry a few times before giving up.
async function ashby(org: string, id: string, tries = 4): Promise<Form> {
  const r = await fetch("https://jobs.ashbyhq.com/api/non-user-graphql?op=ApiJobPosting", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ operationName: "ApiJobPosting", variables: { organizationHostedJobsPageName: org, jobPostingId: id }, query: ASHBY_QUERY }),
  });
  if (!r.ok) {
    if (tries > 1) return sleep(2000 * (5 - tries)).then(() => ashby(org, id, tries - 1));
    throw new Error(`Ashby ${r.status} for ${org}/${id}`);
  }
  const d = await r.json();
  const jp = d.data?.jobPosting;
  if (!jp) return { closed: true };
  const fields: FormField[] = [];
  for (const s of jp.applicationForm?.sections ?? [])
    for (const e of s.fieldEntries ?? []) {
      const f = e.field;
      if (!f?.title) continue;
      const opts = (f.selectableValues ?? []).map((v: any) => String(v.label));
      fields.push({ label: String(f.title).replace(/\s+/g, " ").trim(), kind: ASHBY_KIND[f.type] ?? String(f.type), required: !!e.isRequired, ...(opts.length && opts.length <= 15 && { options: opts }) });
    }
  return { board: "ashby", fields };
}

// Questions an agent must write an answer for: free text that the saved answers do not fill by rule.
const STOCK = /^(first|last|legal|preferred)?\s*(first |last |full )?name$|email|phone|linkedin|website|github|portfolio|resume|cv|address|city|zip|postal|country|state or|pronoun|location|current or last (company|job title)|compensation|salary|pay expectation|referr|hear about|authoriz|sponsor|visa|start date|when (can|could|would) you start|notice period|relocat/i;
export const needsDraft = (f: FormField) => /cover letter/i.test(f.label) || ((f.kind === "long text" || (f.kind === "text" && f.label.length > 40)) && !STOCK.test(f.label));
