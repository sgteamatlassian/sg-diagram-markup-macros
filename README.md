# SG Diagram and Markup Macros

A Confluence Cloud [Forge](https://developer.atlassian.com/platform/forge/) app with six macros:
**PlantUML, Mermaid, Markdown, LaTeX math, HTML and CSV table**. Everything renders in the
browser, inside the macro: no diagram text is sent to an outside server, and the app
qualifies for "Runs on Atlassian".

It replaces two Marketplace apps in our Confluence: Warsaw Dynamics "Macro Pack"
(Mermaid, Markdown, LaTeX, HTML, CSV) and "PlantUML Diagram". A migration script converts
existing pages.

## Layout

```
app/                         the Forge app
  manifest.yml               six macro modules sharing one view and one editor resource
  static/macros/
    src/macros.js            macro registry: labels, sources, options
    src/renderers/*.js       one renderer per macro (PlantUML, Mermaid, ...)
    src/source.js            loads content from the macro or from a page attachment
    view/                    what readers see
    editor/                  configuration dialog with live preview
    harness/                 local test page for the renderers
    public/plantuml/         PlantUML browser build (see THIRD_PARTY_NOTICES.md)
tools/
  convert.mjs                pure ADF conversion (old macros -> new macros)
  migrate.mjs                migration CLI, dry run by default
  inventory.mjs              read-only scan of macro usage in a site
  devserver.mjs              static server for the local test pages
```

## Macro configuration

All macros store the same shape in the page (`guestParams`):

```js
{ code, source: 'text' | 'attachment', attachment, caption, options }
```

## Build and deploy

```bash
cd app/static/macros && npm install && cd ../..
npm run build          # builds view and editor bundles
forge deploy -e development
forge install --site <your-site>.atlassian.net --product confluence -e development
```

Notes:
- Forge's Content Security Policy blocks WebAssembly, so PlantUML uses its built-in
  Smetana layout engine instead of Graphviz inside Confluence. Old-style trailing-backslash
  line continuations are joined before rendering.
- HTML macro content is sanitised with DOMPurify (no scripts, event handlers, forms or
  iframes) and rendered in a Shadow DOM.

## Migration

```bash
cp tools/.env.example tools/.env       # fill in site, email and an API token
node --env-file=tools/.env tools/migrate.mjs --env production              # dry run
node --env-file=tools/.env tools/migrate.mjs --env production --apply --include-live
```

- Scans every page and blog post (CQL misses Forge macros, so it is not used).
- Writes `migration-output/<time>/report.csv` and a backup of each page's original ADF.
  Confluence page history also keeps the previous version.
- Retries when a page was edited meanwhile (409).
- Also converts each page's editing draft (the collaborative copy the editor loads).
  Without this the editor shows the old macros and the next save restores them.
- **Skipped and reported:** macros that load content from a URL (attach the file instead),
  live docs unless `--include-live`, and archived pages, which the API cannot update
  (restore, run with `--pages <id>`, archive again).
