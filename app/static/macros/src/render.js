// Renders one macro into a container: loads the source, calls the right
// renderer, adds the caption, and shows a readable error instead of a blank box.
import { withDefaults } from './macros.js';
import { loadSource } from './source.js';

const renderers = {
  plantuml: () => import('./renderers/plantuml.js'),
  mermaid: () => import('./renderers/mermaid.js'),
  markdown: () => import('./renderers/markdown.js'),
  latex: () => import('./renderers/latex.js'),
  html: () => import('./renderers/html.js'),
  csv: () => import('./renderers/csv.js'),
};

export function isDark() {
  return document.documentElement.dataset.colorMode === 'dark';
}

/**
 * @param {HTMLElement} container
 * @param {string} macroKey   one of the keys in MACROS
 * @param {object} config     the macro's saved configuration
 * @param {object} context    Forge context (for attachments)
 * @param {string} [text]     source text, if already loaded (editor preview)
 */
export async function renderMacro(container, macroKey, config = {}, context = {}, text) {
  const body = document.createElement('div');
  body.className = `macro macro-${macroKey}`;
  const content = document.createElement('div');
  content.className = 'macro-content';
  body.append(content);
  if (config.caption) {
    body.append(Object.assign(document.createElement('div'), { className: 'macro-caption', textContent: config.caption }));
  }
  container.replaceChildren(body);

  try {
    const code = text ?? (await loadSource(config, context));
    if (!code.trim()) {
      content.innerHTML = '<div class="macro-empty">Empty. Edit the macro to add content.</div>';
      return;
    }
    const { render } = await renderers[macroKey]();
    await render(content, code, withDefaults(macroKey, config.options), { dark: isDark() });
  } catch (e) {
    showError(content, e);
  }
}

function showError(target, e) {
  const box = document.createElement('div');
  box.className = 'macro-error';
  box.append(
    Object.assign(document.createElement('strong'), { textContent: 'Could not render this macro' }),
    Object.assign(document.createElement('pre'), { textContent: String(e?.message ?? e) }),
  );
  target.replaceChildren(box);
}
