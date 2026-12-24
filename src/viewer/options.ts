/**
 * What an embedding page can ask of the viewer, in its query string:
 *
 *   view.html?theme=light#pako:…    light or dark; without it, the reader's
 *                                   own system setting
 *   &bg=transparent                 no background, so the page shows through
 *   &edit=0                         no "Edit in Archyne" link
 *
 * The diagram itself is in the fragment, like a share link, so the server
 * that serves the viewer never sees it.
 */
export interface ViewOptions {
  theme: "light" | "dark";
  background: boolean;
  editLink: boolean;
}

export function viewOptions(search: string, prefersDark: boolean): ViewOptions {
  const params = new URLSearchParams(search);
  const asked = params.get("theme");
  const theme = asked === "light" || asked === "dark" ? asked : prefersDark ? "dark" : "light";
  return {
    theme,
    background: params.get("bg") !== "transparent",
    editLink: params.get("edit") !== "0",
  };
}

/** The `<iframe>` a page pastes to show `fragment` (a share link's `#…`). */
export function embedSnippet(viewUrl: string, fragment: string, title: string): string {
  const escaped = title
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return (
    `<iframe src="${viewUrl}#${fragment}" title="${escaped}" ` +
    `width="100%" height="480" style="border:0" loading="lazy"></iframe>`
  );
}
