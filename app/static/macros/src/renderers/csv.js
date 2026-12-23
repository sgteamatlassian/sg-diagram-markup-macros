// CSV as an HTML table. The delimiter (comma, semicolon, tab, ...) is detected automatically.

export async function render(target, code, options) {
  const { default: Papa } = await import('papaparse');
  const parsed = Papa.parse(code.trim(), { skipEmptyLines: 'greedy' });
  let rows = parsed.data;
  const header = options.firstRowHeader && rows.length ? rows[0] : null;
  if (header) rows = rows.slice(1);

  const start = Math.max(1, Number(options.rowStart) || 1) - 1;
  const limit = Math.max(0, Number(options.rowLimit) || 0);
  const shown = rows.slice(start, limit ? start + limit : undefined);

  const table = document.createElement('table');
  table.className = 'csv-table';
  if (header) {
    const tr = table.createTHead().insertRow();
    for (const h of header) tr.append(Object.assign(document.createElement('th'), { textContent: h }));
  }
  const tbody = table.createTBody();
  for (const r of shown) {
    const tr = tbody.insertRow();
    for (const c of r) tr.insertCell().textContent = c;
  }
  const note = document.createElement('div');
  note.className = 'csv-note';
  note.textContent = shown.length < rows.length ? `Showing ${shown.length} of ${rows.length} rows` : '';
  target.replaceChildren(table, note);
  if (parsed.errors.length) console.warn('CSV parse warnings', parsed.errors);
}
