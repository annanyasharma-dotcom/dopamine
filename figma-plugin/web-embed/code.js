// Web Embed — Figma / FigJam plugin (main thread).
//
// The Figma canvas cannot host live web content, so this plugin embeds a
// website as a captured screenshot that remembers its URL and can be refreshed
// at any time. To make embeds interactive:
//   • Figma Design: every link on the page becomes a prototype hotspot. In
//     Present mode a click jumps to the captured copy of that page when it is
//     on the canvas, or opens the real site otherwise.
//   • FigJam: native live embeds via figma.createLinkPreviewAsync.
//   • Both: the plugin window works as a live mini browser next to the canvas.
//
// Plain JavaScript on purpose: no build step, import manifest.json and go.

var PLUGIN_KEY = 'web-embed';
var SETTINGS_KEY = 'web-embed:settings';
var UI_SIZE = { width: 340, height: 700 };
var LIVE_SIZE = { width: 960, height: 680 };
var MAX_IMAGE_PX = 4096; // Figma's limit for an image in either dimension.
var MAX_LINKS = 120;
var GRID_COLUMNS = 5;
var GAP = 120;

var DEFAULT_SETTINGS = {
  width: 1440,
  height: 900,
  fullPage: false,
  scale: 1,
  chrome: true,
  links: true,
  follow: 0,
  liveEmbed: false,
  apiKey: ''
};

