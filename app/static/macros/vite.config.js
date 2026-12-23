// Builds three Custom UI bundles from the same source:
//   --mode view    -> build/view    (what readers see on the page)
//   --mode editor  -> build/editor  (the macro configuration dialog)
//   --mode home    -> build/home    (the app's help page in the Apps menu)
// Both are static sites with relative URLs (base './'), which Forge requires.
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => ({
  root: fileURLToPath(new URL(`./${mode}`, import.meta.url)),
  base: './',
  // Files copied as-is into the build: the PlantUML engine and the macro icons.
  publicDir: fileURLToPath(new URL('./public', import.meta.url)),
  build: {
    outDir: fileURLToPath(new URL(`./build/${mode}`, import.meta.url)),
    emptyOutDir: true,
    // Mermaid and KaTeX are large; that's expected.
    chunkSizeWarningLimit: 4000,
  },
}));
