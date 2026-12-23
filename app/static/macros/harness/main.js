// Local harness: renders the fixtures copied from the sandbox (test/fixtures/*.json,
// served by tools/devserver.mjs at /test/fixtures/) plus hand-written samples.
// Open with ?dark for dark mode, ?only=<macroKey> to filter.
import { renderMacro } from '../src/render.js';
import '../src/styles.css';

const params = new URLSearchParams(location.search);
if (params.has('dark')) document.documentElement.dataset.colorMode = 'dark';

const textOf = (node) => {
  const out = [];
  (function walk(n) {
    if (!n) return;
    if (n.text) out.push(n.text);
    (n.content ?? []).forEach(walk);
  })(node);
  return out.join('\n');
};

async function fixtures() {
  const cases = [];
  const get = (f) => fetch(`/test/fixtures/${f}`).then((r) => (r.ok ? r.json() : []), () => []);
  for (const p of await get('plantuml.json')) cases.push({ key: 'plantuml', title: p.title, config: { code: p.code, caption: p.caption } });
  for (const m of await get('macropack.json')) {
    const k = m.node.attrs.extensionKey;
    const key = { 'swc-macro-mermaid-input': 'mermaid', 'swc-macro-html-input': 'html', 'swc-macro-latex-input': 'latex' }[k];
    if (key) cases.push({ key, title: `${m.title} (${k})`, config: { code: textOf(m.node) } });
  }
  cases.push(
    { key: 'markdown', title: 'sample markdown', config: { code: '# Title\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n- [ ] todo\n\n> [!WARNING]\n> Careful\n\nText[^1]\n\n[^1]: A footnote.\n\n<script>alert(1)</script><a href="https://example.com" onclick="alert(2)">link</a>' } },
    { key: 'csv', title: 'sample csv', config: { code: 'Env;Host\nDEV;a\nTEST;b\nPROD;c', options: { firstRowHeader: true, rowLimit: 2 } } },
    { key: 'latex', title: 'sample latex', config: { code: '\\int_0^1 x^2\\,dx = \\tfrac13' } },
    { key: 'latex', title: 'sample latex text mode', config: { code: 'Energy $E=mc^2$ and $$a^2+b^2=c^2$$', options: { mode: 'text' } } },
  );
  const only = params.get('only');
  return only ? cases.filter((c) => c.key === only) : cases;
}

const results = [];
for (const c of await fixtures()) {
  const div = document.createElement('div');
  div.className = 'case';
  const h = Object.assign(document.createElement('h3'), { textContent: `[${c.key}] ${c.title}` });
  const box = document.createElement('div');
  div.append(h, box);
  document.getElementById('cases').append(div);
  const t = performance.now();
  await renderMacro(box, c.key, c.config, {});
  const err = box.querySelector('.macro-error');
  const svgText = box.querySelector('svg')?.textContent ?? '';
  results.push({
    key: c.key,
    title: c.title,
    ok: !err && !/Syntax Error\?/.test(svgText),
    ms: Math.round(performance.now() - t),
    error: err?.textContent?.slice(0, 200),
  });
}
window.__results = results;
const bad = results.filter((r) => !r.ok);
document.getElementById('summary').textContent = `${results.length - bad.length}/${results.length} OK` + (bad.length ? ` — failing: ${bad.map((b) => b.title).join(', ')}` : '');
