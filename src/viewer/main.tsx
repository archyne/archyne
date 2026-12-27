/**
 * The read-only viewer's own entry point (`view.html`).
 *
 * A separate page rather than a mode of the editor, so an embedded diagram
 * downloads the renderer and nothing else: no CodeMirror, no React Flow, no
 * workspace, and nothing written to storage: an embed leaves no trace in the
 * reader's browser beyond the language they already chose.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "../styles.css";
import "./viewer.css";
import { initI18n } from "../i18n";
import { openDrawnLinks } from "../openLinks";
import { sharedCodeIn } from "../share";
import { setResolvedTheme } from "../edgeTheme";
import { Viewer } from "./Viewer";
import { viewOptions } from "./options";

initI18n();
openDrawnLinks();

const options = viewOptions(
  location.search,
  matchMedia("(prefers-color-scheme: dark)").matches,
);
document.documentElement.dataset.theme = options.theme;
setResolvedTheme(options.theme);

const root = createRoot(document.getElementById("root")!);
const draw = () =>
  root.render(
    <StrictMode>
      <Viewer code={sharedCodeIn(location)} options={options} />
    </StrictMode>,
  );
draw();
// A host that swaps the diagram by changing the iframe's fragment.
window.addEventListener("hashchange", draw);
