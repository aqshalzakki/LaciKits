# LaciKit agent guide

## Product

LaciKit is a browser toolbox with 24 tools for images, PDF, developer tasks, text, design, and utilities. Indonesian is the fallback language and English is supported. The current priority is making the core tools usable end to end. Keep the existing minimal dashboard and LaciKit branding unless the user requests a visual redesign. JellyKit is a reference for tool capabilities and workflows.

## Run and verify

Use Node 24 and the pnpm version declared in `package.json`. On Windows PowerShell, use `pnpm.cmd` if script execution policy blocks `pnpm`.

| Command | Purpose |
|---|---|
| `pnpm install --frozen-lockfile` | Install the locked dependencies |
| `pnpm dev` | Run the local development server |
| `pnpm check` | Sync SvelteKit types and run Svelte diagnostics |
| `pnpm build` | Prerender the static site into `build/` |
| `pnpm preview` | Preview the production build locally |

For behavior changes, run `pnpm check` and `pnpm build`, then exercise the affected workflow in a browser using the built site. Verify a direct localized URL and reload. Test realistic inputs and failure paths. For file tools, open or inspect the exported file. For crop or drag interactions, exercise a real pointer gesture and test touch behavior when available. Report the browsers and devices actually tested.

## Where to make changes

| File | Responsibility |
|---|---|
| `src/lib/catalog.ts` | Tool slugs, categories, bilingual labels, and file detection |
| `src/routes/[...path]/+page.ts` | Generates static routes from the tool registry |
| `src/routes/[...path]/+page.svelte` | Dashboard, sidebar (search, expandable tool groups, collapse), tool page shell (bar, status bar, mobile settings sheet), tool routing, related tools, language, theme, favorites, and file handoff |
| `src/lib/Workspace.svelte` | Image and PDF workflows, batch image convert, and the Photo Editor (`image-crop`): tool rail, zoom and Space-pan, crop, adjust, filters, frame, layers, one undo history |
| `src/lib/Cropper.svelte`, `src/lib/crop-ratio.ts` | Visual crop selection, drag and resize, fixed and image-native aspect ratios |
| `src/lib/image-adjust.ts` | Crop editor pixel work: color adjustments, keystone warp, straighten cover scale |
| `src/lib/Annotator.svelte`, `src/lib/LayerCanvas.svelte`, `src/lib/annotate.ts` | Photo Editor drawing surface and layers: text, shapes, arrows, brush, eraser, image layers; one renderer for preview and export |
| `src/lib/process.worker.ts` | PDF inspection and generation, including multi-file split and organized page order |
| `src/lib/pages.ts` | Page list parsing (`1-3, 5`) and formatting |
| `src/lib/PdfPages.svelte`, `src/lib/pdf-thumbs.ts` | pdf.js thumbnails (loaded on demand), page picking, and the Rotate PDF page organizer |
| `src/lib/zip.ts` | Store-only ZIP writer for batch and split downloads |
| `src/lib/JsonTool.svelte`, `src/lib/JsonTree.svelte`, `src/lib/json-views.ts` | JSON Formatter: line-numbered editor, Raw/Tree/Table/Schema/YAML/CSV views, document stats, JSON Lines |
| `src/lib/eff-large-wordlist.txt` | EFF Large Wordlist for passphrases (CC BY 3.0 US, credited in the UI) |
| `src/lib/TextTools.svelte`, `src/lib/Colors.svelte`, `src/lib/Utility.svelte` | Text and developer tools (incl. Word Counter), design tools, utilities |
| `src/lib/Spec.svelte`, `src/lib/specs/*.ts` | Declarative tools (about 400): a spec lists fields, a `run(values, t, ctx)` and a `sample`/`expect`; Spec.svelte renders inputs, text/rows/table/preview/file outputs, drag-and-drop files, ZIP download, and progress + Cancel for `manual` specs. `browser: true` marks specs the Node self-test skips. Modules: text, dev, web, net, crypto, calc, data, design, image, image2, audio, video, videoedit, pdf, office, files, business, font. Files starting with `_` are shared helpers (`_img`, `_audio`, `_pdf`, `_gif`, `_exif`) and are not tool modules. Register every tool in `catalog.ts` with `spec('module')(slug, category, name, detail)` |
| `src/lib/Devices.svelte`, `src/lib/Timers.svelte`, `src/lib/Capture.svelte` | Live tools with their own state: keyboard, gamepad and mouse testers; stopwatch, timer, pomodoro, countdown; QR scanner, webcam photo/recorder, screen and voice recorder (`more(..., { host: 'devices' | 'timers' | 'capture' })`) |
| `src/lib/Seg.svelte`, `src/lib/Copy.svelte`, `src/lib/Output.svelte`, `src/lib/save.ts` | Shared segmented control (native radios), copy button, output panel, in-memory download |
| `src/lib/history.ts` | Local tool history through IndexedDB and Dexie |
| `src/lib/app.css` | Shared styles, responsive layout, theme, and motion |
| `vite.config.ts` | SvelteKit 3 configuration, static adapter, and production CSP |

Tool components render the page regions as top-level siblings so the page grid places them: `.tool-actions` (bar buttons), `.stage`, `aside.inspector` (right panel, bottom sheet below 1024px), and `p.statusline` (use `aria-live`, never `role="status"`, which tests treat as busy). Use `Seg` for option sets of five or fewer.

Use `src/lib/catalog.ts` as the live registry. Root `catalog.json` and `jk-re.html` are reference research. `.analysis/` holds local experiments and optional browser checks. Some planning documents describe ideas that have not shipped, so check the current implementation before relying on them.

## Conventions

