// Migrates Warsaw Dynamics "Macro Pack" and "PlantUML Diagram" macros to
// "SG Diagram and Markup Macros". Dry run unless --apply is given.
//
// Usage:
//   node --env-file=tools/.env tools/migrate.mjs [options]
//
// Options:
//   --env <development|staging|production>   which installation of our app the new macros
//                                            point to (default: production). Use development
//                                            on the sandbox while testing.
//   --pages <id,id,...>                      only these pages/blog posts (default: scan everything;
//                                            CQL is not used because it misses Forge macros)
//   --space <KEY>                            only pages in this space
//   --apply                                  write the changes (otherwise nothing is written)
//   --include-live                           also update live docs (collaborative pages without
//                                            versions); skipped by default until tested
//
// Output (in ./migration-output/<timestamp>/):
//   report.csv            one row per macro found: page, from, to, status, note
//   backup/<id>-v<n>.json original ADF of every page that was changed (with --apply),
//                         or would be changed (dry run). Confluence page history also keeps it.
//   preview/<id>.json     the converted ADF (dry run only), for review

import { mkdir, writeFile } from 'node:fs/promises';
import { convertDocument, classify, APP_ID, ENVIRONMENTS } from './convert.mjs';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const APPLY = args.includes('--apply');
const INCLUDE_LIVE = args.includes('--include-live');
const envName = opt('env') ?? 'production';
const env = ENVIRONMENTS[envName];
if (!env) throw new Error(`Unknown --env ${envName}`);
const target = { appId: APP_ID, ...env };
const onlyPages = opt('pages')?.split(',').map((s) => s.trim()).filter(Boolean);
const onlySpace = opt('space');

const { CONFLUENCE_DOMAIN: domain, CONFLUENCE_EMAIL: email, CONFLUENCE_API_TOKEN: token } = process.env;
if (!domain || !email || !token) {
  console.error('Missing CONFLUENCE_DOMAIN, CONFLUENCE_EMAIL or CONFLUENCE_API_TOKEN (see tools/.env.example).');
  process.exit(1);
}
const base = `https://${domain}`;
const auth = `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`;

