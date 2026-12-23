// Entry point for the macro as readers see it on the page.
import { view } from '@forge/bridge';
import { macroKeyFromContext } from '../src/macros.js';
import { renderMacro } from '../src/render.js';
import '../src/styles.css';

const root = document.getElementById('root');

async function main() {
  // Use Confluence's light/dark theme tokens; re-render diagrams when it changes.
  await view.theme.enable().catch(() => {});
  const context = await view.getContext();
  const macroKey = macroKeyFromContext(context);
  const config = context.extension?.config ?? {};
  if (!macroKey) {
    root.textContent = `Unknown macro "${context.moduleKey}".`;
    return;
  }
  await renderMacro(root, macroKey, config, context);

  let lastMode = document.documentElement.dataset.colorMode;
  new MutationObserver(() => {
    const mode = document.documentElement.dataset.colorMode;
    if (mode !== lastMode && ['plantuml', 'mermaid'].includes(macroKey)) {
      lastMode = mode;
      renderMacro(root, macroKey, config, context);
    }
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-color-mode'] });
}

main().catch((e) => {
  root.textContent = `Error: ${e.message ?? e}`;
});
