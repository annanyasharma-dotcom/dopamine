// Web Embed — Figma / FigJam plugin (main thread).
//
// The Figma canvas cannot host live, interactive web content, so this plugin
// embeds a website as a captured screenshot that remembers its URL and can be
// refreshed at any time. In FigJam it can also create native live embeds
// (YouTube, Figma, Loom, …) through figma.createLinkPreviewAsync.
//
// Plain JavaScript on purpose: no build step, import manifest.json and go.

var PLUGIN_KEY = 'web-embed';
var SETTINGS_KEY = 'web-embed:settings';
var UI_SIZE = { width: 340, height: 620 };
var LIVE_SIZE = { width: 900, height: 640 };
var MAX_IMAGE_PX = 4096; // Figma's limit for an image in either dimension.

var DEFAULT_SETTINGS = {
  width: 1440,
  height: 900,
  fullPage: false,
  scale: 1,
  chrome: true,
  liveEmbed: false,
  apiKey: ''
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeUrl(raw) {
  var url = String(raw || '').trim();
  if (!url) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = 'https://' + url;
  if (!/^https?:\/\//i.test(url)) return null;
  // Light validation: needs something that looks like a host.
  var host = url.replace(/^https?:\/\//i, '').split(/[/?#]/)[0];
  if (!host || host.indexOf('.') === -1 && host.indexOf('localhost') !== 0) return null;
  return url;
}

function hostOf(url) {
  return url.replace(/^https?:\/\//i, '').split(/[/?#]/)[0].replace(/^www\./, '');
}

function displayUrl(url) {
  return url.replace(/^https?:\/\//i, '').replace(/\/$/, '');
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

// ---------------------------------------------------------------------------
// Capturing
// ---------------------------------------------------------------------------

// Renders `url` in a headless browser via the Microlink API and returns a
// Figma Image plus its pixel size.
async function captureScreenshot(url, opts, force) {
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
    throw new Error('Free screenshot quota reached for today. Add a Microlink API key in Settings, or try again tomorrow.');
  }
  if (!json || json.status !== 'success' || !json.data || !json.data.screenshot) {
    var reason = (json && json.message) || ('HTTP ' + response.status);
    throw new Error('Could not capture ' + hostOf(url) + ': ' + reason);
  }

  var shot = json.data.screenshot;
  if (shot.width > MAX_IMAGE_PX || shot.height > MAX_IMAGE_PX) {
    throw new Error(
      'The page is ' + shot.width + '×' + shot.height + 'px, larger than Figma allows (' + MAX_IMAGE_PX +
      'px). Turn off "Full page" or "Retina 2×" and try again.'
    );
  }

  var image = await figma.createImageAsync(shot.url);
  var size = await image.getSizeAsync();
  return { image: image, pxWidth: size.width, pxHeight: size.height };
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
  pill.fills = solid('#FFFFFF');
  bar.appendChild(pill);
  pill.layoutGrow = 1;
  // Keep the pill visually centred by mirroring the dots' width on the right.
  bar.paddingRight = 14 + 3 * 12 + 2 * 8 + 8;

  if (await ensureFont()) {
    var label = figma.createText();
    label.name = 'URL';
    label.fontName = { family: 'Inter', style: 'Regular' };
    label.fontSize = 12;
    label.characters = displayUrl(url);
    label.fills = solid('#55555F');
    pill.appendChild(label);
    label.layoutGrow = 1;
    label.textAutoResize = 'HEIGHT';
    label.textTruncation = 'ENDING';
    label.maxLines = 1;
    label.textAlignHorizontal = 'CENTER';
  }
  return bar;
}

function storeEmbedData(node, url, opts, screenId) {
  node.setPluginData('url', url);
  node.setPluginData('opts', JSON.stringify({
    width: opts.width, height: opts.height, fullPage: !!opts.fullPage, scale: opts.scale
  }));
  node.setPluginData('screenId', screenId);
  node.setPluginData('capturedAt', new Date().toISOString());
  node.setSharedPluginData(PLUGIN_KEY, 'url', url);
  node.setRelaunchData({
    refresh: 'Re-capture ' + hostOf(url),
    live: 'Interact with the page in a preview window',
    open: displayUrl(url)
  });
}

async function createSnapshotEmbed(url, opts) {
  var shot = await captureScreenshot(url, opts, false);
  var cssWidth = opts.width;
  var cssHeight = Math.round(shot.pxHeight * (cssWidth / shot.pxWidth));

  var screen = figma.createRectangle();
  screen.name = 'Screenshot';
  screen.resize(cssWidth, cssHeight);
  screen.fills = imageFill(shot.image);

  var container;
  try {
    container = figma.createFrame();
  } catch (e) {
    container = null; // e.g. editors without frames: fall back to the bare image.
  }

  if (!container) {
    screen.name = 'Embed · ' + hostOf(url);
    storeEmbedData(screen, url, opts, screen.id);
    return screen;
  }

  container.name = 'Embed · ' + hostOf(url);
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
  storeEmbedData(container, url, opts, screen.id);
  return container;
}

async function createLiveEmbed(url) {
  // FigJam only: Figma unfurls supported providers into an interactive embed,
  // and anything else into a link card.
  return figma.createLinkPreviewAsync(url);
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
    return {
      id: node.id,
      url: node.getPluginData('url'),
      capturedAt: node.getPluginData('capturedAt')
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
  opts.apiKey = settings.apiKey;

  var screen = root.id === root.getPluginData('screenId')
    ? root
    : await figma.getNodeByIdAsync(root.getPluginData('screenId'));
  if (!screen || screen.removed || !('fills' in screen)) {
    throw new Error('The screenshot layer inside "' + root.name + '" was deleted.');
  }

  var shot = await captureScreenshot(url, opts, true);
  var width = screen.width;
  screen.resize(width, Math.round(shot.pxHeight * (width / shot.pxWidth)));
  screen.fills = imageFill(shot.image);
  root.setPluginData('capturedAt', new Date().toISOString());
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
  if (failures.length) throw new Error(failures.join('\n'));
  return embeds.length;
}

// ---------------------------------------------------------------------------
// Embedding new URLs
// ---------------------------------------------------------------------------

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
  var center = figma.viewport.center;
  var x = Math.round(center.x);
  var y = Math.round(center.y);
  var created = [];
  var failures = [];

  for (var i = 0; i < urls.length; i++) {
    status((live ? 'Embedding ' : 'Capturing ') + hostOf(urls[i]) + (urls.length > 1 ? ' (' + (i + 1) + '/' + urls.length + ')' : '') + '…');
    try {
      var node = live ? await createLiveEmbed(urls[i]) : await createSnapshotEmbed(urls[i], settings);
      figma.currentPage.appendChild(node);
      node.x = x;
      node.y = y - Math.round(node.height / 2);
      x += Math.round(node.width) + 80;
      created.push(node);
    } catch (e) {
      failures.push(e.message || String(e));
    }
  }

  if (created.length) {
    // Centre the whole row on where the user was looking.
    var shift = Math.round((x - 80 - center.x) / 2);
    created.forEach(function (n) { n.x -= shift; });
    figma.currentPage.selection = created;
    figma.viewport.scrollAndZoomIntoView(created);
  }
  if (failures.length) throw new Error(failures.join('\n'));
  return created.length;
}

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

function openUi(mode, url) {
  var size = mode === 'live' ? LIVE_SIZE : UI_SIZE;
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
    try {
      var count = await embedUrls(msg.urls || [], settings);
      status('Embedded ' + count + ' page' + (count === 1 ? '' : 's') + '.', 'success');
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
    var size = msg.mode === 'live' ? LIVE_SIZE : UI_SIZE;
    figma.ui.resize(size.width, size.height);
    return;
  }

  if (msg.type === 'close') {
    figma.closePlugin();
  }
};

runCommand();
