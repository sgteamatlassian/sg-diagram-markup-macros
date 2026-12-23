// Markdown with markdown-it. Raw HTML inside Markdown is allowed but sanitised.
import { sanitize } from './sanitize.js';

export async function render(target, code, options) {
  const [{ default: MarkdownIt }, footnote, alerts, taskLists] = await Promise.all([
    import('markdown-it'),
    import('markdown-it-footnote'),
    import('markdown-it-github-alerts'),
    import('markdown-it-task-lists'),
  ]);
  const md = new MarkdownIt(options.gfm ? 'default' : 'commonmark', {
    html: true,
    linkify: !!options.gfm,
    typographer: false,
  });
  if (options.gfm) md.use(taskLists.default ?? taskLists, { enabled: false });
  if (options.footnotes) md.use(footnote.default ?? footnote);
  if (options.alerts) md.use(alerts.default ?? alerts);
  target.innerHTML = `<div class="markdown-body">${sanitize(md.render(code), options)}</div>`;
}
