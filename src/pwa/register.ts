/**
 * Archyne as an installed web app: it opens with no network, installs from
 * the browser like an application, and — installed — opens `.mmd` files from
 * the operating system, saving back to the same file.
 */
import { create } from "zustand";
import { isEmbedded } from "../host";
import { toast } from "../toast";

/** Set to "on" to try the offline app on `http://localhost` (the e2e suite does). */
export const LOCAL_OPT_IN_KEY = "archyne:pwa";

/**
 * Whether this page should run the service worker.
 *
 * A production build served over https, as itself. Not the dev server, whose
 * modules change under it; not inside another app's iframe or a VS Code
 * webview, whose host owns the page; not the desktop app, which is a file and
 * already offline. `npx archyne` serves on localhost from the user's own disk
 * and needs no cache to work offline, so localhost registers only when asked.
 */
export function shouldRegister(env: {
  prod: boolean;
  supported: boolean;
  embedded: boolean;
  protocol: string;
  hostname: string;
  optedIn: boolean;
}): boolean {
  if (!env.prod || !env.supported || env.embedded) return false;
  const local =
    env.hostname === "localhost" ||
    env.hostname === "127.0.0.1" ||
    env.hostname === "[::1]" ||
    env.hostname.endsWith(".localhost");
  if (local) return env.optedIn;
  return env.protocol === "https:";
}

function optedIn(): boolean {
  try {
    return localStorage.getItem(LOCAL_OPT_IN_KEY) === "on";
  } catch {
    return false;
  }
}

/** The browser's install offer, held until the user asks for it. */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export const useInstall = create<{ prompt: InstallPrompt | null }>(() => ({ prompt: null }));

/** Show the browser's own install dialog. */
export async function installApp(): Promise<void> {
  const prompt = useInstall.getState().prompt;
  if (!prompt) return;
  // One use per event: the browser fires a fresh one if it may ask again.
  useInstall.setState({ prompt: null });
  await prompt.prompt();
}

export function registerServiceWorker(): void {
  const env = {
    prod: import.meta.env.PROD,
    supported: typeof navigator !== "undefined" && "serviceWorker" in navigator,
    embedded: isEmbedded(),
    protocol: location.protocol,
    hostname: location.hostname,
    optedIn: optedIn(),
  };
  if (!shouldRegister(env)) return;

  // The browser decides when installing is possible; until it says so there
  // is no menu item to offer.
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    useInstall.setState({ prompt: event as InstallPrompt });
  });
  window.addEventListener("appinstalled", () => useInstall.setState({ prompt: null }));

  // First visit only: an existing controller means the app already worked
  // offline, and saying so on every update would be noise.
  const firstInstall = !navigator.serviceWorker.controller;
  navigator.serviceWorker
    .register("./sw.js", { scope: "./" })
    .then((registration) => {
      const worker = registration.installing;
      if (!firstInstall || !worker) return;
      worker.addEventListener("statechange", () => {
        if (worker.state === "activated") toast("toast.offlineReady");
      });
    })
    .catch(() => {
      // Private windows and some enterprise policies refuse workers. The app
      // works as before, online.
    });
}