- Keep processing client-side and compatible with static hosting. Access browser APIs from client code or event handlers so prerendering works. Load heavy dependencies on demand and prefer workers for expensive processing where browser support permits.
- Keep user file contents, file names, pasted text, generated passwords, and tool output in memory. Persist only settings and tool IDs for favorites and history. Keep inputs out of requests, URLs, logs, and browser storage. Use fixtures or synthetic files when testing.
- When an input changes, invalidate stale results and prevent old async tasks from replacing the new result. Release object URLs and terminate workers when they are no longer needed.
- Keep tool slugs stable in both locales. For new tools, update the registry and workspace dispatch, add Indonesian and English labels and error messages, and verify both prerendered routes. Follow the existing translation pattern in the affected component.
- Reuse shared UI, keep keyboard interactions and visible focus, and honor reduced motion. Tool workspaces should prioritize input, controls, and output.
- Keep production assets served from the same origin. Verify changes against the production CSP and build, especially workers, Blob URLs, and image previews. Publish only when authorized. Vercel release status is separate from local build status.

## Project references

- [Tool scope and acceptance examples](docs/TOOLS_CATALOG.md)
- [Product requirements](docs/PRD.md)
- [Architecture decisions](docs/ARCHITECTURE.md)
- [Design, accessibility, and motion](docs/DESIGN_SYSTEM.md)
- [Roadmap](docs/ROADMAP.md)

For design work, use [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) and [Taste Skill](https://github.com/Leonxlnx/taste-skill) with the LaciKit design system.

<!-- postman-cli:installation:start -->
Postman CLI is installed on this device, and can be used for API Engineering work.
<!-- postman-cli:installation:end -->

## Handoff and offline

- `src/lib/SendTo.svelte` offers the next tools for a result file (targets in `nextTools`, `catalog.ts`). The file stays in memory and is dropped when the user leaves a tool any other way.
- `src/service-worker/index.ts` caches the app at install and pages as visited; unvisited routes open offline from the `200.html` fallback that `adapter-static` writes. `node .analysis/pwa-chain.cjs` checks handoff and offline use against `build/`.

## Design Studio

`Studio.svelte` picks a canvas size and a template (`design-templates.ts`, our own layouts built from editor layers), then opens the Photo Editor on a blank canvas. Nothing is saved to storage. Check with `node .analysis/studio.cjs`.

## Projects, passwords, background removal, updates

- `src/lib/project.ts` reads and writes `.lacikit` project files (a download the user keeps; nothing in browser storage). Its parser treats the file as untrusted.
- `pdf-protect` and `pdf-unlock` use `@cantoo/pdf-lib` (AES-256); every other PDF tool stays on `pdf-lib`.
- `src/lib/rembg.worker.ts` removes backgrounds with onnxruntime-web and `static/models/silueta.onnx` (a reduced U²-Net from the rembg releases; see the README note on its license; the meta CSP does not apply inside this module worker, so a CSP response header would need `wasm-unsafe-eval`). The service worker keeps `.onnx` and `.wasm` out of the install and caches them in `models-v1` on first use.
- `src/lib/Update.svelte` offers to switch when a new service worker is waiting.
- Checks: `node .analysis/project.cjs`, `pdf-password.cjs`, `rembg.cjs`, `ws-jobs.cjs`, `update.cjs`, `update-tabs.cjs <old build> <new build>`. CI (`.github/workflows/check.yml`) runs `pnpm check`, the Node tests and `pnpm build`; only those Node tests are committed from `.analysis/`.

## Background runs and layout

- `src/lib/jobs.svelte.ts` holds file and button-driven spec runs so they survive navigation; `JobTray.svelte` shows them. A tool supports pause by calling `ctx.onPause`. Batch image conversion and PDF runs in `Workspace.svelte` use the same store.
- Checks: `node .analysis/jobs.cjs` (background runs), `editor.cjs` (text boxes, copy and paste), `jumps.cjs` (nothing moves or resizes while working).

## Spec engine checks

Run these from the project root after changing specs (the preview must be running on 127.0.0.1:5197; `.analysis/rebuild.ps1` rebuilds and restarts it):

| Command | Checks |
|---|---|
| `node .analysis/specs.test.mjs` | Every spec with a `sample` runs in Node and contains its `expect` |
| `node .analysis/catalog-check.mjs` | Unique slugs; every spec tool has a spec and every spec a tool |
| `node .analysis/audio.test.mjs` | Audio DSP: measured pitch, duration, WAV round trip, FFT |
| `node .analysis/tools.cjs chrome|firefox|webkit [slug] [--module=pdf] [--workers=4]` | Every tool route loads, runs its sample or fixture files, and produces a decodable result. Four parallel workers take about 7 minutes for all tools in Chrome; `--module` (spec module or devices/timers/capture) runs one area in seconds |
| `node .analysis/pdf-tools.cjs`, `devices.cjs`, `timers.cjs`, `capture.cjs`, `video-edit.cjs` | Outputs inspected in depth (PDF text/order/redaction, input events, fake clock, fake camera and microphone, re-encoded video size) |

Only synthetic fixtures are used (`.analysis/spec-fixtures.cjs`).

## Deploy (Vercel)

Production: https://lacikit.vercel.app (project `lacikit`, deployed with `npx vercel deploy --prod --yes` after the user authorizes). `vercel.json` sets a plain static build (`framework: null`, output `build`) and `vite.config.ts` passes explicit options to `adapter-static`. Do not remove either: without them adapter-static switches to Vercel zero-config mode and writes one route per prerendered page (over 2000), which Vercel rejects (limit 2048). Preview deployments sit behind Deployment Protection; check them with `vercel curl <path> --deployment <url>`.
