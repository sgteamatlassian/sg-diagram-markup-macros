// Loads the text a macro should render: either typed into the macro ("text"),
// or read from an attachment on the same page ("attachment").
//
// Attachments are read with requestConfluence, which runs as the viewing user,
// so Confluence's own page permissions apply.
// @forge/bridge is imported lazily: it throws when loaded outside Confluence,
// which would break the local test harness for macros that never read attachments.
const requestConfluence = async (...args) => (await import('@forge/bridge')).requestConfluence(...args);

export async function loadSource(config, context) {
  const source = config?.source ?? 'text';
  if (source === 'text') return config?.code ?? '';
  if (source === 'attachment') return loadAttachment(config.attachment, context);
  throw new Error(`Unsupported source "${source}"`);
}

async function loadAttachment(fileName, context) {
  if (!fileName) throw new Error('No attachment selected.');
  const pageId = context?.extension?.content?.id;
  if (!pageId) throw new Error('Cannot tell which page this macro is on.');

  // Blog posts and pages have separate v2 endpoints.
  const kind = context?.extension?.content?.type === 'blogpost' ? 'blogposts' : 'pages';
  const list = await requestConfluence(
    `/wiki/api/v2/${kind}/${pageId}/attachments?filename=${encodeURIComponent(fileName)}&limit=1`,
    { headers: { Accept: 'application/json' } },
  );
  if (!list.ok) throw new Error(`Could not list attachments (HTTP ${list.status}).`);
  const att = (await list.json()).results?.[0];
  if (!att) throw new Error(`Attachment "${fileName}" not found on this page.`);

  // downloadLink is relative to /wiki, e.g. "/download/attachments/123/file.md?version=2&api=v2".
  const file = await requestConfluence(`/wiki${att.downloadLink}`);
  if (!file.ok) throw new Error(`Could not download "${fileName}" (HTTP ${file.status}).`);
  return file.text();
}

/** List attachment file names on the current page (for the editor's picker). */
export async function listAttachments(context) {
  const pageId = context?.extension?.content?.id;
  if (!pageId) return [];
  const kind = context?.extension?.content?.type === 'blogpost' ? 'blogposts' : 'pages';
  const resp = await requestConfluence(`/wiki/api/v2/${kind}/${pageId}/attachments?limit=250`, {
    headers: { Accept: 'application/json' },
  });
  if (!resp.ok) return [];
  return ((await resp.json()).results ?? []).map((a) => a.title).sort();
}
