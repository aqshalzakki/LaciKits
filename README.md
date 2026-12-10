# LaciKit

A browser toolbox with 543 tools for images, PDF, audio and video, developer tasks, text, data, design, business documents and everyday utilities. Everything runs in your browser. Files and text are never uploaded.

**Live:** https://lacikit.vercel.app · Indonesian (default) and English

## What is inside

| Area | Examples |
|---|---|
| Design Studio | Posters, stories, posts and slides from a blank canvas or a template, with editable text, shapes and images |
| Images (87) | Photo Editor with crop, adjust, filters, text, shapes and layers · compress, resize, convert · batch tools · AI background removal on your device · mockups · social image sizes |
| PDF (57) | Merge, split, rotate, organize · compress · lock and unlock with a password · page numbers, watermark, redact, compare · PDF to images and text · text, Markdown, DOCX and PPTX to PDF |
| Media (39) | Audio trim, speed, pitch, convert · video trim, crop, resize, compress, convert · webcam, screen and voice recorders |
| Developer, Text, Data | JSON formatter with tree, table and schema views · CSV tools · regex tester · encoders · diff · Markdown |
| Utilities | Unit and finance calculators · QR generator and scanner · stopwatch, timer, pomodoro · keyboard, mouse and gamepad testers |
| Business, Design, Security, Files, Social | Invoices and receipts · CSS and SVG generators · hashes and encryption · ZIP and file inspectors · social image makers |

Long file, PDF and batch jobs keep running while you use other tools, with progress, pause and cancel in a floating tray. The Photo Editor has in-place text boxes, clipboard copy and paste, reset, and project files you can reopen later.

Results can go straight to the next tool with **Continue with…**, without downloading first. LaciKit is installable (PWA) and works offline after the first visit.

Other features: global search (`Ctrl K`) with synonyms, favorites and recents, light and dark themes, previews of input and output for file tools, and a settings panel.

## Privacy

- All processing is client-side. No file contents, file names or pasted text leave the page.
- Only settings, favorites and recent tool IDs are stored, in the browser.
- The production CSP allows same-origin scripts only.

## Run it

Requires Node 24 and the pnpm version declared in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm dev        # local development server
pnpm check      # type and Svelte diagnostics
pnpm build      # prerender the static site into build/
pnpm preview    # serve the production build
```

On Windows PowerShell use `pnpm.cmd` if script execution is blocked.

## Built with

SvelteKit 3, Svelte 5, `adapter-static` (fully prerendered), Tailwind, pdf-lib, pdf.js, onnxruntime-web, jsQR, Dexie. Heavy libraries load on demand.

## Project layout

| Path | Purpose |
|---|---|
| `src/lib/catalog.ts` | Tool registry: slugs, categories, bilingual names, popular tools, search aliases |
| `src/lib/specs/*.ts` | About 400 declarative tools, rendered by `Spec.svelte` |
| `src/lib/Workspace.svelte` | Image and PDF workflows and the Photo Editor |
| `src/routes/[...path]/` | Static routes, dashboard, sidebar and tool shell |
| `AGENTS.md`, `docs/` | Contributor guide, product requirements, architecture and design system |

To add a tool: write its spec, register it in `catalog.ts` with Indonesian and English labels, then run `pnpm check` and `pnpm build`.

## Deploy

Vercel serves the static `build/` folder. `vercel.json` and the explicit `adapter-static` options in `vite.config.ts` must stay: without them the adapter writes over 2000 per-page routes and Vercel rejects the deploy.

## Limits

- DOCX and PPTX to PDF convert text only.
- Background removal works on solid backgrounds.
- Video editing re-encodes in real time in the browser, so a one-minute clip takes about a minute.
- Not included: PDF password protection (needs encryption), an HTTP client and a JavaScript playground (blocked by the no-upload rule and CSP), a LaTeX editor.
- Gamepad, keyboard and camera tools were tested with synthetic input, not real hardware.

## Third-party model

Background removal ships `static/models/silueta.onnx`, a size-reduced U²-Net published by a community member in [U-2-Net issue 295](https://github.com/xuebinqin/U-2-Net/issues/295) and distributed by the rembg project. U²-Net is Apache 2.0 (`static/models/LICENSE-U2Net.txt`); the reduced file states no separate license.
