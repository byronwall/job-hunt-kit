// Company logos: the site's favicon, fetched once into cache/logos (ignored by git).
// A `.miss` file records a domain with no icon, so the app does not ask again.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT } from "./store.ts";

const DIR = join(ROOT, "cache", "logos");
const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

async function fetchIcon(domain: string): Promise<{ type: string; data: Buffer } | null> {
  for (const url of [`https://www.google.com/s2/favicons?domain=${domain}&sz=128`, `https://icons.duckduckgo.com/ip3/${domain}.ico`]) {
    try {
      const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(6000) });
      if (!res.ok) continue;
      return { type: res.headers.get("content-type") ?? "image/png", data: Buffer.from(await res.arrayBuffer()) };
    } catch {}
  }
  return null;
}

// Returns the cached logo, fetching it on first use. null means no icon exists.
export async function logoFor(slug: string, website: string, force = false): Promise<{ type: string; data: Buffer } | null> {
  if (!/^[a-z0-9-]+$/.test(slug)) return null;
  mkdirSync(DIR, { recursive: true });
  const file = join(DIR, slug);
  if (!force && existsSync(`${file}.miss`)) return null;
  if (!force && existsSync(file)) return { type: readFileSync(`${file}.type`, "utf8"), data: readFileSync(file) };
  const domain = host(website);
  const icon = domain ? await fetchIcon(domain) : null;
  if (!icon) {
    writeFileSync(`${file}.miss`, domain);
    return null;
  }
  writeFileSync(file, icon.data);
  writeFileSync(`${file}.type`, icon.type);
  return icon;
}
