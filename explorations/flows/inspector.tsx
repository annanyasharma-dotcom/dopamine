import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './inspector.css';

/*
 * Inspector: tap anything inside the phone to see which Dopamine component it is and how each
 * style value resolves through the design tokens. Every declaration links to its line in the
 * GitHub repo, and those lines are fetched live from the repo's main branch and checked against
 * what the browser is actually rendering.
 */

const OWNER = 'annanyasharma-dotcom';
const REPO = 'dopamine';
const REPO_URL = `https://github.com/${OWNER}/${REPO}`;

// Every stylesheet this page is built from, as written in the repo (bundled at build time; used to
// find which file and line a rule lives in, and as a fallback if GitHub can't be reached).
const rawCss = {
  ...import.meta.glob('../../src/**/*.css', { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob('./**/*.css', { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;
const repoPath = (key: string) => (key.startsWith('../../') ? key.slice(6) : `explorations/flows/${key.slice(2)}`);
const bundled: Record<string, string> = Object.fromEntries(
  Object.entries(rawCss)
    .filter(([k]) => !k.includes('/node_modules/'))
    .map(([k, v]) => [repoPath(k), v]),
);

// Component folders in src/components → used to name what was tapped and link its source.
const componentFiles = Object.keys(import.meta.glob('../../src/components/*/*.{tsx,css}')).map(repoPath);
const components = [...new Set(componentFiles.map((p) => p.split('/')[2]))];
const flowFiles: Record<string, string> = {
  signin: 'explorations/flows/src/SignIn/SignInFlow',
  elogin: 'explorations/flows/src/EmailLogin/EmailLoginFlow',
  shop: 'explorations/flows/src/Shop/Shop',
};

/* ---------- GitHub (live) ---------- */

type Live = { sha: string | null; status: 'loading' | 'live' | 'offline' };
const ghCache = new Map<string, Promise<string | null>>();
let liveSha: string | null = null;

function fetchFromGitHub(path: string): Promise<string | null> {
  if (!ghCache.has(path)) {
    const ref = liveSha ?? 'main';
    ghCache.set(
      path,
      fetch(`https://raw.githubusercontent.com/${OWNER}/${REPO}/${ref}/${path}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.text() : null))
        .catch(() => null),
    );
  }
  return ghCache.get(path)!;
}

/* ---------- CSSOM resolution ---------- */

type Rule = { selectors: string[]; style: CSSStyleDeclaration; order: number };
let rulesCache: Rule[] | null = null;

function splitSelectors(text: string) {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

function allRules(): Rule[] {
  if (rulesCache) return rulesCache;
  const out: Rule[] = [];
  const walk = (list: CSSRuleList) => {
    for (const r of Array.from(list)) {
      if (r instanceof CSSStyleRule) out.push({ selectors: splitSelectors(r.selectorText), style: r.style, order: out.length });
      else if (r instanceof CSSMediaRule) {
        if (matchMedia(r.media.mediaText).matches) walk(r.cssRules);
      } else if ('cssRules' in r && !(r instanceof CSSKeyframesRule) && !(r instanceof CSSFontFaceRule)) walk((r as CSSGroupingRule).cssRules);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      walk(sheet.cssRules);
    } catch {
      /* cross-origin sheet (fonts): skip */
    }
  }
  return (rulesCache = out);
}

function specificity(sel: string) {
  const s = sel.replace(/::?[\w-]+\(/g, ' (');
  const ids = (s.match(/#[\w-]+/g) || []).length;
  const cls = (sel.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)(?!not\b|is\b|where\b)[\w-]+/g) || []).length;
  const types = (sel.replace(/[#.:][\w-]+|\[[^\]]+\]|::?[\w-]+/g, ' ').match(/(^|[\s>+~(])[a-z][\w-]*/gi) || []).length;
  return ids * 1e6 + cls * 1e3 + types;
}

const STATEFUL = /:(hover|active|focus|focus-visible|focus-within)\b/;

type Decl = { prop: string; value: string; selector: string; node: Element; inherited: boolean };

/** The declaration that wins for `props` on `el` (resting state, ignoring :hover/:active), walking up for inherited props. */
function declared(el: Element, props: string[], inherit: boolean): Decl | null {
  for (let node: Element | null = el; node; node = inherit ? node.parentElement : null) {
    const inline = (node as HTMLElement).style;
    for (const p of props) {
      const v = inline?.getPropertyValue(p);
      if (v) return { prop: p, value: v.trim(), selector: 'style attribute', node, inherited: node !== el };
    }
    let best: { d: Decl; rank: number } | null = null;
    for (const r of allRules()) {
      for (const p of props) {
        const v = r.style.getPropertyValue(p);
        if (!v) continue;
        for (const sel of r.selectors) {
          if (STATEFUL.test(sel)) continue;
          let ok = false;
          try {
            ok = node.matches(sel);
          } catch {
            ok = false;
          }
          if (!ok) continue;
          const rank = (r.style.getPropertyPriority(p) ? 1e12 : 0) + specificity(sel) * 1e4 + r.order;
          if (!best || rank >= best.rank) best = { d: { prop: p, value: v.trim(), selector: sel, node, inherited: node !== el }, rank };
        }
        break; // first matching prop name in this rule wins (longhand over shorthand)
      }
    }
    if (best) return best.d;
  }
  return null;
}

/* ---------- Source lookup ---------- */

type Source = { path: string; line: number; text: string };
const norm = (s: string) =>
  s
    .replace(/['"]/g, '')
    .replace(/\s+/g, '')
    .toLowerCase()
    // undo build minification so source and rendered values compare equal
    .replace(/#([0-9a-f])([0-9a-f])([0-9a-f])(?![0-9a-f])/g, '#$1$1$2$2$3$3')
    .replace(/(^|[^\d.])0\.(\d)/g, '$1.$2')
    .replace(/(^|[^\d.])0(px|rem|em|%)/g, '$10');

function locate(texts: Record<string, string>, selector: string, prop: string): Source | null {
  const nSel = norm(selector);
  const propRe = new RegExp(`(^|[\\s;{])${prop.replace(/[-]/g, '\\-')}\\s*:`);
  for (const [path, text] of Object.entries(texts)) {
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const nl = norm(lines[i]);
      if (!nl.includes(nSel)) continue;
      const at = nl.indexOf(nSel);
      const after = nl[at + nSel.length];
      if (after !== '{' && after !== ',' && after !== undefined) continue;
      for (let j = i; j < Math.min(lines.length, i + 400); j++) {
        if (propRe.test(lines[j])) return { path, line: j + 1, text: lines[j].trim() };
        if (j > i && /^\s*\}/.test(lines[j])) break;
        if (j === i && lines[j].includes('}')) break;
      }
    }
  }
  return null;
}

/* ---------- Inspection model ---------- */

type ChainStep = { name: string; value: string; selector: string; depth: number };
type Row = { label: string; computed: string; decl: Decl; chain: ChainStep[] };
type Inspection = {
  el: Element;
  crumb: string;
  tag: string;
  classes: string[];
  size: string;
  component: { name: string; files: string[]; local: boolean } | null;
  textStyle: string | null;
  rows: Row[];
};

const ROWS: { label: string; props: string[]; computed: string; inherit?: boolean }[] = [
  { label: 'background', props: ['background-color', 'background'], computed: 'background-color' },
  { label: 'color', props: ['color'], computed: 'color', inherit: true },
  { label: 'font-size', props: ['font-size', 'font'], computed: 'font-size', inherit: true },
  { label: 'font-weight', props: ['font-weight', 'font'], computed: 'font-weight', inherit: true },
  { label: 'line-height', props: ['line-height', 'font'], computed: 'line-height', inherit: true },
  { label: 'padding', props: ['padding'], computed: 'padding' },
  { label: 'gap', props: ['gap'], computed: 'gap' },
  { label: 'border-radius', props: ['border-radius'], computed: 'border-radius' },
  { label: 'border', props: ['border', 'border-color'], computed: 'border-color' },
  { label: 'box-shadow', props: ['box-shadow'], computed: 'box-shadow' },
  { label: 'height', props: ['height', 'min-height'], computed: 'height' },
];

function varsIn(value: string) {
  return [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1]);
}

function chainFor(node: Element, value: string, depth = 0, seen = new Set<string>()): ChainStep[] {
  if (depth > 5) return [];
  const out: ChainStep[] = [];
  for (const name of varsIn(value)) {
    if (seen.has(name)) continue;
    seen.add(name);
    const d = declared(node, [name], true);
    if (!d) continue;
    out.push({ name, value: d.value, selector: d.selector, depth });
    out.push(...chainFor(d.node, d.value, depth + 1, seen));
  }
  return out;
}

function componentOf(el: Element) {
  for (let n: Element | null = el; n && !n.classList.contains('sc-phone__screen'); n = n.parentElement) {
    for (const c of Array.from(n.classList)) {
      const m = c.match(/^dp-([a-z0-9-]+?)(?:__|--|$)/);
      if (!m) continue;
      const block = m[1].replace(/-/g, '');
      const name = components.find((x) => x.toLowerCase() === block);
      if (name) return { name, files: componentFiles.filter((f) => f.split('/')[2] === name && !f.includes('.stories.')), local: false };
      if (flowFiles[m[1]]) {
        const base = flowFiles[m[1]];
        return { name: base.split('/').pop()!.replace(/Flow$/, '') + ' flow layout', files: [`${base}.tsx`.replace('Shop/Shop.tsx', 'Shop/ShopFlow.tsx'), `${base}.css`], local: true };
      }
    }
  }
  return null;
}

function hex(v: string) {
  const m = v.match(/rgba?\(([^)]+)\)/);
  if (!m) return v;
  const [r, g, b, a] = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
  if (a === 0) return 'transparent';
  const h = '#' + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('').toUpperCase();
  return a !== undefined && a < 1 ? `${h} · ${Math.round(a * 100)}%` : h;
}

function inspect(el: Element): Inspection {
  const cs = getComputedStyle(el);
  const r = el.getBoundingClientRect();
  const scale = r.width / ((el as HTMLElement).offsetWidth || r.width || 1);
  const rows: Row[] = [];
  for (const spec of ROWS) {
    const decl = declared(el, spec.props, !!spec.inherit);
    if (!decl) continue;
    // Skip inherited font values that only come from the page root (not part of the component).
    if (decl.inherited && (decl.node === document.documentElement || decl.node === document.body)) continue;
    if (/^(none|0|0px|normal|transparent|auto|initial|inherit|unset)$/.test(decl.value)) continue;
    const computed = cs.getPropertyValue(spec.computed);
    rows.push({ label: spec.label, computed, decl, chain: chainFor(decl.node, decl.value) });
  }
  const textStyle = (() => {
    for (let n: Element | null = el; n; n = n.parentElement) {
      const c = Array.from(n.classList).find((x) => x.startsWith('text-'));
      if (c) return c;
      if (n.classList.contains('sc-phone__screen')) break;
    }
    return null;
  })();
  const cls = Array.from(el.classList).find((c) => c.startsWith('dp-')) ?? el.classList[0];
  return {
    el,
    crumb: `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ''}`,
    tag: el.tagName.toLowerCase(),
    classes: Array.from(el.classList),
    size: `${Math.round(r.width / scale)} × ${Math.round(r.height / scale)}`,
    component: componentOf(el),
    textStyle,
    rows: rows.slice(0, 8),
  };
}

/* ---------- UI ---------- */

function useLive(): Live {
  const [live, setLive] = useState<Live>({ sha: null, status: 'loading' });
  useEffect(() => {
    fetch(`https://api.github.com/repos/${OWNER}/${REPO}/commits/main`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: { sha: string }) => {
        liveSha = j.sha;
        setLive({ sha: j.sha, status: 'live' });
      })
      .catch(() =>
        // API rate-limited or offline: raw files on main still work, so try one.
        fetchFromGitHub('src/tokens/tokens.css').then((t) => setLive({ sha: null, status: t ? 'live' : 'offline' })),
      );
  }, []);
  return live;
}

/** Fetches the files a selection touches from GitHub and returns path → text (falls back to the bundled copy). */
function useSources(paths: string[], live: Live) {
  const [texts, setTexts] = useState<Record<string, { text: string; fromGitHub: boolean }>>({});
  const key = paths.join('|');
  useEffect(() => {
    if (live.status === 'loading') return;
    let off = false;
    Promise.all(paths.map(async (p) => [p, live.status === 'live' ? await fetchFromGitHub(p) : null] as const)).then((res) => {
      if (off) return;
      setTexts((prev) => {
        const next = { ...prev };
        for (const [p, t] of res) next[p] = t ? { text: t, fromGitHub: true } : { text: bundled[p] ?? '', fromGitHub: false };
        return next;
      });
    });
    return () => {
      off = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, live.status]);
  return texts;
}

function Box({ el, kind }: { el: Element | null; kind: 'hover' | 'pick' }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const box = ref.current;
      if (box) {
        if (el && el.isConnected) {
          const r = el.getBoundingClientRect();
          Object.assign(box.style, { display: 'block', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
        } else box.style.display = 'none';
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [el]);
  return createPortal(<div ref={ref} className={`ix-box ix-box--${kind}`} aria-hidden />, document.body);
}

function SourceLink({ src, fromGitHub, verified }: { src: Source | null; fromGitHub?: boolean; verified?: boolean }) {
  if (!src) return null;
  const file = src.path.split('/').pop();
  return (
    <a className="ix-src" href={`${REPO_URL}/blob/${liveSha ?? 'main'}/${src.path}#L${src.line}`} target="_blank" rel="noreferrer" title={`${src.path} line ${src.line}${fromGitHub ? ' (fetched from GitHub)' : ''}`}>
      {verified && <span className="ix-ok" aria-label="matches GitHub">✓</span>}
      {file}:{src.line}
    </a>
  );
}

export function Inspector() {
  const live = useLive();
  const [hover, setHover] = useState<Element | null>(null);
  const [picked, setPicked] = useState<Element | null>(null);
  // Snapshot the tapped element and its parents right away: the tap may navigate and remove them.
  const [snaps, setSnaps] = useState<{ list: Inspection[]; at: number } | null>(null);
  const info = snaps ? snaps.list[snaps.at] : null;
  const select = (el: Element) => {
    rulesCache = null; // styles can change between taps (state classes)
    const path: Element[] = [];
    for (let n: Element | null = el; n && !n.classList.contains('sc-phone__screen') && path.length < 5; n = n.parentElement) path.unshift(n);
    setSnaps({ list: path.map(inspect), at: path.length - 1 });
    setPicked(el);
  };

  useEffect(() => {
    const inScreen = (t: EventTarget | null) => (t instanceof Element ? t.closest('.pr .sc-phone__screen') && t : null);
    const onMove = (e: PointerEvent) => {
      const t = inScreen(e.target);
      setHover((h) => (h === t ? h : (t as Element | null)));
    };
    // Capture phase, and never preventDefault: taps still drive the prototype.
    const onDown = (e: PointerEvent) => {
      const t = inScreen(e.target);
      if (!t || (t as Element).classList.contains('sc-phone__screen')) return;
      select(t as Element);
    };
    document.addEventListener('pointermove', onMove, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      document.removeEventListener('pointermove', onMove, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, []);

  // Files to pull from GitHub for this selection: the token file plus every stylesheet a row resolves through.
  const allTexts = bundled;
  const findSrc = (texts: Record<string, string>, sel: string, prop: string) => locate(texts, sel, prop);
  const neededPaths = new Set<string>(['src/tokens/tokens.css']);
  if (info) {
    for (const row of info.rows) {
      const s = findSrc(allTexts, row.decl.selector, row.decl.prop);
      if (s) neededPaths.add(s.path);
      for (const c of row.chain) {
        const cs = findSrc(allTexts, c.selector, c.name);
        if (cs) neededPaths.add(cs.path);
      }
    }
  }
  const sources = useSources([...neededPaths].sort(), live);

  /** Locate in the GitHub copy (if loaded) using the bundled copy to pick the file. */
  const resolve = (sel: string, prop: string, value: string) => {
    const local = findSrc(allTexts, sel, prop);
    if (!local) return { src: null, fromGitHub: false, verified: false };
    const remote = sources[local.path];
    const src = remote ? findSrc({ [local.path]: remote.text }, sel, prop) ?? local : local;
    const m = src.text.match(new RegExp(`${prop.replace(/-/g, '\\-')}\\s*:\\s*([^;]+)`));
    const verified = !!remote?.fromGitHub && !!m && norm(m[1].replace(/!important/, '')) === norm(value);
    return { src, fromGitHub: !!remote?.fromGitHub, verified };
  };

  const shortSha = live.sha?.slice(0, 7);

  return (
    <section className="ix" aria-label="Inspect">
      <header className="ix__head">
        <span className="ix__title">Inspect</span>
        <span className={`ix__live ix__live--${live.status}`}>
          <span className="ix__dot" />
          {live.status === 'loading' ? (
            'Connecting to GitHub…'
          ) : live.status === 'live' ? (
            <>
              Live from GitHub ·{' '}
              <a href={shortSha ? `${REPO_URL}/commit/${live.sha}` : `${REPO_URL}/tree/main`} target="_blank" rel="noreferrer">
                main{shortSha ? ` @ ${shortSha}` : ''}
              </a>
            </>
          ) : (
            'GitHub unreachable · showing bundled source'
          )}
        </span>
      </header>

      {!info ? (
        <div className="ix__empty">
          <div className="ix__empty-icon" aria-hidden>
            ⌖
          </div>
          <p>Tap anything on the phone.</p>
          <p className="ix__muted">See the component it comes from and every colour, size and spacing value traced to its design token, read live from the repo.</p>
        </div>
      ) : (
        <div className="ix__body">
          {snaps && snaps.list.length > 1 && (
            <nav className="ix__crumbs" aria-label="Parent elements">
              {snaps.list.map((snap, i) => (
                <button
                  key={i}
                  type="button"
                  className={i === snaps.at ? 'is-on' : ''}
                  onClick={() => {
                    setSnaps({ ...snaps, at: i });
                    setPicked(snap.el);
                  }}
                  onPointerEnter={() => setHover(snap.el)}
                  onPointerLeave={() => setHover(null)}
                >
                  {snap.crumb}
                </button>
              ))}
            </nav>
          )}
          <div className="ix__el">
            <code>
              <span className="ix-tag">{info.tag}</span>
              {info.classes.slice(0, 3).map((c) => (
                <span key={c} className="ix-cls">
                  .{c}
                </span>
              ))}
            </code>
            <span className="ix__muted">{info.size}</span>
          </div>

          {info.component && (
            <div className="ix__comp">
              <span className="ix__label">{info.component.local ? 'Layout' : 'Component'}</span>
              <strong>{info.component.name}</strong>
              <span className="ix__files">
                {info.component.files.map((f) => (
                  <a key={f} href={`${REPO_URL}/blob/${liveSha ?? 'main'}/${f}`} target="_blank" rel="noreferrer">
                    {f.split('/').pop()}
                  </a>
                ))}
              </span>
            </div>
          )}
          {info.textStyle && (
            <div className="ix__comp">
              <span className="ix__label">Text style</span>
              <code className="ix-cls">.{info.textStyle}</code>
            </div>
          )}

          <div className="ix__rows">
            {info.rows.length === 0 && <p className="ix__muted">No token-driven styles on this element. Try its parent.</p>}
            {info.rows.map((row) => {
              const own = resolve(row.decl.selector, row.decl.prop, row.decl.value);
              const isColor = /color|background|border/.test(row.label) && /rgb|#/.test(row.computed);
              return (
                <div key={row.label} className="ix-row">
                  <div className="ix-row__top">
                    <span className="ix-prop">{row.label}</span>
                    <span className="ix-val">
                      {isColor && <span className="ix-swatch" style={{ background: row.computed }} />}
                      {isColor ? hex(row.computed) : row.computed.length > 28 ? row.computed.slice(0, 28) + '…' : row.computed}
                    </span>
                  </div>
                  <div className="ix-step">
                    <code className="ix-decl">
                      <span className="ix-sel">{row.decl.inherited ? 'inherited · ' : ''}{row.decl.selector}</span> {row.decl.value}
                    </code>
                    <SourceLink {...own} />
                  </div>
                  {row.chain.map((c) => {
                    const s = resolve(c.selector, c.name, c.value);
                    return (
                      <div key={c.name} className="ix-step" style={{ paddingLeft: 12 + c.depth * 10 }}>
                        <code className="ix-decl">
                          <span className="ix-arrow">↳</span>
                          <span className="ix-var">{c.name}</span>: {c.value}
                        </code>
                        <SourceLink {...s} />
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <footer className="ix__foot">
        <span>
          <span className="ix-ok">✓</span> line fetched from GitHub matches what’s rendered
        </span>
      </footer>
      <Box el={hover} kind="hover" />
      <Box el={picked} kind="pick" />
    </section>
  );
}
