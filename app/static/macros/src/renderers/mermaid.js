// Mermaid diagrams. "strict" security level: no click handlers or HTML labels
// that could run script.
let counter = 0;

export async function render(target, code, _options, env) {
  const { default: mermaid } = await import('mermaid');
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    theme: env.dark ? 'dark' : 'default',
  });
  const { svg } = await mermaid.render(`mermaid-${Date.now()}-${counter++}`, code);
  target.innerHTML = svg;
  target.querySelector('svg')?.classList.add('diagram-svg');
}
