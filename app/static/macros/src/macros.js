// Registry of the six macros. The key of each entry is the macro's module key in
// manifest.yml; the Custom UI bundle reads it from the Forge context to decide
// which renderer and which editor options to use.
//
// Macro configuration ("guestParams" in the page's ADF) has the same shape for
// every macro, so the migration script can fill it the same way:
//   {
//     code:       string   // the source text (diagram, markdown, csv, ...)
//     source:     'text' | 'attachment'   // where the content comes from (default 'text')
//     attachment: string   // file name of an attachment on the same page (source = 'attachment')
//     caption:    string   // optional caption shown under the content
//     options:    object   // macro-specific options, see `options` below
//   }

export const MACROS = {
  plantuml: {
    label: 'PlantUML',
    language: 'plantuml',
    sources: ['text', 'attachment'],
    placeholder: '@startuml\nAlice -> Bob: Hello\n@enduml',
    options: [],
  },
  mermaid: {
    label: 'Mermaid',
    language: 'mermaid',
    sources: ['text', 'attachment'],
    placeholder: 'flowchart LR\n  A[Start] --> B{Decision}\n  B -->|yes| C[Done]',
    options: [],
  },
  markdown: {
    label: 'Markdown',
    language: 'markdown',
    sources: ['text', 'attachment'],
    placeholder: '# Title\n\nSome **markdown** text.',
    options: [
      { key: 'gfm', label: 'GitHub flavoured Markdown (tables, task lists, autolinks)', type: 'boolean', default: true },
      { key: 'footnotes', label: 'Footnotes', type: 'boolean', default: true },
      { key: 'alerts', label: 'GitHub alerts (> [!NOTE], > [!WARNING], ...)', type: 'boolean', default: true },
      { key: 'linksNewTab', label: 'Open links in a new tab', type: 'boolean', default: true },
    ],
  },
  latex: {
    label: 'LaTeX math',
    language: 'latex',
    sources: ['text'],
    placeholder: 'E = mc^2',
    options: [
      {
        key: 'mode',
        label: 'Input',
        type: 'select',
        default: 'display',
        choices: [
          { value: 'display', label: 'One formula (display style)' },
          { value: 'text', label: 'Text with $...$ and $$...$$ formulas' },
        ],
      },
    ],
  },
  html: {
    label: 'HTML (static)',
    language: 'html',
    sources: ['text', 'attachment'],
    placeholder: '<p>Hello <b>world</b></p>',
    options: [{ key: 'linksNewTab', label: 'Open links in a new tab', type: 'boolean', default: true }],
  },
  csv: {
    label: 'CSV table',
    language: 'csv',
    sources: ['text', 'attachment'],
    placeholder: 'Name,Value\nalpha,1\nbeta,2',
    options: [
      { key: 'firstRowHeader', label: 'First row is a header', type: 'boolean', default: true },
      { key: 'rowStart', label: 'Start at data row (1 = first)', type: 'number', default: 1 },
      { key: 'rowLimit', label: 'Maximum rows to show (0 = all)', type: 'number', default: 0 },
    ],
  },
};

/** Options for a macro with defaults filled in. */
export function withDefaults(macroKey, options = {}) {
  const out = {};
  for (const o of MACROS[macroKey]?.options ?? []) out[o.key] = options[o.key] ?? o.default;
  return out;
}

/** Forge module keys arrive as plain keys ("mermaid"); be tolerant of prefixed forms. */
export function macroKeyFromContext(context) {
  const raw = context?.moduleKey ?? context?.extension?.moduleKey ?? '';
  return Object.keys(MACROS).find((k) => raw === k || raw.endsWith(`-${k}`) || raw.endsWith(`/${k}`)) ?? null;
}
