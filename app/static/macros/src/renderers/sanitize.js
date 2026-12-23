// Shared HTML sanitising for Markdown and HTML macros.
// Removes scripts, event handlers (onclick=...), iframes, forms and javascript: URLs.
// This matters: the macro runs in an iframe that can call Confluence APIs as the
// viewing user, so untrusted script must never run here.
import DOMPurify from 'dompurify';

// <input> is only kept as a read-only checkbox (Markdown task lists "- [x] done").
DOMPurify.addHook('uponSanitizeElement', (node, data) => {
  if (data.tagName === 'input') {
    if (node.getAttribute('type') !== 'checkbox') node.remove();
    else node.setAttribute('disabled', '');
  }
});

export function sanitize(html, { linksNewTab = true } = {}) {
  const clean = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true, svg: true, mathMl: true },
    FORBID_TAGS: ['form', 'button', 'textarea', 'select', 'iframe', 'object', 'embed', 'base', 'meta', 'link'],
    WHOLE_DOCUMENT: false,
    // Keep leading <style> blocks (DOMPurify would otherwise move/drop them).
    FORCE_BODY: true,
  });
  if (!linksNewTab) return clean;
  const tpl = document.createElement('template');
  tpl.innerHTML = clean;
  for (const a of tpl.content.querySelectorAll('a[href]')) {
    // In-page anchors stay in the frame; everything else opens in a new tab, since
    // navigating the macro's own iframe would break the page.
    if (!a.getAttribute('href').startsWith('#')) {
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
    }
  }
  return tpl.innerHTML;
}
