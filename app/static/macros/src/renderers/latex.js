// LaTeX math with KaTeX (no \usepackage / full documents, math only).
//   mode "display": the whole text is one formula
//   mode "text":    prose with $...$, $$...$$, \(...\) and \[...\] formulas
import 'katex/dist/katex.min.css';

export async function render(target, code, options) {
  const { default: katex } = await import('katex');
  if (options.mode === 'text') {
    const { default: renderMathInElement } = await import('katex/contrib/auto-render');
    const div = document.createElement('div');
    div.className = 'latex-text';
    div.textContent = code;
    target.replaceChildren(div);
    renderMathInElement(div, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '\\[', right: '\\]', display: true },
        { left: '$', right: '$', display: false },
        { left: '\\(', right: '\\)', display: false },
      ],
      throwOnError: false,
    });
    return;
  }
  target.innerHTML = katex.renderToString(code, { displayMode: true, throwOnError: true, trust: false });
}
