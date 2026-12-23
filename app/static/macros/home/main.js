// The app's own page in the Confluence Apps menu: a short help page for the macros.
// Only enables Confluence's light/dark theme tokens; the content is static HTML.
import { view } from '@forge/bridge';

view.theme.enable().catch(() => {});
