// Pure ADF conversion: turns Warsaw Dynamics "Macro Pack" macros and "PlantUML Diagram"
// macros into "SG Diagram and Markup Macros" macros. No I/O, no Node-only APIs, so the
// same code runs in the migration CLI (tools/migrate.mjs) and in a browser tab.
//
//   convertDocument(adf, { appId, envId, forgeEnvironment })
//     -> { adf, changes: [{ from, to, status, note }] }
//
// status is one of
//   'converted'  node was replaced
//   'manual'     recognised, but cannot be converted safely (left untouched; see note)
//
// Only nodes we recognise are touched; everything else in the document is returned as is.

export const APP_ID = '5067dfbb-c6e1-4a78-8ec9-83f5a761e3a4';
export const ENVIRONMENTS = {
  development: { envId: '64ebf365-9870-43db-b2e6-c16fe08cc616', forgeEnvironment: 'DEVELOPMENT' },
  staging: { envId: 'c7be7474-849c-4fc1-bdec-f0b4aa49a834', forgeEnvironment: 'STAGING' },
  production: { envId: 'c665586b-983a-4da2-8448-1d628b0c5dd7', forgeEnvironment: 'PRODUCTION' },
};

const TITLES = { plantuml: 'PlantUML', mermaid: 'Mermaid', markdown: 'Markdown', latex: 'LaTeX math', html: 'HTML', csv: 'CSV table' };

const MACRO_PACK_FORGE_APP = '1ef074bf-c90d-4af8-9ea9-32d2e6ae9a90';
const PLANTUML_DIAGRAM_APP = 'ef9c2b02-5cf5-49e3-8daa-1f9030cd772d';

// Connect-era Macro Pack keys -> our module key. "-input" variants keep the source in
// the macro body; the others read an attachment or a URL given in macroParams.
const CONNECT_KEYS = {
  'swc-macro-mermaid-input': 'mermaid',
  'swc-macro-mermaid': 'mermaid',
  'swc-macro-plantuml-input': 'plantuml',
  'swc-macro-plantuml': 'plantuml',
  'swc-macro-markdown-input': 'markdown',
  'swc-macro-markdown': 'markdown',
  'swc-macro-latex-input': 'latex',
  'swc-macro-latex': 'latex',
  'swc-macro-html-input': 'html',
  'swc-macro-html': 'html',
  'swc-macro-csv-input': 'csv',
  'swc-macro-csv': 'csv',
};

/** Which converter (if any) handles this node. */
export function classify(node) {
  const key = node?.attrs?.extensionKey;
  if (!key || !/[eE]xtension$/.test(node.type ?? '')) return null;
  if (key.startsWith(`${PLANTUML_DIAGRAM_APP}/`) && key.endsWith('/plantuml-diagram')) return 'plantuml-diagram';
  if (key.startsWith(`${MACRO_PACK_FORGE_APP}/`)) return 'macro-pack-forge';
  if (key.startsWith('swc-')) return 'macro-pack-connect';
  return null;
}

/** Plain text of a macro body: code blocks verbatim, paragraphs joined by newlines. */
export function bodyText(node) {
  const blocks = [];
  for (const block of node.content ?? []) {
    const parts = [];
    (function walk(n) {
      if (n.type === 'text') parts.push(n.text ?? '');
      else if (n.type === 'hardBreak') parts.push('\n');
      for (const c of n.content ?? []) walk(c);
    })(block);
    blocks.push(parts.join(''));
  }
  return blocks.join('\n').replace(/\s+$/, '');
}

const connectParams = (node) =>
  Object.fromEntries(Object.entries(node.attrs.parameters?.macroParams ?? {}).map(([k, v]) => [k, v?.value]));

const bool = (v) => v === true || v === 'true';

function makeNode(original, macro, guestParams, target) {
  const key = `${target.appId}/${target.envId}/static/${macro}`;
  const localId = original.attrs.localId ?? crypto.randomUUID();
  return {
    type: 'extension',
    attrs: {
      layout: original.attrs.layout ?? 'default',
      extensionType: 'com.atlassian.ecosystem',
      extensionKey: key,
      parameters: {
        guestParams,
        forgeEnvironment: target.forgeEnvironment,
        localId,
        extensionId: `ari:cloud:ecosystem::extension/${key}`,
        extensionTitle: TITLES[macro],
      },
      localId,
    },
  };
}

function convertPlantumlDiagram(node) {
  const gp = node.attrs.parameters?.guestParams ?? {};
  const code = gp.plantumlCode ?? '';
  const guest = { code, source: 'text' };
  if (gp.diagramCaption) guest.caption = gp.diagramCaption;
  return { macro: 'plantuml', guest, note: code.trim() ? '' : 'empty diagram' };
}

function convertConnect(node) {
  const key = node.attrs.extensionKey;
  const macro = CONNECT_KEYS[key];
  if (!macro) return { manual: `no equivalent for ${key}` };
  const p = connectParams(node);

  let guest;
  let note = '';
  if (p.url) {
    return { manual: `content is loaded from a URL (${p.url}); attach the file to the page or paste its content, then convert by hand` };
  } else if (p.attachment) {
    guest = { source: 'attachment', attachment: p.attachment, code: '' };
  } else {
    const code = bodyText(node);
    guest = { source: 'text', code };
    if (!code.trim()) note = 'empty body (renders nothing, as before)';
  }

  const options = {};
  if (macro === 'markdown') {
    options.gfm = bool(p.githubMd);
    options.footnotes = bool(p.footnoteMd);
    options.alerts = bool(p.alertMd);
  } else if (macro === 'csv') {
    if (p.firstRowAsHeader !== undefined) options.firstRowHeader = bool(p.firstRowAsHeader);
    if (Number(p.rowLimit) > 0) options.rowLimit = Number(p.rowLimit);
    if (Number(p.rowStart) > 0) options.rowStart = Number(p.rowStart);
  }
  if (Object.keys(options).length) guest.options = options;

  const known = new Set(['_parentId', 'url', 'attachment', 'githubMd', 'footnoteMd', 'alertMd', 'firstRowAsHeader', 'rowLimit', 'rowStart']);
  const ignored = Object.keys(p).filter((k) => !known.has(k));
  if (ignored.length) note = [note, `options not carried over: ${ignored.join(', ')}`].filter(Boolean).join('; ');
  return { macro, guest, note };
}

/** Returns a converted copy of the document plus a list of what was (or was not) changed. */
export function convertDocument(adf, target) {
  const changes = [];
  const visit = (n) => {
    if (!n || typeof n !== 'object') return n;
    const kind = classify(n);
    if (kind) {
      const from = n.attrs.extensionKey;
      let r;
      if (kind === 'plantuml-diagram') r = convertPlantumlDiagram(n);
      else if (kind === 'macro-pack-connect') r = convertConnect(n);
      else r = { manual: 'new-style (Forge) Macro Pack macro; none were found in the sandbox, so its format is not handled yet' };

      if (r.manual) {
        changes.push({ from, to: null, status: 'manual', note: r.manual });
        return n;
      }
      changes.push({ from, to: r.macro, status: 'converted', note: r.note, chars: (r.guest.code ?? '').length });
      return makeNode(n, r.macro, r.guest, target);
    }
    if (Array.isArray(n.content)) return { ...n, content: n.content.map(visit) };
    return n;
  };
  return { adf: visit(adf), changes };
}