async function api(method, path, body) {
  for (let attempt = 0; ; attempt++) {
    let resp;
    try {
      resp = await fetch(base + path, {
        method,
        headers: { Authorization: auth, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(60_000),
      });
    } catch (e) {
      if (attempt < 5) continue;
      throw e;
    }
    if ((resp.status === 429 || resp.status >= 500) && attempt < 5) {
      await new Promise((r) => setTimeout(r, Number(resp.headers.get('retry-after') ?? 2 ** attempt) * 1000));
      continue;
    }
    const text = await resp.text();
    if (!resp.ok) {
      const err = new Error(`${method} ${path} -> ${resp.status} ${text.slice(0, 300)}`);
      err.status = resp.status;
      throw err;
    }
    return text ? JSON.parse(text) : null;
  }
}

const hasCandidates = (adf) => {
  let found = false;
  (function walk(n) {
    if (found || !n || typeof n !== 'object') return;
    if (classify(n)) found = true;
    else for (const c of n.content ?? []) walk(c);
  })(adf);
  return found;
};

const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const OUT = `migration-output/${stamp}${APPLY ? '' : '-dry-run'}`;
await mkdir(`${OUT}/backup`, { recursive: true });
if (!APPLY) await mkdir(`${OUT}/preview`, { recursive: true });

const report = [['kind', 'pageId', 'title', 'url', 'from', 'to', 'status', 'note']];
const totals = { scanned: 0, pagesChanged: 0, converted: 0, manual: 0, failed: 0, skippedLive: 0, skippedArchived: 0, draftsUpdated: 0 };
const spaceIds = new Map();

async function spaceIdFor(key) {
  if (!spaceIds.has(key)) {
    const r = await api('GET', `/wiki/api/v2/spaces?keys=${encodeURIComponent(key)}`);
    if (!r.results?.length) throw new Error(`Space ${key} not found`);
    spaceIds.set(key, r.results[0].id);
  }
  return spaceIds.get(key);
}

// Yields { kind: 'pages' | 'blogposts', id } for every candidate page.
async function* candidates() {
  if (onlyPages) {
    for (const id of onlyPages) yield { kind: 'pages', id };
    return;
  }
  const scope = onlySpace ? `/wiki/api/v2/spaces/${await spaceIdFor(onlySpace)}` : '/wiki/api/v2';
  for (const kind of ['pages', 'blogposts']) {
    let next = `${scope}/${kind}?body-format=atlas_doc_format&limit=100`;
    while (next) {
      const data = await api('GET', next);
      for (const p of data.results ?? []) {
        totals.scanned++;
        let adf;
        try {
          adf = JSON.parse(p.body?.atlas_doc_format?.value || '{}');
        } catch {
          continue;
        }
        if (hasCandidates(adf)) yield { kind, id: p.id };
      }
      next = data._links?.next ?? null;
      if (totals.scanned % 1000 < 100) process.stdout.write(`\r  scanned ${totals.scanned}…`);
    }
  }
  process.stdout.write('\n');
}

async function fetchPage(kind, id) {
  try {
    return { kind, page: await api('GET', `/wiki/api/v2/${kind}/${id}?body-format=atlas_doc_format`) };
  } catch (e) {
    // --pages ids may be blog posts
    if (e.status === 404 && kind === 'pages') return fetchPage('blogposts', id);
    throw e;
  }
}

// Confluence keeps a separate editing copy (the collaborative draft) for most pages, and
// for every live doc. Updating the published version does not touch it, so the editor
// would still load the old macros and the next save would bring them back (seen on the
// sandbox: 79 of 81 pages). Convert the draft's own content too, keeping any unpublished
// text in it.
async function migrateDraft(kind, id) {
  let draft;
  try {
    draft = await api('GET', `/wiki/api/v2/${kind}/${id}?body-format=atlas_doc_format&get-draft=true`);
  } catch (e) {
    if (e.status === 404) return;
    throw e;
  }
  if (draft.status !== 'draft') return;
  const { adf, changes } = convertDocument(JSON.parse(draft.body.atlas_doc_format.value), target);
  if (!changes.some((c) => c.status === 'converted')) return;
  await api('PUT', `/wiki/api/v2/${kind}/${id}`, {
    id,
    status: 'draft',
    title: draft.title,
    body: { representation: 'atlas_doc_format', value: JSON.stringify(adf) },
    version: { number: draft.version.number },
  });
  totals.draftsUpdated++;
}

async function migrate(kind0, id) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { kind, page } = await fetchPage(kind0, id);
    const url = `${base}/wiki${page._links?.webui ?? ''}`;
    const original = JSON.parse(page.body.atlas_doc_format.value);
    const { adf, changes } = convertDocument(original, target);
    const rowsFor = (statusOverride) =>
      changes.map((c) => [kind.slice(0, -1), id, page.title, url, c.from, c.to ?? '', statusOverride ?? c.status, c.note ?? '']);

    const converted = changes.filter((c) => c.status === 'converted').length;
    if (converted && page.status === 'archived') {
      // Archived pages are read-only, also through the API (v2 rejects status 'archived',
      // v1 answers 403). Restore the page in Confluence, run with --pages <id>, archive again.
      report.push(...rowsFor('skipped-archived'));
      totals.skippedArchived++;
      console.log(`  skipped archived ${id} "${page.title}" (restore it, migrate with --pages ${id}, archive it again)`);
      return;
    }
    if (converted && page.subtype === 'live' && !INCLUDE_LIVE) {
      report.push(...rowsFor('skipped-live'));
      totals.skippedLive++;
      console.log(`  skipped live doc ${id} "${page.title}" (use --include-live)`);
      return;
    }
    if (!converted) {
      report.push(...rowsFor());
      totals.manual += changes.length;
      return;
    }
    await writeFile(`${OUT}/backup/${id}-v${page.version.number}.json`, JSON.stringify(original, null, 2));

    if (!APPLY) {
      await writeFile(`${OUT}/preview/${id}.json`, JSON.stringify(adf, null, 2));
    } else {
      try {
        await api('PUT', `/wiki/api/v2/${kind}/${id}`, {
          id,
          status: 'current',
          title: page.title,
          body: { representation: 'atlas_doc_format', value: JSON.stringify(adf) },
          version: { number: page.version.number + 1, message: 'Macros migrated to SG Diagram and Markup Macros' },
        });
      } catch (e) {
        if (e.status === 409 && attempt < 2) continue; // edited meanwhile: re-read and convert again
        throw e;
      }
      await migrateDraft(kind, id);
    }
    report.push(...rowsFor());
    totals.pagesChanged++;
    totals.converted += converted;
    totals.manual += changes.length - converted;
    console.log(`  ${APPLY ? 'updated' : 'would update'} ${kind.slice(0, -1)} ${id} "${page.title}" (${converted} macro(s))`);
    return;
  }
}

console.log(`${APPLY ? 'APPLY' : 'DRY RUN'} on ${domain}, target environment: ${envName}`);
for await (const { kind, id } of candidates()) {
  try {
    await migrate(kind, id);
  } catch (e) {
    totals.failed++;
    report.push([kind.slice(0, -1), id, '', '', '', '', 'failed', e.message]);
    console.error(`  FAILED ${id}: ${e.message}`);
  }
}

const csv = report.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
await writeFile(`${OUT}/report.csv`, csv + '\n');
console.log(
  `\n${APPLY ? 'Updated' : 'Would update'} ${totals.pagesChanged} page(s) (${totals.draftsUpdated} editing drafts too): ${totals.converted} macro(s) converted, ` +
    `${totals.manual} need manual work, ${totals.skippedLive} live doc(s) and ${totals.skippedArchived} archived page(s) skipped, ${totals.failed} page(s) failed.` +
    (onlyPages ? '' : ` Scanned ${totals.scanned}.`) +
    `\nReport: ${OUT}/report.csv`,
);
