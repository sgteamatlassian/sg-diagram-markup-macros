// Static HTML: scripts and event handlers are removed (see sanitize.js), CSS is kept.
// Styles are scoped by rendering into a Shadow DOM, so the HTML's own CSS (for
// example "body { ... }" in exported reports) cannot break the macro's frame.
import { sanitize } from './sanitize.js';

export async function render(target, code, options) {
  // Keep <style> blocks from <head> as well as the body.
  const doc = new DOMParser().parseFromString(code, 'text/html');
  const styles = [...doc.querySelectorAll('style')].map((s) => s.outerHTML).join('\n');
  const body = sanitize(`${styles}\n${doc.body ? doc.body.innerHTML : code}`, options);

  const host = document.createElement('div');
  host.className = 'html-host';
  const shadow = host.attachShadow({ mode: 'open' });
  // ":host" plays the role of <body> for the embedded CSS.
  shadow.innerHTML = body.replace(/(^|[\s,}])(html|body)(?=[\s,{.#:[])/g, '$1:host');
  target.replaceChildren(host);
}
