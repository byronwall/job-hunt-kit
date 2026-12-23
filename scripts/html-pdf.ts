// Render a local HTML document, such as a cover letter, to PDF and optionally a PNG.
// node <kit>/scripts/html-pdf.ts <input.html> <output.pdf> [output.png]
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { launchChrome, PAGE_VIEWPORT } from "../src/lib/resume-html.ts";
import { pdfPages } from "../src/lib/resume-length.ts";

const [, , input, output, screenshot] = process.argv;
if (!input || !output) throw Error("usage: node scripts/html-pdf.ts <input.html> <output.pdf> [output.png]");
const browser = await launchChrome();
try {
  const page = await browser.newPage({ viewport: PAGE_VIEWPORT });
  await page.goto(pathToFileURL(resolve(input)).href);
  await page.emulateMedia({ media: "print" });
  await page.pdf({ path: output, preferCSSPageSize: true, printBackground: true });
  if (screenshot) await page.screenshot({ path: screenshot, fullPage: true });
  console.log(`pages: ${pdfPages(output)}`);
} finally {
  await browser.close();
}
