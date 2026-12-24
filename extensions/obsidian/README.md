# Archyne for Obsidian

Edit the Mermaid diagrams in your notes on a canvas — drag, connect, rename —
with two-way sync to the text. The note stays ordinary Markdown and the file
ordinary Mermaid: nothing is stored anywhere else, so your vault reads the
same with the plugin turned off, on your phone, on GitHub, anywhere.

- **A ` ```mermaid ` block in a note** opens on the canvas beside the note.
  Every edit on the canvas is written into that block, and only that block —
  the prose round it is left alone. Type in the note and the canvas follows.
  Open it with the cursor in the block (command palette: _Open the Mermaid
  block at the cursor on the canvas_), from the editor's right-click menu,
  or from the **Edit on canvas** button on the block in reading view.
- **A `.mmd` or `.mermaid` file** in the vault opens straight on the canvas.
  Obsidian keeps owning it: it reads it and saves it, and the canvas hands it
  the new text.
- **New Mermaid diagram** (command, or right-click a folder) makes a `.mmd`
  file; **Insert a Mermaid diagram** puts a block at the cursor and opens it.
- **Every Mermaid family Archyne edits** — flowcharts, sequence, class,
  state, ER, architecture with 16 000+ vendor icons, C4, mindmaps, timelines,
  gantt, kanban, sankey, git graphs, pie, XY, radar and the rest — with the
  same editor as the web and desktop apps and the VS Code extension.
- **Light and dark** follow Obsidian's theme.

Nothing leaves your machine: the editor is part of the plugin, and it makes
no network requests of its own.

## Install

It is not in Community plugins yet. Until then, build it (below) and copy the
three files in `out/` — `main.js`, `manifest.json`, `styles.css` — into your
vault's `.obsidian/plugins/archyne/` folder, then turn it on under
**Settings → Community plugins**.

Those three files are the whole plugin: `main.js` carries the editor itself,
compressed (about 16 MB). The first time a canvas opens, the plugin unpacks
it into an `app/` folder beside them — a few seconds, once per version —
which has its own `.gitignore`, so a vault kept in git does not take it in.

Desktop only for now (Windows, macOS, Linux).

## Building it

From the repository root:

```sh
npm install && npm run build    # the app, into dist/
cd extensions/obsidian
npm install
npm run build                   # the plugin, into out/
node scripts/build.mjs --install "/path/to/a/vault"   # …and into a vault
```

`npx tsx tests/e2e-obsidian.mts` at the repository root runs the plugin in a
real Obsidian, with a profile and a vault of its own in the temp folder.

MIT licensed. Part of [Archyne](https://github.com/archyne/archyne).
