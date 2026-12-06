# Web Embed — Figma & FigJam plugin

Put websites on the canvas. Paste a URL and the plugin places the page on the
canvas, optionally in a browser-window frame. The embed remembers its URL, so
you can refresh it whenever the site changes.

## What it does

| | Figma Design | FigJam |
|---|---|---|
| Screenshot of any URL (desktop / laptop / tablet / mobile / custom size) | ✅ | ✅ |
| Full-page capture, Retina 2×, browser-window frame | ✅ | ✅ |
| **Clickable links** in Present mode (▶) | ✅ | — |
| **Also capture linked pages** so you can click through the site | ✅ | — |
| **Live browser**: use the real site in a window beside the canvas | ✅ | ✅ |
| **Refresh** to capture the page again | ✅ | ✅ |
| **Live embed**, interactive right on the board (YouTube, Figma, Loom, …) | — | ✅ |

### How the interactivity works

Figma's plugin API can't run a live website on the Design canvas. It can only
create normal canvas objects. So the plugin makes the page interactive in two
other ways:

1. **Clickable prototype.** While capturing, the plugin records where every
   link sits on the page and puts an invisible click area over each one. Press
   **Present (▶)**:
   - A link to a page that's also on the canvas jumps to that page. Pick
     *Also capture N linked pages* to grab those pages automatically.
   - Any other link opens the real site in your browser.
   - The **←** in the browser frame goes back. The address bar opens the
     live site.
   - With **Full page** on, pages scroll in Present mode.
   - Each embedded site is added as a prototype flow on the page.
2. **Live browser.** Click **Open live browser** in the plugin, or **Use live**
   when an embed is selected. The plugin window becomes a real browser that
   you can keep open beside your design:
   - Back, forward, reload and device sizes.
   - Drag the corner to resize the window.
   - *Follow selection* loads whichever embed you click on the canvas.
   - *Add to canvas* captures the page you're looking at.
   - Some sites, such as Google and GitHub, refuse to load inside other apps.
     Use ↗ to open those in your browser.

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
- **Open live preview / Open in browser:** also in the sidebar when an embed
  is selected.

## Screenshot service

Pages are rendered by [Microlink](https://microlink.io). The free tier needs
no account and allows about 50 captures a day. Each linked page you capture
counts as one. To lift the limit, add a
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
- `code.js`: main thread: capture, link hotspots, prototype wiring, refresh, FigJam embeds
- `ui.html`: plugin window: URL input, options, live browser
