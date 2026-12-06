# Web Embed — Figma & FigJam plugin

Put websites on the canvas. Paste a URL and the plugin places the page on the
canvas, optionally in a browser-window frame. The embed remembers its URL, so
you can refresh it whenever the site changes.

## What it does

| | Figma Design | FigJam |
|---|---|---|
| Screenshot of any URL (desktop / laptop / tablet / mobile / custom size) | ✅ | ✅ |
| Full-page capture, Retina 2× | ✅ | ✅ |
| Browser-window frame | ✅ | ✅ |
| **Refresh** to capture the page again | ✅ | ✅ |
| **Preview**: click around the real page inside the plugin window | ✅ | ✅ |
| **Live embed**, interactive on the canvas (YouTube, Figma, Loom, …) | — | ✅ |

> **Why not a live website on the Figma Design canvas?** Figma's plugin API can
> only create normal canvas objects (frames, shapes, text, images). It cannot
> place a running web page on the canvas. FigJam's native embeds are the
> only interactive option, and they work only for providers Figma supports.
> This plugin does the closest thing possible: a high-fidelity snapshot that
> stays tied to its URL, plus a one-click interactive preview.

## Install (development)

1. Open the Figma **desktop app**.
2. Menu → **Plugins → Development → Import plugin from manifest…**
3. Choose `figma-plugin/web-embed/manifest.json`.
4. Run it from **Plugins → Development → Web Embed**.

No build step and no dependencies. It is plain JavaScript.

## Using it

- **Embed:** paste one or more URLs (one per line), pick a viewport, click
  **Embed on canvas** (or ⌘/Ctrl + Enter).
- **Refresh:** select an embed (or any layer inside it). In the right sidebar,
  click **Refresh embed** to capture it again without opening the plugin. This
  works on several embeds at once.
- **Preview / Open in browser:** also in the sidebar when an embed is selected.
  Some sites block being shown inside other apps. Those appear blank in
  the preview, so use *Open in browser* for them.

## Screenshot service

Pages are rendered by [Microlink](https://microlink.io). The free tier needs
no account and allows about 50 captures a day. To lift the limit, add a
Microlink API key under **Settings** in the plugin. The key is kept in Figma's
`clientStorage` on your machine only.

To use a different screenshot service, change `captureScreenshot()` in
`code.js` and update `networkAccess.allowedDomains` in `manifest.json`.

Limits: Figma images max out at 4096 px per side. Very long full-page
captures (especially at 2×) are rejected with a hint to turn off *Full page* or
*Retina*.

## Publishing

Before publishing to the Figma Community, replace `"id": "web-embed-dev"` in
`manifest.json` with the plugin ID Figma assigns you. Also add a cover image
and an icon.

## Files

- `manifest.json`: plugin config, network allow-list, sidebar relaunch buttons
- `code.js`: main thread: capture, build nodes, refresh, FigJam embeds
- `ui.html`: plugin window: URL input, viewport presets, options, live preview
