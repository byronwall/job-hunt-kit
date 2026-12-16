# Landing page

The GitHub Pages site at https://byronwall.github.io/job-hunt-kit/. It is static HTML, CSS and JS, plus a live demo: the real app, built as static files, on the fictional `example/` folder.

| File | What |
| --- | --- |
| `index.html`, `site.css`, `site.js` | The page. `{{name}}` tokens in `index.html` are filled at build time. |
| `demo-shim.js` | Runs first in the demo. It answers the app's `/api/*` calls from saved JSON and pins the clock to 2026-12-16, the day the example data describes. |
| `scripts/build.ts` | Builds `site/dist`: the app (`scripts/demo.config.ts`), the saved API answers, and the page with its numbers and skill list taken from the repo. It fails when a local path would ship. |
| `scripts/capture.ts` | Captures `images/*.webp`, `og.png` and the touch icon from the demo, with your installed Google Chrome. |
| `scripts/check.ts` | Checks the built page like a visitor: images, links, lightbox, copy, a deep link, and console errors. In the demo it clicks every page, row, research result, tab and Pipeline link, and fails on a blank pane or an API call the demo cannot answer. |
| `scripts/serve.ts` | Serves `site/dist` like GitHub Pages: under `/job-hunt-kit/`, with `404.html` for unknown paths. |

```sh
node site/scripts/build.ts        # about 6 s
node site/scripts/serve.ts        # http://localhost:3430/job-hunt-kit/
node site/scripts/check.ts        # about 2 min
```

Reshoot the screenshots after a UI change (about 20 s), then build again so `dist` has the new images:

```sh
node site/scripts/build.ts && node site/scripts/capture.ts && node site/scripts/build.ts
```

The workflow `.github/workflows/pages.yml` runs `build.ts` on each push to `main` that touches the site, the app, the example data, the skills, or the README, and deploys `site/dist`.