var liveSize = { width: LIVE_SIZE.width, height: LIVE_SIZE.height };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeUrl(raw) {
  var url = String(raw || '').trim();
  if (!url) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = 'https://' + url;
  if (!/^https?:\/\//i.test(url)) return null;
  var host = url.replace(/^https?:\/\//i, '').split(/[/?#]/)[0];
  if (!host || (host.indexOf('.') === -1 && host.indexOf('localhost') !== 0)) return null;
  return url;
}

// Key used to decide whether two URLs are "the same page".
function pageKey(url) {
  return String(url || '')
    .replace(/#.*$/, '')
    .replace(/^https?:\/\/(www\.)?/i, '')
    .replace(/\/(index\.html?)?$/i, '')
    .toLowerCase();
}

function originOf(url) {
  var m = /^(https?:\/\/[^/?#]+)/i.exec(url);
  return m ? m[1].toLowerCase().replace('://www.', '://') : '';
}

function hostOf(url) {
  return url.replace(/^https?:\/\//i, '').split(/[/?#]/)[0].replace(/^www\./, '');
}

function displayUrl(url) {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
}

function pathLabel(url) {
  var rest = url.replace(/^https?:\/\/[^/]+/i, '').replace(/[?#].*$/, '').replace(/\/$/, '');
  return rest || '/';
}

function toQuery(params) {
  var parts = [];
  for (var key in params) {
    if (params[key] === undefined || params[key] === null || params[key] === '') continue;
    parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(String(params[key])));
  }
  return parts.join('&');
}

function post(msg) {
  try { figma.ui.postMessage(msg); } catch (e) { /* UI not open (headless command) */ }
}

function status(text, kind) {
  post({ type: 'status', text: text, kind: kind || 'info' });
}

async function loadSettings() {
  var stored = await figma.clientStorage.getAsync(SETTINGS_KEY);
  var out = {};
  for (var k in DEFAULT_SETTINGS) out[k] = DEFAULT_SETTINGS[k];
  if (stored) for (var s in stored) out[s] = stored[s];
  return out;
}

function canPrototype() {
  return figma.editorType === 'figma';
}

// ---------------------------------------------------------------------------
// Capturing
// ---------------------------------------------------------------------------

// Runs inside the headless browser (via Microlink's `function` parameter) and
// returns the position of every visible link on the page, in CSS pixels.
function linkExtractor(fullPage) {
  return '({ page }) => page.evaluate((full) => {' +
    'const out = [], seen = new Set();' +
    'for (const a of document.querySelectorAll("a[href]")) {' +
    '  const href = a.href; if (!/^https?:/i.test(href)) continue;' +
    '  const r = a.getBoundingClientRect(); if (r.width < 6 || r.height < 6) continue;' +
    '  const s = getComputedStyle(a);' +
    '  if (s.visibility === "hidden" || s.display === "none" || Number(s.opacity) === 0) continue;' +
    '  const x = Math.round(r.left + scrollX), y = Math.round(r.top + scrollY);' +
    '  if (x >= innerWidth || x + r.width <= 0 || y + r.height <= 0) continue;' +
    '  if (!full && y >= innerHeight) continue;' +
    '  const key = href + "|" + x + "|" + y; if (seen.has(key)) continue; seen.add(key);' +
    '  const text = (a.innerText || a.getAttribute("aria-label") || a.title || "").trim().replace(/\\s+/g, " ").slice(0, 40);' +
    '  out.push({ href, x, y, w: Math.round(r.width), h: Math.round(r.height), text });' +
    '  if (out.length >= ' + MAX_LINKS + ') break;' +
    '}' +
    'return { url: location.href, links: out };' +
    '}, ' + (fullPage ? 'true' : 'false') + ')';
}

async function requestCapture(url, opts, force, withLinks) {
  var base = opts.apiKey ? 'https://pro.microlink.io/' : 'https://api.microlink.io/';
  var query = toQuery({
    url: url,
    screenshot: 'true',
    meta: 'false',
    'viewport.width': opts.width,
    'viewport.height': opts.height,
    'viewport.deviceScaleFactor': opts.scale,
    'screenshot.fullPage': opts.fullPage ? 'true' : 'false',
    'screenshot.type': 'png',
    waitUntil: 'networkidle2',
    'function': withLinks ? linkExtractor(opts.fullPage) : undefined,
    force: force ? 'true' : undefined
  });

  var headers = {};
  if (opts.apiKey) headers['x-api-key'] = opts.apiKey;

  var response = await fetch(base + '?' + query, { headers: headers });
  var json;
  try {
    json = await response.json();
  } catch (e) {
    throw new Error('Screenshot service returned an unreadable response (HTTP ' + response.status + ').');
  }
  if (response.status === 429) {
    var quota = new Error('Free screenshot quota reached for today. Add a Microlink API key in Settings, or try again tomorrow.');
    quota.fatal = true;
    throw quota;
  }
  if (!json || json.status !== 'success' || !json.data || !json.data.screenshot) {
    var reason = (json && json.message) || ('HTTP ' + response.status);
    throw new Error('Could not capture ' + hostOf(url) + ': ' + reason);
  }
  return json.data;
}

// Captures `url` in a headless browser. Returns a Figma Image, its pixel size,
// the final URL after redirects, and (when asked) the page's links.
async function captureScreenshot(url, opts, force) {
  var data;
  var links = null;
  if (opts.links) {
    try {
      data = await requestCapture(url, opts, force, true);
      var fn = data['function'];
      var value = fn && (fn.value !== undefined ? fn.value : fn);
      if (fn && fn.isFulfilled === false) value = null;
      if (value && value.links) links = value.links;
    } catch (e) {
      if (e.fatal) throw e;
      data = null; // Link extraction unavailable: fall back to a plain capture.
    }
  }
  if (!data) data = await requestCapture(url, opts, force, false);

  var shot = data.screenshot;
  if (shot.width > MAX_IMAGE_PX || shot.height > MAX_IMAGE_PX) {
    throw new Error(
      'The page is ' + shot.width + '×' + shot.height + 'px, larger than Figma allows (' + MAX_IMAGE_PX +
      'px). Turn off "Full page" or "Retina 2×" and try again.'
    );
  }

  var image = await figma.createImageAsync(shot.url);
  var size = await image.getSizeAsync();
  return {
    image: image,
    pxWidth: size.width,
    pxHeight: size.height,
    finalUrl: data.url || url,
    links: links
  };
}

// ---------------------------------------------------------------------------
// Building canvas nodes
// ---------------------------------------------------------------------------

var fontReady = null;
function ensureFont() {
  if (!fontReady) {
    fontReady = figma.loadFontAsync({ family: 'Inter', style: 'Regular' })
      .then(function () { return true; })
      .catch(function () { return false; });
  }
  return fontReady;
}

function solid(hex) {
  var n = parseInt(hex.replace('#', ''), 16);
  return [{ type: 'SOLID', color: { r: (n >> 16 & 255) / 255, g: (n >> 8 & 255) / 255, b: (n & 255) / 255 } }];
}

function imageFill(image) {
  return [{ type: 'IMAGE', imageHash: image.hash, scaleMode: 'FILL' }];
}

async function makeLabel(text, size, color) {
  if (!(await ensureFont())) return null;
  var label = figma.createText();
  label.fontName = { family: 'Inter', style: 'Regular' };
  label.fontSize = size;
  label.characters = text;
  label.fills = solid(color);
  return label;
}

async function buildBrowserBar(url, width) {
  var bar = figma.createFrame();
  bar.name = 'Browser bar';
  bar.layoutMode = 'HORIZONTAL';
  bar.primaryAxisSizingMode = 'FIXED';
  bar.counterAxisSizingMode = 'FIXED';
  bar.counterAxisAlignItems = 'CENTER';
  bar.resize(width, 40);
  bar.paddingLeft = 14;
  bar.paddingRight = 14;
  bar.itemSpacing = 8;
  bar.fills = solid('#EEEEF1');

  ['#FF5F57', '#FEBC2E', '#28C840'].forEach(function (color) {
    var dot = figma.createEllipse();
    dot.name = 'Window control';
    dot.resize(12, 12);
    dot.fills = solid(color);
    bar.appendChild(dot);
  });

  // Back button: in prototypes it goes back to the previous page.
  var back = figma.createFrame();
  back.name = 'Back';
  back.layoutMode = 'HORIZONTAL';
  back.primaryAxisAlignItems = 'CENTER';
  back.counterAxisAlignItems = 'CENTER';
  back.resize(26, 26);
  back.cornerRadius = 6;
  back.fills = [];
  var arrow = await makeLabel('←', 15, '#55555F');
  if (arrow) back.appendChild(arrow);
  bar.appendChild(back);
  back.setPluginData('role', 'back');

  // Address pill: in prototypes it opens the real, live site.
  var pill = figma.createFrame();
  pill.name = 'Address';
  pill.layoutMode = 'HORIZONTAL';
  pill.counterAxisAlignItems = 'CENTER';
  pill.primaryAxisAlignItems = 'CENTER';
  pill.counterAxisSizingMode = 'FIXED';
  pill.resize(100, 26);
  pill.cornerRadius = 7;
  pill.paddingLeft = 12;
  pill.paddingRight = 12;
  pill.itemSpacing = 6;
  pill.fills = solid('#FFFFFF');
  bar.appendChild(pill);
  pill.layoutGrow = 1;
  pill.setPluginData('role', 'address');
  // Keep the pill visually centred by mirroring the left-hand controls.
  bar.paddingRight = 14 + 3 * 12 + 26 + 3 * 8 + 8;

  var label = await makeLabel(displayUrl(url), 12, '#55555F');
  if (label) {
    label.name = 'URL';
    pill.appendChild(label);
    label.layoutGrow = 1;
    label.textAutoResize = 'HEIGHT';
    label.textTruncation = 'ENDING';
    label.maxLines = 1;
    label.textAlignHorizontal = 'CENTER';
  }
  var live = await makeLabel('↗', 12, '#8A8A94');
  if (live) { live.name = 'Open live'; pill.appendChild(live); }
  return bar;
}

// Transparent click areas over each link in the screenshot.
function buildHotspots(screen, links, ratio) {
  screen.children.slice().forEach(function (child) {
    if (child.getPluginData('href')) child.remove();
  });
  if (!links || !links.length || !canPrototype()) return 0;

  var count = 0;
  links.forEach(function (link) {
    var x = Math.round(link.x * ratio);
    var y = Math.round(link.y * ratio);
    var w = Math.max(4, Math.round(link.w * ratio));
    var h = Math.max(4, Math.round(link.h * ratio));
    if (x >= screen.width || y >= screen.height) return;
    w = Math.min(w, screen.width - Math.max(0, x));
    h = Math.min(h, screen.height - Math.max(0, y));

    var hotspot = figma.createFrame();
    hotspot.name = 'Link · ' + (link.text || pathLabel(link.href));
    hotspot.fills = [];
    hotspot.clipsContent = false;
    hotspot.resize(w, h);
    hotspot.x = Math.max(0, x);
    hotspot.y = Math.max(0, y);
    hotspot.setPluginData('href', link.href);
    screen.appendChild(hotspot);
    count++;
  });
  return count;
}

function storeEmbedData(node, url, opts, screenId, finalUrl, links) {
  node.setPluginData('url', url);
  node.setPluginData('finalUrl', finalUrl || url);
  node.setPluginData('opts', JSON.stringify({
    width: opts.width, height: opts.height, fullPage: !!opts.fullPage, scale: opts.scale, links: !!opts.links
  }));
  node.setPluginData('screenId', screenId);
  node.setPluginData('capturedAt', new Date().toISOString());
  node.setPluginData('links', JSON.stringify(links || []));
  node.setSharedPluginData(PLUGIN_KEY, 'url', url);
  node.setRelaunchData({
    refresh: 'Re-capture ' + hostOf(url),
    live: 'Use the real page in a live browser window',
    open: displayUrl(url)
  });
}

async function createSnapshotEmbed(url, opts) {
  var shot = await captureScreenshot(url, opts, false);
  var cssWidth = opts.width;
  var cssHeight = Math.round(shot.pxHeight * (cssWidth / shot.pxWidth));
  var ratio = cssWidth / (shot.pxWidth / opts.scale);

  var container;
  try {
    container = figma.createFrame();
  } catch (e) {
    container = null;
  }

  if (!container) {
    // Editors without frames: fall back to a bare image.
    var rect = figma.createRectangle();
    rect.name = 'Embed · ' + hostOf(url);
    rect.resize(cssWidth, cssHeight);
    rect.fills = imageFill(shot.image);
    storeEmbedData(rect, url, opts, rect.id, shot.finalUrl, shot.links);
    return { node: rect, links: shot.links || [], finalUrl: shot.finalUrl };
  }

  // The page itself: a frame filled with the screenshot, holding the hotspots.
  var screen = figma.createFrame();
  screen.name = 'Page';
  screen.resize(cssWidth, cssHeight);
  screen.fills = imageFill(shot.image);
  screen.clipsContent = true;
  buildHotspots(screen, shot.links, ratio);

  container.name = (opts.namePrefix || 'Embed · ') + hostOf(url) + (opts.namePrefix ? ' ' + pathLabel(url) : '');
  container.layoutMode = 'VERTICAL';
  container.primaryAxisSizingMode = 'AUTO';
  container.counterAxisSizingMode = 'FIXED';
  container.resize(cssWidth, cssHeight);
  container.itemSpacing = 0;
  container.clipsContent = true;
  container.fills = solid('#FFFFFF');

  if (opts.chrome) {
    container.cornerRadius = 12;
    container.strokes = solid('#D9D9DE');
    container.strokeWeight = 1;
    container.strokeAlign = 'OUTSIDE';
    container.effects = [{
      type: 'DROP_SHADOW', visible: true, blendMode: 'NORMAL',
      color: { r: 0, g: 0, b: 0, a: 0.12 }, offset: { x: 0, y: 12 }, radius: 32, spread: 0
    }];
    var bar = await buildBrowserBar(url, cssWidth);
    container.appendChild(bar);
    bar.layoutAlign = 'STRETCH';
  }
  container.appendChild(screen);
  storeEmbedData(container, url, opts, screen.id, shot.finalUrl, shot.links);
  return { node: container, links: shot.links || [], finalUrl: shot.finalUrl };
}

async function createLiveEmbed(url) {
  // FigJam only: Figma unfurls supported providers into an interactive embed,
  // and anything else into a link card.
  var node = await figma.createLinkPreviewAsync(url);
  return { node: node, links: [], finalUrl: url };
}

// ---------------------------------------------------------------------------
// Prototype wiring: hotspots → captured pages (or the live site)
// ---------------------------------------------------------------------------

function embedsOnPage() {
  return figma.currentPage.children.filter(function (node) {
    return node.getPluginData && node.getPluginData('url');
  });
}

async function findScreen(root) {
  var id = root.getPluginData('screenId');
  if (root.id === id) return root;
  var node = await figma.getNodeByIdAsync(id);
  return node && !node.removed ? node : null;
}

function findByRole(node, role) {
  if (!('findOne' in node)) return null;
  return node.findOne(function (n) { return n.getPluginData('role') === role; });
}

function click(action) {
  return [{ trigger: { type: 'ON_CLICK' }, actions: [action] }];
}

async function relinkPrototype() {
  if (!canPrototype()) return;
  var embeds = embedsOnPage();
  var byKey = {};
  embeds.forEach(function (node) {
    if (node.type !== 'FRAME') return;
    byKey[pageKey(node.getPluginData('url'))] = node;
    byKey[pageKey(node.getPluginData('finalUrl'))] = node;
  });

  for (var i = 0; i < embeds.length; i++) {
    var root = embeds[i];
    if (root.type !== 'FRAME') continue;
    var liveUrl = root.getPluginData('finalUrl') || root.getPluginData('url');

    var back = findByRole(root, 'back');
    if (back) await back.setReactionsAsync(click({ type: 'BACK' }));
    var address = findByRole(root, 'address');
    if (address) await address.setReactionsAsync(click({ type: 'URL', url: liveUrl }));

    var screen = await findScreen(root);
    if (!screen || !('children' in screen)) continue;
    for (var j = 0; j < screen.children.length; j++) {
      var hotspot = screen.children[j];
      var href = hotspot.getPluginData('href');
      if (!href) continue;
      var target = byKey[pageKey(href)];
      var action = target && target.id !== root.id
        ? { type: 'NODE', destinationId: target.id, navigation: 'NAVIGATE', transition: null, preserveScrollPosition: false }
        : { type: 'URL', url: href };
      await hotspot.setReactionsAsync(click(action));
    }
  }
}

function addFlowStart(node) {
  if (!canPrototype() || node.type !== 'FRAME') return;
  var page = figma.currentPage;
  var flows = page.flowStartingPoints || [];
  if (flows.some(function (f) { return f.nodeId === node.id; })) return;
  page.flowStartingPoints = flows.concat([{ nodeId: node.id, name: hostOf(node.getPluginData('url')) }]);
}

// ---------------------------------------------------------------------------
// Finding & refreshing existing embeds
// ---------------------------------------------------------------------------

function embedRootOf(node) {
  var current = node;
  while (current && current.type !== 'PAGE' && current.type !== 'DOCUMENT') {
    if (current.getPluginData && current.getPluginData('url')) return current;
    current = current.parent;
  }
  return null;
}

function selectedEmbeds() {
  var seen = {};
  var out = [];
  figma.currentPage.selection.forEach(function (node) {
    var root = embedRootOf(node);
    if (root && !seen[root.id]) {
      seen[root.id] = true;
      out.push(root);
    }
  });
  return out;
}

function describeSelection() {
  return selectedEmbeds().map(function (node) {
    var links = 0;
    try { links = JSON.parse(node.getPluginData('links') || '[]').length; } catch (e) { links = 0; }
    return {
      id: node.id,
      url: node.getPluginData('url'),
      capturedAt: node.getPluginData('capturedAt'),
      links: links
    };
  });
}

async function refreshEmbed(root, settings) {
  var url = root.getPluginData('url');
  var opts = {};
  try { opts = JSON.parse(root.getPluginData('opts') || '{}'); } catch (e) { opts = {}; }
  opts.width = opts.width || settings.width;
  opts.height = opts.height || settings.height;
  opts.scale = opts.scale || 1;
  opts.links = opts.links !== undefined ? opts.links : settings.links;
  opts.apiKey = settings.apiKey;

  var screen = await findScreen(root);
  if (!screen || !('fills' in screen)) {
    throw new Error('The screenshot layer inside "' + root.name + '" was deleted.');
  }

  var shot = await captureScreenshot(url, opts, true);
  var width = screen.width;
  screen.resize(width, Math.round(shot.pxHeight * (width / shot.pxWidth)));
  screen.fills = imageFill(shot.image);
  if (screen.type === 'FRAME') buildHotspots(screen, shot.links, width / (shot.pxWidth / opts.scale));
  root.setPluginData('capturedAt', new Date().toISOString());
  root.setPluginData('finalUrl', shot.finalUrl);
  root.setPluginData('links', JSON.stringify(shot.links || []));
}

async function refreshSelection(settings) {
  var embeds = selectedEmbeds();
  if (!embeds.length) throw new Error('Select an embed made by this plugin to refresh it.');
  var failures = [];
  for (var i = 0; i < embeds.length; i++) {
    status('Refreshing ' + (i + 1) + ' of ' + embeds.length + '…');
    try {
      await refreshEmbed(embeds[i], settings);
    } catch (e) {
      failures.push(e.message || String(e));
    }
  }
  await relinkPrototype();
  if (failures.length) throw new Error(failures.join('\n'));
  return embeds.length;
}

// ---------------------------------------------------------------------------
// Embedding new URLs
// ---------------------------------------------------------------------------

// Lays nodes out in a grid that starts at the viewport centre.
function makePlacer() {
  var center = figma.viewport.center;
  var origin = { x: Math.round(center.x), y: Math.round(center.y) };
  var x = origin.x;
  var y = origin.y;
  var col = 0;
  var rowHeight = 0;
  return function place(node) {
    if (col === GRID_COLUMNS) {
      col = 0;
      x = origin.x;
      y += rowHeight + GAP;
      rowHeight = 0;
    }
    node.x = x;
    node.y = y;
    x += Math.round(node.width) + GAP;
    rowHeight = Math.max(rowHeight, Math.round(node.height));
    col++;
  };
}

// Same-site pages linked from `links`, in page order, not already captured.
function pagesToFollow(fromUrl, links, limit, taken) {
  var origin = originOf(fromUrl);
  var out = [];
  for (var i = 0; i < links.length && out.length < limit; i++) {
    var href = links[i].href;
    if (originOf(href) !== origin) continue;
    if (/\.(pdf|zip|png|jpe?g|gif|svg|mp4|mp3)(\?|$)/i.test(href)) continue;
    var key = pageKey(href);
    if (taken[key]) continue;
    taken[key] = true;
    out.push(href.replace(/#.*$/, ''));
  }
  return out;
}

async function embedUrls(rawUrls, settings) {
  var urls = [];
  var invalid = [];
  rawUrls.forEach(function (raw) {
    if (!String(raw).trim()) return;
    var url = normalizeUrl(raw);
    if (url) urls.push(url); else invalid.push(raw);
  });
  if (invalid.length) throw new Error('Not a valid web address: ' + invalid.join(', '));
  if (!urls.length) throw new Error('Paste at least one URL.');

  var live = settings.liveEmbed && figma.editorType === 'figjam';
  var follow = live || !canPrototype() ? 0 : Math.max(0, Math.min(20, parseInt(settings.follow, 10) || 0));
  var place = makePlacer();
  var created = [];
  var failures = [];

  // Pages already on the canvas don't need to be captured again.
  var taken = {};
  embedsOnPage().forEach(function (node) {
    taken[pageKey(node.getPluginData('url'))] = true;
    taken[pageKey(node.getPluginData('finalUrl'))] = true;
  });

  var queue = urls.map(function (u) { return { url: u, primary: true }; });
  urls.forEach(function (u) { taken[pageKey(u)] = true; });
  var total = queue.length;

  for (var i = 0; i < queue.length; i++) {
    var item = queue[i];
    status((live ? 'Embedding ' : 'Capturing ') + displayUrl(item.url) + ' (' + (i + 1) + '/' + total + ')…');
    try {
      var opts = {};
      for (var k in settings) opts[k] = settings[k];
      if (!item.primary) opts.namePrefix = 'Page · ';
      var result = live ? await createLiveEmbed(item.url) : await createSnapshotEmbed(item.url, opts);
      figma.currentPage.appendChild(result.node);
      place(result.node);
      created.push(result.node);
      if (item.primary) {
        addFlowStart(result.node);
        taken[pageKey(result.finalUrl)] = true;
        if (follow) {
          var extra = pagesToFollow(result.finalUrl, result.links, follow, taken);
          extra.forEach(function (href) { queue.push({ url: href, primary: false }); });
          total += extra.length;
        }
      }
    } catch (e) {
      failures.push(e.message || String(e));
      if (e.fatal) break;
    }
  }

  if (created.length) {
    await relinkPrototype();
    figma.currentPage.selection = created;
    figma.viewport.scrollAndZoomIntoView(created);
  }
  if (failures.length) {
    var msg = failures.join('\n');
    if (created.length) msg = 'Embedded ' + created.length + ', but:\n' + msg;
    throw new Error(msg);
  }
  return created.length;
}

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

function sizeFor(mode) {
  return mode === 'live' ? liveSize : UI_SIZE;
}

function openUi(mode, url) {
  var size = sizeFor(mode);
  figma.showUI(__html__, { width: size.width, height: size.height, themeColors: true, title: 'Web Embed' });
  return loadSettings().then(function (settings) {
    post({
      type: 'init',
      mode: mode,
      url: url || null,
      editorType: figma.editorType,
      settings: settings,
      selection: describeSelection()
    });
  });
}

async function runCommand() {
  var command = figma.command;
  var settings = await loadSettings();

  if (command === 'refresh') {
    try {
      var n = await refreshSelection(settings);
      figma.closePlugin('Refreshed ' + n + ' embed' + (n === 1 ? '' : 's'));
    } catch (e) {
      figma.closePlugin('⚠️ ' + (e.message || e));
    }
    return;
  }

  if (command === 'open') {
    var embeds = selectedEmbeds();
    if (!embeds.length) { figma.closePlugin('Select an embed first.'); return; }
    embeds.forEach(function (node) { figma.openExternal(node.getPluginData('url')); });
    figma.closePlugin();
    return;
  }

  if (command === 'live') {
    var selected = selectedEmbeds();
    await openUi('live', selected.length ? selected[0].getPluginData('url') : null);
    return;
  }

  await openUi('main');
}

figma.on('selectionchange', function () {
  post({ type: 'selection', selection: describeSelection() });
});

figma.ui.onmessage = async function (msg) {
  var settings = await loadSettings();

  if (msg.type === 'save-settings') {
    for (var k in msg.settings) settings[k] = msg.settings[k];
    await figma.clientStorage.setAsync(SETTINGS_KEY, settings);
    return;
  }

  if (msg.type === 'embed') {
    for (var key in msg.settings) settings[key] = msg.settings[key];
    await figma.clientStorage.setAsync(SETTINGS_KEY, settings);
    // One-off overrides (e.g. "Add to canvas" from the live browser) aren't saved.
    if (msg.override) for (var o in msg.override) settings[o] = msg.override[o];
    try {
      var count = await embedUrls(msg.urls || [], settings);
      status('Embedded ' + count + ' page' + (count === 1 ? '' : 's') + '.' +
        (canPrototype() && settings.links && !settings.liveEmbed ? ' Press Present (▶) to click through.' : ''), 'success');
    } catch (e) {
      status(e.message || String(e), 'error');
    }
    post({ type: 'done' });
    return;
  }

  if (msg.type === 'refresh') {
    try {
      var refreshed = await refreshSelection(settings);
      status('Refreshed ' + refreshed + ' embed' + (refreshed === 1 ? '' : 's') + '.', 'success');
    } catch (e) {
      status(e.message || String(e), 'error');
    }
    post({ type: 'done' });
    post({ type: 'selection', selection: describeSelection() });
    return;
  }

  if (msg.type === 'open-external' && msg.url) {
    figma.openExternal(msg.url);
    return;
  }

  if (msg.type === 'resize') {
    var size = sizeFor(msg.mode);
    figma.ui.resize(size.width, size.height);
    return;
  }

  if (msg.type === 'resize-to') {
    liveSize = {
      width: Math.max(420, Math.min(2400, Math.round(msg.width))),
      height: Math.max(320, Math.min(1600, Math.round(msg.height)))
    };
    figma.ui.resize(liveSize.width, liveSize.height);
    return;
  }

  if (msg.type === 'close') {
    figma.closePlugin();
  }
};

runCommand();
