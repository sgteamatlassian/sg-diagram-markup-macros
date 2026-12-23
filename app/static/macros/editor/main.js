// Entry point for the macro configuration dialog ("Edit" on the macro).
// Left: source and options. Right: live preview using the same renderers as the page.
// "Save" stores the configuration with view.submit(); Confluence keeps it in the page.
import { view } from '@forge/bridge';
import { MACROS, macroKeyFromContext, withDefaults } from '../src/macros.js';
import { renderMacro } from '../src/render.js';
import { listAttachments, loadSource } from '../src/source.js';
import '../src/styles.css';

const $ = (id) => document.getElementById(id);

async function main() {
  await view.theme.enable().catch(() => {});
  const context = await view.getContext();
  const macroKey = macroKeyFromContext(context);
  const def = MACROS[macroKey];
  const saved = context.extension?.config ?? {};

  $('title').textContent = `Edit ${def.label}`;
  $('code').value = saved.code ?? '';
  $('code').placeholder = def.placeholder;
  $('caption').value = saved.caption ?? '';

  // Source: typed text or attachment (only for macros that support attachments).
  if (def.sources.length < 2) $('sourceRow').hidden = true;
  $('source').value = saved.source ?? 'text';
  const names = await listAttachments(context).catch(() => []);
  $('attachment').replaceChildren(
    new Option('— choose —', ''),
    ...names.map((n) => new Option(n, n)),
  );
  if (saved.attachment && !names.includes(saved.attachment)) {
    $('attachment').append(new Option(`${saved.attachment} (missing)`, saved.attachment));
  }
  $('attachment').value = saved.attachment ?? '';

  // Macro-specific options, generated from MACROS[macroKey].options.
  const opts = withDefaults(macroKey, saved.options);
  for (const o of def.options) {
    let input;
    if (o.type === 'boolean') {
      input = Object.assign(document.createElement('input'), { type: 'checkbox', checked: !!opts[o.key] });
      const label = Object.assign(document.createElement('label'), { className: 'check' });
      label.append(input, o.label);
      $('options').append(label);
    } else {
      input =
        o.type === 'select'
          ? Object.assign(document.createElement('select'), {})
          : Object.assign(document.createElement('input'), { type: 'number', min: 0 });
      if (o.type === 'select') input.append(...o.choices.map((c) => new Option(c.label, c.value)));
      input.value = opts[o.key];
      const label = document.createElement('label');
      label.append(o.label, input);
      $('options').append(label);
    }
    input.dataset.key = o.key;
    input.dataset.type = o.type;
  }

  const readConfig = () => {
    const options = {};
    for (const el of $('options').querySelectorAll('[data-key]')) {
      options[el.dataset.key] =
        el.dataset.type === 'boolean' ? el.checked : el.dataset.type === 'number' ? Number(el.value) : el.value;
    }
    const source = def.sources.length > 1 ? $('source').value : 'text';
    return {
      source,
      code: source === 'text' ? $('code').value : '',
      attachment: source === 'attachment' ? $('attachment').value : '',
      caption: $('caption').value.trim(),
      options,
    };
  };

  // Live preview, debounced so typing stays smooth.
  let timer;
  const refresh = async () => {
    const cfg = readConfig();
    $('attachmentLabel').hidden = cfg.source !== 'attachment';
    $('code').disabled = cfg.source === 'attachment';
    let text;
    if (cfg.source === 'attachment') {
      text = await loadSource(cfg, context).catch((e) => {
        $('preview').textContent = e.message;
        return null;
      });
      if (text === null) return;
      $('code').value = text; // read-only view of the attachment content
    }
    await renderMacro($('preview'), macroKey, cfg, context, text);
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(refresh, 400);
  };
  $('form').addEventListener('input', schedule);
  $('form').addEventListener('change', schedule);
  $('code').addEventListener('keydown', (e) => {
    // Tab inserts two spaces instead of leaving the field.
    if (e.key === 'Tab') {
      e.preventDefault();
      e.target.setRangeText('  ', e.target.selectionStart, e.target.selectionEnd, 'end');
      schedule();
    }
  });
  refresh();

  $('cancel').addEventListener('click', () => view.close());
  $('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    // Forge expects the macro configuration wrapped as { config: ... }.
    $('save').disabled = true;
    $('save').textContent = 'Saving…';
    try {
      await view.submit({ config: readConfig() });
    } catch (err) {
      // Show the reason in the dialog instead of failing silently.
      $('save').disabled = false;
      $('save').textContent = 'Save';
      $('preview').prepend(
        Object.assign(document.createElement('div'), {
          className: 'macro-error',
          textContent: `Could not save: ${err?.message ?? JSON.stringify(err)}`,
        }),
      );
    }
  });
}

main().catch((e) => {
  document.body.textContent = `Error: ${e.message ?? e}`;
});
