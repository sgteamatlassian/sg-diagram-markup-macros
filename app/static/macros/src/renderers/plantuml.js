// PlantUML rendered fully in the browser with the official TeaVM build of PlantUML
// (public/plantuml/plantuml.js, from https://plantuml.github.io/plantuml/js-plantuml/).
// viz-global.js provides Graphviz (WebAssembly) for class/component/... layouts.
// Inside Forge the Content Security Policy blocks WebAssembly, and a loaded but
// unusable Graphviz makes PlantUML fail instead of falling back. So Graphviz is only
// loaded when WebAssembly actually works; otherwise PlantUML uses its built-in
// "Smetana" layout engine (all 149 sandbox diagrams render fine with it).

let enginePromise = null;

/** True if this page may compile WebAssembly (false under Forge's CSP). */
async function webAssemblyAllowed() {
  try {
    // Smallest valid module: magic number + version.
    await WebAssembly.compile(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
    return true;
  } catch {
    return false;
  }
}

/** Load plantuml.js (ES module) once, plus viz-global.js when it can work. */
function loadEngine() {
  enginePromise ??= (async () => {
    const base = new URL('plantuml/', document.baseURI);
    if (await webAssemblyAllowed()) {
      await new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = new URL('viz-global.js', base).href;
        s.onload = resolve;
        s.onerror = resolve; // not fatal: Smetana fallback
        document.head.append(s);
      });
    }
    return import(/* @vite-ignore */ new URL('plantuml.js', base).href);
  })();
  return enginePromise;
}

/**
 * Older PlantUML versions accepted a trailing backslash to continue a line.
 * Current PlantUML reports a syntax error for that, so join such lines first.
 * (Found in 8 diagrams on the sandbox.) A line ending in "\\" is an escaped
 * backslash and is left alone.
 */
export function joinContinuationLines(code) {
  const out = [];
  let pending = null;
  for (const line of code.split(/\r\n|\r|\n/)) {
    const piece = pending === null ? line : pending + line.replace(/^\s+/, '');
    if (/(^|[^\\])\\$/.test(line)) {
      pending = piece.slice(0, -1);
    } else {
      out.push(piece);
      pending = null;
    }
  }
  if (pending !== null) out.push(pending);
  return out;
}

export async function render(target, code, _options, env) {
  const { renderToString } = await loadEngine();
  const lines = joinContinuationLines(code.trim() ? code : '@startuml\n@enduml');
  const svg = await new Promise((resolve, reject) =>
    renderToString(lines, resolve, (msg) => reject(new Error(String(msg))), { dark: !!env.dark, maxSvgSize: 0 }),
  );
  target.innerHTML = svg;
  target.querySelector('svg')?.classList.add('diagram-svg');
}
