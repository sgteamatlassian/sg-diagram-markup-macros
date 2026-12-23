# Third-party components

| Component | Where | License |
|---|---|---|
| PlantUML (TeaVM browser build, 1.2026.11beta1, from plantuml.github.io/plantuml/js-plantuml) | `app/static/macros/public/plantuml/plantuml.js` | GPL-3.0-or-later |
| Viz.js 3.24.0 (Graphviz for the browser) | `app/static/macros/public/plantuml/viz-global.js` | MIT |
| mermaid, markdown-it (+ footnote, github-alerts, task-lists), KaTeX, DOMPurify, Papa Parse, @forge/bridge | npm dependencies, see `app/static/macros/package.json` | see each package |

SHA-256 of the bundled builds:
- plantuml.js `9c0a1015b6738a80fc94e31e4cad004caa9bf2cd6fff78fbf6a6be251f9b1638`
- viz-global.js `ef2cd8a08b5cf8b65e3634131052b41870ff30bb6fb23e23a87fd09d44666cba`
