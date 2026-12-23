// Read-only inventory of macro usage in a Confluence Cloud site, focused on
// Warsaw Dynamics "Macro Pack" (Forge app 1ef074bf-..., older Connect keys swc-macro-*).
// Only GET requests: it never changes Confluence.
//
// Why a full scan: CQL `macro = "..."` does NOT find Forge macros (verified on the
// sandbox with plantuml-diagram), so every page's ADF is read and every macro counted.
//
// Usage:
//   cp tools/.env.example tools/.env   # then fill in the values
//   node --env-file=tools/.env tools/inventory.mjs
//
// Output (in ./inventory-output/):
//   summary.txt     totals for Macro Pack keys + every macro key on the site
//   macro-pack.csv  one row per Macro Pack macro instance
//   samples.json    a few raw ADF nodes per Macro Pack key

import { mkdir, writeFile } from 'node:fs/promises';

const domain = process.env.CONFLUENCE_DOMAIN;
const email = process.env.CONFLUENCE_EMAIL;
const token = process.env.CONFLUENCE_API_TOKEN;
if (!domain || !email || !token) {
  console.error('Missing CONFLUENCE_DOMAIN, CONFLUENCE_EMAIL or CONFLUENCE_API_TOKEN (see tools/.env.example).');
  process.exit(1);
}

const isMacroPack = (key) => key.includes('1ef074bf-c90d-4af8-9ea9-32d2e6ae9a90') || key.startsWith('swc-');
const SAMPLES_PER_KEY = 3;
const OUT_DIR = 'inventory-output';
const base = `https://${domain}`;
const headers = {
  Authorization: `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`,
  Accept: 'application/json',
};

async function get(path) {
  for (let attempt = 0; ; attempt++) {
    let resp;
    try {
      resp = await fetch(base + path, { headers, signal: AbortSignal.timeout(60_000) });
    } catch (e) {
      if (attempt < 5) continue;
      throw e;
    }
    if ((resp.status === 429 || resp.status >= 500) && attempt < 5) {
      await new Promise((r) => setTimeout(r, Number(resp.headers.get('retry-after') ?? 2 ** attempt) * 1000));
      continue;
    }
    if (!resp.ok) throw new Error(`GET ${path} -> ${resp.status} ${(await resp.text()).slice(0, 300)}`);
    return resp.json();
  }
}

const spaceKeys = new Map();
async function spaceKey(spaceId) {
  if (!spaceKeys.has(spaceId)) {
    spaceKeys.set(spaceId, get(`/wiki/api/v2/spaces/${spaceId}`).then((s) => s.key, () => String(spaceId)));
  }
  return spaceKeys.get(spaceId);
}

function macroNodes(adf) {
  const out = [];
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if (/[eE]xtension$/.test(n.type ?? '') && n.attrs?.extensionKey) out.push(n);
    for (const c of n.content ?? []) walk(c);
  })(adf);
  return out;
}

// Short label for a macro key: Forge keys keep app id prefix + module.
const label = (n) => {
  const k = n.attrs.extensionKey;
  if (!k.includes('/')) return k;
  const parts = k.split('/');
  return `forge:${parts[0].slice(0, 8)}…/${parts.at(-1)}`;
};

const allKeys = {}; // label -> { instances, pages:Set }
const rows = [];
const samples = {};
let scanned = 0;
const t0 = Date.now();

for (const kind of ['pages', 'blogposts']) {
  let next = `/wiki/api/v2/${kind}?body-format=atlas_doc_format&limit=100`;
  while (next) {
    const data = await get(next);
    for (const p of data.results ?? []) {
      scanned++;
      let adf;
      try {
        adf = JSON.parse(p.body?.atlas_doc_format?.value || '{}');
      } catch {
        continue;
      }
      for (const n of macroNodes(adf)) {
        const lab = label(n);
        const e = (allKeys[lab] ??= { instances: 0, pages: new Set() });
        e.instances++;
        e.pages.add(p.id);
        if (!isMacroPack(n.attrs.extensionKey)) continue;
        const gp = n.attrs.parameters?.guestParams; // Forge
        const mp = n.attrs.parameters?.macroParams; // Connect
        const params = gp ?? Object.fromEntries(Object.entries(mp ?? {}).map(([k, v]) => [k, v?.value]));
        rows.push({
          space: await spaceKey(p.spaceId),
          pageId: p.id,
          kind: kind.slice(0, -1),
          title: p.title,
          url: `${base}/wiki${p._links?.webui ?? ''}`,
          macro: lab,
          nodeType: n.type,
          source: gp?.source?.type ?? (params.url ? 'url' : params.attachment ? 'attachment' : n.content ? 'body' : 'text'),
          params: JSON.stringify(params),
          bodyChars: n.content ? JSON.stringify(n.content).length : '',
        });
        samples[lab] ??= [];
        if (samples[lab].length < SAMPLES_PER_KEY) samples[lab].push({ pageId: p.id, title: p.title, node: n });
      }
    }
    next = data._links?.next ?? null;
    if (scanned % 1000 < 100) {
      console.log(`  ${kind}: ${scanned} scanned, ${rows.length} Macro Pack macros so far (${Math.round((Date.now() - t0) / 1000)} s)`);
    }
  }
}

const fmtKeys = (filter) =>
  Object.entries(allKeys)
    .filter(([k]) => filter(k))
    .sort((a, b) => b[1].instances - a[1].instances)
    .map(([k, v]) => `  ${String(v.instances).padStart(6)} instances  ${String(v.pages.size).padStart(5)} pages  ${k}`)
    .join('\n') || '  (none)';

const summary = [
  `Macro inventory for ${domain} — ${new Date().toISOString()}`,
  `Pages + blog posts scanned: ${scanned} (current versions only, no drafts/archived)`,
  `Macro Pack instances: ${rows.length} on ${new Set(rows.map((r) => r.pageId)).size} pages in ${new Set(rows.map((r) => r.space)).size} spaces`,
  '',
  'Macro Pack keys:',
  fmtKeys((k) => k.startsWith('swc-') || k.startsWith('forge:1ef074bf')),
  '',
  'All other macro keys (for context, e.g. other diagram apps):',
  fmtKeys((k) => !(k.startsWith('swc-') || k.startsWith('forge:1ef074bf'))),
].join('\n');

await mkdir(OUT_DIR, { recursive: true });
const cols = ['space', 'pageId', 'kind', 'title', 'url', 'macro', 'nodeType', 'source', 'params', 'bodyChars'];
const cell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
await writeFile(`${OUT_DIR}/macro-pack.csv`, [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n'));
await writeFile(`${OUT_DIR}/samples.json`, JSON.stringify(samples, null, 2));
await writeFile(`${OUT_DIR}/summary.txt`, summary);
console.log('\n' + summary + `\n\nWritten to ${OUT_DIR}/`);
