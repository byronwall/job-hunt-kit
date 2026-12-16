// The live demo has no server. This runs before the app and answers its /api/* calls from JSON that
// site/scripts/build.ts saved from the fictional example/ folder. It also pins the clock to the day
// the example data describes. Changes (Shortlist, Drop) stay in memory until the tab reloads.
(() => {
  const { base, now } = window.DEMO;

  const RealDate = Date;
  const offset = new RealDate(now).getTime() - RealDate.now();
  class DemoDate extends RealDate {
    constructor(...a) {
      if (a.length) super(...a);
      else super(RealDate.now() + offset);
    }
    static now() {
      return RealDate.now() + offset;
    }
  }
  window.Date = DemoDate;

  const realFetch = window.fetch.bind(window);
  const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { "Content-Type": "application/json" } });
  const load = async (p) => {
    const r = await realFetch(base + p);
    return r.ok ? r.json() : null;
  };
  let index;
  let corpus;
  const statuses = {};

  function search(q, type) {
    const words = (q || "").toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return corpus
      .filter((d) => !type || d.type === type)
      .map((d) => {
        const hay = d.text.toLowerCase();
        const title = d.title.toLowerCase();
        if (!words.every((w) => hay.includes(w))) return null;
        const score = words.reduce((s, w) => s + (title.includes(w) ? 3 : 1), 0);
        const at = Math.max(0, hay.indexOf(words[0]) - 40);
        return { type: d.type, title: d.title, path: d.path, id: d.id, fit: d.fit, score, snippet: d.text.slice(at, at + 160) };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score)
      .slice(0, 80);
  }

  window.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith("/api/")) return realFetch(input, init);
    const route = url.pathname.slice(5);
    const q = url.searchParams;
    index ??= await load("api/store.json");
    if ((init?.method ?? "GET") === "POST") {
      const body = JSON.parse(init.body || "{}");
      if (route === "status" && body.path) statuses[body.path] = body.status;
      return json({ ok: true });
    }
    if (route === "store") {
      for (const i of index.items) if (statuses[i.path]) i.status = statuses[i.path];
      return json(index);
    }
    if (route === "doc") {
      const doc = await load(`api/doc/${q.get("path")}.json`);
      if (doc && statuses[doc.path]) doc.meta.status = statuses[doc.path];
      return doc ? json(doc) : json({ error: "File not found" }, 404);
    }
    if (route === "search") {
      corpus ??= await load("api/search.json");
      return json(search(q.get("q"), q.get("type")));
    }
    if (route === "evidence") return json({ draft: null });
    return json({ error: "Not in the demo" }, 404);
  };

  // Company logos come from the server. With none here, the app shows its monogram at once.
  const setAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    if (name === "src" && typeof value === "string" && value.startsWith("/api/")) value = "data:,";
    return setAttribute.call(this, name, value);
  };

  // Agent links open Claude Code or Codex on the visitor's machine, in a folder they do not have.
  // In the demo, say what the button does instead.
  let note;
  let timer;
  document.addEventListener(
    "click",
    (e) => {
      const a = e.target.closest?.('a[href^="claude-cli:"], a[href^="codex:"], a[href^="/api/"]');
      if (!a) return;
      e.preventDefault();
      const href = a.getAttribute("href");
      const text = href.startsWith("/api/")
        ? "In your own copy, this opens the resume PDF."
        : `In your own copy, this opens ${href.startsWith("codex:") ? "Codex" : "Claude Code"} in your job-search folder, with this prompt filled in. You press Enter there.`;
      if (!note) {
        note = document.createElement("div");
        note.setAttribute("role", "status");
        note.style.cssText =
          "position:fixed;right:16px;bottom:16px;z-index:99999;max-width:340px;padding:10px 12px;border-radius:8px;background:#172030;color:#fff;font:13px/1.45 system-ui,sans-serif;box-shadow:0 8px 24px rgba(23,32,48,.25)";
        document.body.append(note);
      }
      note.textContent = text;
      note.hidden = false;
      clearTimeout(timer);
      timer = setTimeout(() => (note.hidden = true), 5000);
    },
    true,
  );
})();
