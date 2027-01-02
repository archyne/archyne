// First: a host whose policy refuses stylesheet links needs this in place
// before anything asks for one. See inlineStyles.ts.
import "./inlineStyles";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@xyflow/react/dist/style.css";
import "./styles.css";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { initI18n } from "./i18n";
import { openDrawnLinks } from "./openLinks";
import { registerServiceWorker } from "./pwa/register";
import { openSources } from "./sources";

// Sets <html lang>/<html dir> and kicks off the catalogue load before the
// first render, so an RTL locale never paints left-to-right first.
initI18n();
openDrawnLinks();

// The documents first, which the app then has at hand like any other state. It
// takes milliseconds, and index.html has the splash up meanwhile.
void openSources().then(() => {
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StrictMode>,
  );

  // After the first render is queued: the worker's install fetches the app's
  // files, and should not compete with the page drawing for the first time.
  registerServiceWorker();
});
