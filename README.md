<p align="center">
  <img src="public/logo.svg" alt="Archyne" width="120">
</p>

# Archyne — a visual editor for Mermaid diagrams

A draw.io-style diagram editor with **two-way sync to Mermaid code**. Edit visually
(drag-and-drop, connect, rename) or edit the Mermaid text — each side updates the
other. Because the document _is_ standard Mermaid, LLMs can generate, read, and
modify your diagrams as plain text, and anything they produce opens on the canvas.

Runs entirely on your own machine — in a browser, as a desktop app, inside
VS Code or inside Obsidian. No server, no accounts, nothing leaves it. Self-host by serving the
`dist/` folder from any static file server.

<p align="center">
  <a href="https://github.com/archyne/archyne/actions/workflows/ci.yml"><img src="https://github.com/archyne/archyne/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://www.npmjs.com/package/archyne"><img src="https://img.shields.io/npm/v/archyne.svg" alt="npm"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT"></a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/archyne/archyne/main/docs/images/editor-dark.png">
    <img src="docs/images/editor-light.png" alt="Archyne editing a cloud architecture: icon palette on the left, canvas with vendor icons in the middle, Mermaid source and the selected node's settings on the right" width="100%">
  </picture>
</p>

## Try it

**[Open the live demo →](https://archyne.github.io/archyne/)** — it is the same
static build, running in your browser. Nothing is uploaded.

Or run it locally, with no clone and no build:

```sh
npx archyne                 # opens http://localhost:4173
npx archyne diagram.mmd     # …with a diagram already loaded
npx archyne mcp             # the MCP server, for an agent to work on your diagrams
```

Or inside the editor you already have open:

```sh
code --install-extension naxeris.archyne
```

Archyne registers as an optional editor for `.mmd`, so the file stays VS Code's
— its dirty dot, its undo, its save, its diff against `HEAD`. A
` ```mermaid ` block inside Markdown gets an **Open on canvas** action above the
fence, which is where most Mermaid actually lives: the diagram is edited in
place, and the rest of the document is left alone. It is on the
[Marketplace](https://marketplace.visualstudio.com/items?itemName=naxeris.archyne)
and on [Open VSX](https://open-vsx.org/extension/naxeris/archyne), for
VSCodium, Cursor, Windsurf, Gitpod and Theia.

Or in Obsidian: the [Obsidian plugin](extensions/obsidian/README.md) opens a
` ```mermaid ` block on the canvas beside its note — from the command palette,
the editor's context menu or a button on the block in reading view — and
writes every edit back into that block alone; a `.mmd` file in the vault opens
straight on the canvas. It is not in Community plugins yet; the README says how
to build and install it.

Desktop builds for Windows, macOS and Linux are attached to every
[release](https://github.com/archyne/archyne/releases/latest). They are **not
yet code-signed** — Windows warns, macOS needs one `xattr` command — and each
release page says so; the web version and `npx archyne` avoid the question
entirely.

<table>
<tr>
<td width="33%">
<img src="docs/images/gallery-hand-drawn.png" alt="A flowchart drawn as if by hand, with coloured steps and a decision" width="100%">
<p align="center"><em>Flowcharts, hand-drawn</em></p>
</td>
<td width="33%">
<img src="docs/images/gallery-sequence.png" alt="A sequence diagram of a sign-in, with an alternative for invalid credentials" width="100%">
<p align="center"><em>Sequence diagrams</em></p>
</td>
<td width="33%">
<img src="docs/images/gallery-mindmap.png" alt="A mind map of a launch with four coloured branches" width="100%">
<p align="center"><em>Mind maps</em></p>
</td>
</tr>
<tr>
<td width="33%">
<img src="docs/images/gallery-sankey.png" alt="A Sankey diagram of energy sources flowing through a grid to their uses" width="100%">
<p align="center"><em>Sankey diagrams</em></p>
</td>
<td width="33%">
<img src="docs/images/gallery-er.png" alt="An entity-relationship diagram of customers, orders, line items and products" width="100%">
<p align="center"><em>ER diagrams</em></p>
</td>
<td width="33%">
<img src="docs/images/gallery-git.png" alt="A git graph with a feature branch and a hotfix merged into main" width="100%">
<p align="center"><em>Git graphs</em></p>
</td>
</tr>
</table>

Six of the [thirty-two diagram families](#current-scope) it edits. The pictures
are taken from the real app by `node scripts/screenshots.mjs`.

## Run

```sh
npm install
npm run dev            # development, http://localhost:5173
npm run build          # production build into dist/ (static, any web server)
npm start              # serve the build locally (same as npx archyne)
npm test               # round-trip parser/serializer tests
npm run mcp            # MCP server (stdio) for LLM agents
npm run mcp:smoke      # end-to-end MCP server test
npm run desktop        # desktop app (Electron shell around the build)
npm run desktop:build  # Windows installer (NSIS) into release/
```

There is no backend: the web build is static files, the desktop app is the
same build in an Electron window, and diagrams live in your files. Opening a
`.mmd` file with the desktop app loads it directly (the installer registers
the file association), and **Save writes back to that same file** — as it does
in the browser too, on engines with the File System Access API. Elsewhere,
Save falls back to a download.

Diagram families Archyne has no visual editor for — Mermaid's newest betas —
still open, rendered read-only, with the Mermaid code fully editable and the
file untouched on save.

### Offline, and as an installed app

The web version keeps working with no network once it has been opened: the
editor and every renderer are stored by the browser on the first visit (about
8 MB). The vendor icon packs and the local model are stored the first time
they are used instead, so nobody downloads 50 MB they may never need.
**⋯ → Install as an app** (or the browser's own install button) gives it a
window and a launcher of its own; installed, it opens `.mmd` files from the
file manager, and Save writes back to them. A self-hosted copy served over
https behaves the same.

## Importing files that are not Mermaid

**Import…** (in the overflow menu) takes nine other formats and converts each
into the Mermaid diagram it most nearly is, and opens the Mermaid already
inside a Markdown file or a `.zip`, one tab per diagram. It is deliberately not the same
action as Open: opening a file means editing it and saving it back, and an
import is never written back.

**Every conversion is shown before it lands.** The importer runs, and what it
produced is put up in a preview — the diagram drawn by Mermaid's own renderer,
what kind it became, how many elements and connections came across, and every
caveat that applies: pages skipped, elements with no equivalent, a drawing
that looked like a different sort of diagram. The preview opens on a read-only Archyne
canvas — the same components the editor draws with, so it is what you will
get, with zoom and pan — and two buttons switch to Mermaid's own rendering
and to the generated source. Where a source can be read more than one way —
PlantUML could be three things, draw.io two — **Read as** lets you overrule
the detection and see the other reading before deciding. Cancel costs nothing, because nothing has been
placed yet. An import is lossy by construction, and the moment to find that
out is before it has replaced what you were looking at. **The original file is never touched**: an import arrives
unbound from its source, so Save is Save-as into a new `.mmd` and nothing is
overwritten with Mermaid its own tool could not read back. Whatever could not
come across is counted rather than passed over in silence.

| Format                           | Becomes                          | Carried across                                                                                                                                                       |
| -------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PlantUML** `.puml` `.plantuml` | sequence, class or state         | Read off the file. Messages and participants; or classes, members and relations; or states and transitions.                                                          |
| **Graphviz** `.dot` `.gv`        | flowchart, or class              | A file drawn entirely with `shape=record` labels is a class model — what doxygen emits — and is read as one.                                                         |
| **SQL DDL** `.sql` `.ddl`        | ER diagram                       | Tables, columns, types, PK/FK/UK, and foreign keys whose cardinality is read off the constraints.                                                                    |
| **draw.io** `.drawio` `.xml`     | flowchart, or architecture       | Shapes, colours, containers, edge labels, geometry, hand-routed corners. An AWS, Azure, GCP or Kubernetes drawing becomes an architecture diagram, stencils and all. |
| **Visio** `.vsdx`                | flowchart                        | Shapes by master, text, literal colours, connectivity, page geometry.                                                                                                |
| **Lucidchart** `.lucid`          | flowchart                        | Shapes by type, text, colours, connections and labels, line styles, hand-routed corners, geometry.                                                                   |
| **Excalidraw** `.excalidraw`     | flowchart                        | Boxes, ellipses, diamonds, bound text, bound arrows, frames, geometry.                                                                                               |
| **D2** `.d2`                     | flowchart, sequence, ER or class | Read off the file. Shapes, containers, connections, classes, variables and globs, colours, links; each layer, scenario and step is a page.                           |
| **Structurizr** `.dsl`           | C4 diagram, or sequence          | One page per view, worked out from the model: context, containers, components, deployment. A dynamic view can be a sequence diagram.                                 |
| **Markdown** `.md` `.mdx`        | every diagram in it              | Each Mermaid fence, one tab each, named after the heading above it.                                                                                                  |
| **ZIP** of `.mmd` files          | every diagram in it              | One tab per file — what **Export all diagrams** writes.                                                                                                              |

### Graphviz DOT

`.dot` and `.gv`, directed or not, `strict` or not. Nodes, edges, shapes,
colours, `rankdir`, edge labels and line styles, and `cluster_*` subgraphs as
containers — DOT describes a graph rather than a drawing, so there is very
little that has no counterpart. Plain subgraphs stay invisible, as they are in
Graphviz. A file with no coordinates is laid out with ELK; one that has been
through `dot -Tdot` keeps the positions it was given.

The point is the DOT nobody writes by hand. `terraform graph`, `go mod graph`,
doxygen, dbt and most build tools emit it, and it is usually squinted at in
whichever viewer is nearest:

```sh
terraform graph > graph.dot   # then open graph.dot
```

Node ids are named after the labels, so what you get is source worth reading
rather than `n1 --> n2`.

### draw.io

`.drawio` (and the `.xml` older versions write). What comes across is the part
that was drawn: the boxes and their text, the shape each one is, its colours,
the connections and their labels and line styles, the containers, and **where
everything sat** — the geometry lands in the `%% graph:positions` comment, so
an imported diagram opens looking like the one you left rather than
re-laid-out from scratch. Hand-routed corners come too.

It is a migration, not a mirror. draw.io is a free-form geometry editor and
Mermaid is not, so rotation, layers, per-shape fonts and the thousands of
stencils have no equivalent and do not survive; Mermaid's fourteen vertex
shapes are matched as closely as they can be, and anything unrecognised
becomes a rectangle. A file with several pages converts the first, and you
are told so.

### SQL DDL

A schema is already an ER diagram, written down as `CREATE TABLE`. Tables
become entities, columns become typed attributes, and a foreign key becomes a
relationship whose cardinality is **read off the constraints** rather than
guessed: the child end is many unless the column is unique, the parent end is
optional when the column is nullable, and the line is solid — identifying —
only when the key is part of the child's own primary key.

Dialect-agnostic and deliberately shallow: it reads the statements that
describe shape and steps over views, triggers, grants, indexes and
partitioning, which is what lets a whole `pg_dump` be opened rather than a
hand-trimmed excerpt. Constraints added afterwards with `ALTER TABLE` — how a
dump always writes them — count the same as inline ones.

### PlantUML

**Sequence, class and state diagrams.** PlantUML is a dozen languages sharing
a pair of `@start`/`@end` markers, and these are the grammars that line up
with Mermaid closely enough to convert without guessing. A component diagram
or a mind map is refused _by name_ rather than half-converted into something
you would have to check line by line.

Within sequence diagrams: participants and their kind, messages and arrow
styles, activation (including the `++` shorthand), notes, and the
`alt`/`else`/`opt`/`loop`/`par`/`break`/`critical` blocks. Not carried:
`skinparam` and colours, the preprocessor, `box` participant grouping,
dividers and delays.

### D2

A `.d2` file is read the way D2 reads it: variables and classes are put in,
`*.style.fill` reaches the shapes it speaks of, `null` takes away, and a line
said twice is two. D2 has one kind of diagram that holds everything, so what
comes out depends on what is in it: messages between actors become a sequence
diagram, nothing but tables an ER one, nothing but classes a class one, and the
rest a flowchart — **Read as** has the flowchart in every case. Layers,
scenarios and steps are pages to choose from.

Not carried: themes, icons, gradients and animations, connections that end on
other connections, and files brought in with `@import`, which are counted. Nor
are positions: D2 works them out each time, and so does Archyne.

### Structurizr

A workspace describes a system once and asks for views of it, and what a view
shows is not written in the file. Archyne works it out by Structurizr's own
rules — the relationships a system has through its parts, what `include *`
brings, the instances in a deployment, `exclude`, tags and filters — and each
view is a page that becomes one of Mermaid's C4 diagrams. A workspace that asks
for no views gets the ones Structurizr would make. Cylinders become databases
and pipes queues, and what is tagged _External_ or _Existing_ is drawn as
outside. A dynamic view can also be read as a sequence diagram, its steps
numbered.

One file is all that is read: what `!include`, `extends` and `!script` name is
counted rather than followed. Colours, icons and themes are not carried, and
neither are image views.

### Which diagram you get

The text formats say what they are, so the family is read off the file
rather than fixed: a PlantUML `class` keyword produces a Mermaid class
diagram, `[*] -->` produces a state diagram, and a DOT file drawn entirely
with record labels produces a class diagram instead of boxes full of pipe
characters.

The four drawing formats do not say. draw.io, Visio, Excalidraw and
Lucidchart all put every kind of diagram on the same canvas, so a sequence
diagram there is lifeline _shapes_ rather than a sequence _diagram_. Those
import as flowcharts — but draw.io is checked for the tell-tale styles, and a
drawing that looks like a sequence, ER or class diagram says so on import
rather than leaving you to work out why it came across as boxes. Excalidraw
has no semantic types at all, so there is nothing to read; Lucid's files are
read as the flowcharts a `.lucid` so nearly always is.

### Visio and Excalidraw

Visio `.vsdx` is read out of its package: shapes with their text, the shape
each master suggests, literal colours, the `<Connects>` table as edges, and
the page geometry — centres in inches from the bottom of the sheet, turned
into corners in pixels from the top. Containers, layers, themes and the
sub-shapes of a group are not attempted; a Visio group is one composite
stencil far more often than a logical container, so it arrives as the single
shape it looks like.

Excalidraw scenes give up their boxes, ellipses and diamonds with the text
bound to them, the arrows their bindings name, frames as containers, and the
positions. Freehand strokes, images and loose text have no counterpart and
are counted out.

### Lucidchart

A `.lucid` file is a zip holding a `document.json` — the interchange format
Lucid documents for its own import. The document on its own is accepted too:
it is the same thing, unzipped. What comes across is what the file can say:
the boxes and their text, the shape each one is (Lucid's library matched as
closely as Mermaid's fourteen allow), the colours somebody actually chose,
the connections and their labels and line styles, hand-routed corners as
waypoints, and the geometry — whose co-ordinates are the canvas's own, so the
layout survives as `%% graph:positions` without any turning over. A file with
several pages offers them in the preview, and the reader picks which one comes
across.

Not carried: rotation, opacity and image fills have no Mermaid counterpart,
and Lucid's invisible hotspots are counted out. Lucid **groups** are
selection-grouping — they make items move and resize together, which is not
what a Mermaid subgraph is — so a group's members arrive as the free shapes
they look like. Containers have no list of their members in the file, so each
arrives as the box it looks like rather than as an empty subgraph.

> Windows note: if `desktop:build` fails with `EPERM … rename win-unpacked`,
> your project sits in a Defender-protected folder (e.g. Documents). Build
> with the output elsewhere:
> `npx electron-builder --win -c.directories.output=%LOCALAPPDATA%\archyne-release`

## Generate — edit a diagram by asking

**More → Generate** turns a request in your own words ("add a retry after the
payment fails") into an edit of the diagram on screen, one undoable step at a
time. Archyne ships no model and runs no service: Generate uses one you
choose.

- **A model on your own computer** — Ollama, LM Studio or any server that
  speaks the OpenAI API, in every build. The web version can reach only
  `localhost`, so the diagram stays on your machine.
- **A hosted service**, in the desktop app and VS Code — anything
  OpenAI-compatible, Anthropic, Azure OpenAI / AI Foundry, Amazon Bedrock or
  Google Vertex AI, signing in with a key, OAuth (browser, device code,
  machine or service-account identities, DPoP), AWS Signature V4 or a client
  certificate. Secrets stay in the OS keychain or VS Code's secret storage;
  the page never holds one.

Setup, the CORS settings the web version needs, and where secrets go:
[docs/generate.md](docs/generate.md).

## Exporting a whole workspace

**⋯ → Export all diagrams…** writes every open document into one file:
either a single Markdown document, a heading and a ` ```mermaid ` fence per
diagram, which GitHub, GitLab, Obsidian and most wikis draw as it is, or a
`.zip` of `.mmd` files for a repository's diagrams folder. Both are ordinary
files rather than a project format of Archyne's own, and **Import** reads
either one back into the same tabs. For whoever does not have the editor, the
same command writes a PowerPoint deck with a slide per diagram, or a draw.io
file with a page per diagram, of shapes that can be edited there.

## Version history

**⋯ → Version history…** (or the command palette) shows each document's
earlier versions, which Archyne keeps in your browser without being asked:
when a diagram is opened, imported or saved,
about every five minutes while you work, when an agent rewrites the file through the
MCP server, and before Generate or Reload from disk replace the drawing. Type
a name and **Save version** to keep a moment for good.

Click any version to compare it with what is on screen, or pick another version
under **Compared with**. The comparison is one
picture of both, element by element — what was added in green, what was
removed put back faded where it used to be, what changed in amber, what moved
in blue — or the Mermaid text line by line. Reordering lines, or switching the
diagram's direction, is not mistaken for an edit. **Restore this version** is
an ordinary edit: Ctrl+Z takes it back.

## Where your diagrams are kept

What is not in a file is stored by the browser as you draw, in its database (IndexedDB),
on your computer. When it cannot be — the disk is full, or storage is blocked — a line
under the toolbar says so until it can, with a button to save to a file. Clearing the
site's data in the browser deletes the diagrams too: what matters belongs in a file.

Archyne can be open in several tabs: they share the same diagrams and follow each other.
If two of them change one diagram without having seen each other's change, one of the two
becomes a copy, and nothing is written over.

## Sharing a diagram as a link

**⋯ → Copy share link** puts the diagram, layout included, inside a link.
It travels compressed in the fragment — the part after `#` — which a browser
never sends to the server, so opening the link uploads nothing and whoever
hosts the page never sees the diagram. There is no account and no storage
behind it: the link _is_ the diagram.

The link opens in a new tab beside whatever you were working on, never on top
of it. It uses Mermaid Live's `#pako:` format, so a link from either tool
opens in the other: swap `mermaid.live/edit` for `archyne.github.io/archyne/`
and keep the rest. On a self-hosted copy, links point at that copy.

## Embedding Archyne in another app

### A diagram on any page, read-only

**⋯ → Copy embed code** gives an `<iframe>` to paste into a wiki, a blog or a
docs site:

```html
<iframe
  src="https://archyne.github.io/archyne/view.html#pako:…"
  title="Order flow"
  width="100%"
  height="480"
  style="border:0"
  loading="lazy"
></iframe>
```

It opens the viewer, a page of its own that loads the renderer and none of
the editor — about a third of the editor's download. The diagram is drawn as
the SVG export draws it, layout, routing and vendor icons included, with zoom
and pan; families Archyne has no drawing for are drawn by Mermaid. Like a
share link, the diagram is in the fragment, so the server that hosts the
viewer never receives it, and the viewer stores nothing.
`?theme=light` or `?theme=dark` fixes the theme (otherwise it follows the
reader's system), `&bg=transparent` lets the page show through, and `&edit=0`
removes the **Edit in Archyne** link.

On a site you build yourself, the
[`archyne-render`](packages/render/README.md) package has a web component
instead: `import "archyne-render/element"` and write the diagram between
`<archyne-diagram>` tags. It draws inline SVG rather than an iframe, so it
scales with the text, prints, and loads no viewer page at all.

### The full editor, driven by your app

Load the app with `?embed=1` inside an iframe and talk to it over
`postMessage`. In embed mode Archyne never touches localStorage — the host
owns the data.

The bridge is **default-deny**: you must name your origin with
`&origin=https://your.app`, and diagram content is only ever posted back to an
origin on that list. Comma-separate several if you need to. `origin=*` accepts
any parent frame and is for local development only.

```html
<iframe id="mf" src="https://archyne.your.host/?embed=1&origin=https://your.app"></iframe>
<script>
  const MF = "https://archyne.your.host";
  const mf = document.getElementById("mf").contentWindow;
  window.addEventListener("message", (e) => {
    if (e.origin !== MF) return; // verify the sender, too
    if (e.data.type === "ready")
      mf.postMessage({ type: "load", code: "flowchart TD\n a-->b" }, MF);
    if (e.data.type === "change") save(e.data.code); // live edits, debounced
    if (e.data.type === "exported") show(e.data.dataUrl); // png/svg data URL
  });
  // on demand:
  mf.postMessage({ type: "getCode" }, MF); // → { type:"code", code }, no code before the first load
  // format: "png" | "svg" | "pdf"
  mf.postMessage({ type: "export", options: { format: "png", background: "light" } }, MF);
</script>
```

Messages from the editor: `ready`, `loaded`, `change {code}`, `code {code}`,
`exported {format, dataUrl}`, `error {message}`. Embedded, Archyne opens no
diagram of its own: the canvas waits for the host's first `load`. Until then
`code` carries no `code`, and `change` is sent only for edits made after it.
A working example ships at `/embed-demo.html`.

Add `&pan=drag` to make a drag on the empty canvas pan the view, as most
canvases in host apps do; the selection rectangle is then Shift + drag.
Without it a drag draws the rectangle, and the view pans with the middle or
right button, with Space held or with the hand (H). Unlike the hand, which
pans from anywhere and leaves boxes and lines where they are, `&pan=drag` pans
only from the empty canvas: boxes and lines still move and select.

Embedded, Archyne starts from the "system" theme unless the user saved
another: inside an iframe that is the host page's `color-scheme`, so set
`color-scheme: light` or `dark` on your page and the editor follows it, also
when it changes.
A host with a theme switch of its own can also say which it is in:
`{ type: "theme", theme: "light" }` or `"dark"` applies it for the session
without saving it as the user's choice.

## MCP server — let agents edit your diagrams

The diagrams of a folder as MCP tools, so Claude Code (or any MCP client) can
work with them directly:

```sh
claude mcp add archyne -- npx -y archyne mcp
```

or, in a client that is configured with a file:

```json
{
  "mcpServers": {
    "archyne": { "command": "npx", "args": ["-y", "archyne", "mcp", "/path/to/diagrams"] }
  }
}
```

On Windows the command is `cmd`, with `/c` and `npx` before the rest. Without a
folder, the server works in the one it is started in. It makes no network
requests. In this repository, `.mcp.json` registers it from the sources.

| Tool               | What it does                                               |
| ------------------ | ---------------------------------------------------------- |
| `list_diagrams`    | Find all `.mmd` files under the folder                     |
| `read_diagram`     | Raw mermaid source + parsed structure (nodes/edges/groups) |
| `validate_mermaid` | Parse-check code without writing                           |
| `write_diagram`    | Validated write; rejects broken mermaid outright           |
| `edit_diagram`     | Change a label, a node or a line, and leave the rest alone |
| `draw_diagram`     | A PNG to look at; also SVG, PowerPoint or draw.io to keep  |

Writes are safe by construction: invalid code never touches disk, paths can't
escape the root, and if an agent rewrites a diagram without the
`%% graph:` lines, the previous manual layout, looks, locks and icons are
carried over for the nodes and edges that still exist — an LLM
restructuring your diagram won't scramble your hand-arranged layout.

An edit is made as the same one on the canvas is: only the lines it is about
change, a locked node is refused, and if one operation of several fails none is
written. The picture is drawn by the same renderer as the exports, icons and
formulas included, without a browser.

**Live co-editing.** A file open in the editor is watched, so an agent's write
lands on the canvas within a couple of seconds without a reload. A document
with unsaved changes is never overwritten: you are told the file moved and
your work stays, with **Reload from disk** in the overflow menu when you want
the other version.

## How it works

- **Canvas → code**: structural edits (add/delete/connect/rename/reshape) change
  the lines they are about; dragging a node only rewrites the positions comment. When
  a node changes group the file is written again whole. What the canvas has no control for — `%%` comments,
  a `click` that calls a function, `linkStyle default`, a state diagram's notes, C4's `UpdateRelStyle` — is carried
  over beside the line it stood by.
- **Code → canvas**: the text is parsed with mermaid's own parser, so anything
  mermaid accepts renders on the canvas. Parse errors are shown without destroying
  the last good canvas state.
- **Layout** lives in trailing comments the rest of the world ignores — node
  positions and sizes in one, the corners of hand-routed edges in another, the
  title's look and place in a third:

  ```
  %% graph:positions {"start":{"x":0,"y":0},"db":{"x":40,"y":300,"w":220,"h":90}}
  %% graph:waypoints {"start>check":[[120,80]]}
  %% graph:title {"color":"#5b6ee1","size":24,"at":[0,-12]}
  ```

  So the file stays a 100% valid Mermaid diagram (GitHub, Notion, LLMs, mermaid-cli
  all render it), while your manual layout survives save/reload/LLM-edit cycles.
  Diagrams without a positions line are auto-laid-out with ELK. Edges are keyed
  by their endpoints rather than by index, so inserting a line above one does
  not move its corners onto a different connection.

## Current scope

Thirty-two Mermaid diagram families, all with visual editing and two-way
sync. Anything else Mermaid
can draw — the newest betas — opens read-only, rendered rather than refused.

Any of them can be **in another font**, chosen in the inspector: the whole diagram
(Mermaid's `fontFamily`), some nodes (`font-family` in their `style`) or the title.
The canvas and every export are drawn in it, the boxes made for its width.

And any of them can be **in a theme**, there too: Mermaid's own (default, dark,
neutral, forest, base, redux), so that a diagram looks on the canvas and in every
export as it does where Mermaid draws it, or **hand-drawn**, in any of them. Both
are written in the file as Mermaid's `theme` and `look`. With neither, it is in
Archyne's colours, light or dark as the app is. **Diagram style**, in the **⋯** menu,
is the look of every diagram that does not say its own. That is kept with the app,
not in the files; a share link carries it.

- **Flowcharts** — all 14 vertex shapes and 39 of those said by name
  (`@{ shape: doc }`), all edge stroke/arrow types,
  **bold and italic labels** (Ctrl+B, Ctrl+I — Mermaid's markdown strings),
  the HTML, Font Awesome icons (`fa:fa-user`, or **Insert icon…** in the
  inspector) and `$$formulas$$` a label holds, with a mistake in either marked
  and explained,
  subgraphs as groups (create/dissolve from the toolbar), and full
  `classDef`/`style` round-trip with color pickers in the inspector. Links have
  their colour, width and animation there too (`linkStyle`, `e1@{ animation }`),
  and a node the **address it opens** (`click a href "https://…"`), in the exported
  SVG as well.
- **State diagrams** (`stateDiagram-v2`) — states, start/end pseudo-states,
  transitions with labels, composite states as groups (nested transitions
  round-trip correctly).
- **ER diagrams** — entities with typed attributes/keys/comments, crow's-foot
  cardinalities, identifying vs non-identifying relationships.
- **Class diagrams** — fields and methods (with abstract/static classifiers),
  «interface» annotations, generics, namespaces as groups, sticky notes,
  inheritance/composition/aggregation/dependency markers, cardinalities,
  dotted relations.
- **Sequence diagrams** — participants/actors as draggable columns with
  lifelines (drag horizontally to reorder), messages as ordered horizontal
  arrows with all eight operators; drag a message by its grab strip to
  reorder it, into or out of a block, or step it from the inspector. Notes and
  loop/alt/opt blocks are created from the palette (drop them at a row),
  renamed and deleted in place; par/critical/break blocks, activations, and
  autonumber are rendered and fully preserved through any canvas edit.
- **Architecture diagrams** (`architecture-beta`) — cloud/solution
  architecture with **vendor icons** — Microsoft's own **636 Azure
  architecture icons** are bundled (`azure:virtual-networks`, and the
  catalogue codes other tools write resolve too), alongside the Iconify
  `logos`, `devicon`, `carbon`, `tabler` and `simple-icons` collections:
  more than 16 000 icons, all searchable from the palette, nested groups for
  VPCs/subnets, junctions, and side-anchored connections with per-end arrows. A vendor's own set — Azure's, AWS's —
  can be **imported as SVGs**, from files or from a pasted link; the desktop
  build takes a whole `.zip`. Any of Iconify's ~200 000 icons can be pulled in
  the same way (`api.iconify.design/mdi/database.svg`). Imported icons are
  sanitised, kept for the browser, and travel inside the `.mmd` that uses
  them — so the file draws correctly for somebody who has neither the pack
  nor a network.
- **C4 models** (`C4Context`/`C4Container`/`C4Component`) — persons,
  systems, containers, components (with `_Ext`/db/queue variants),
  enterprise/system/container boundaries as groups, relations with
  technology labels and bidirectional arrows. The original C4 flavor and
  title round-trip.
- **SysML requirement diagrams** (`requirementDiagram`) — the six requirement
  kinds (functional, interface, performance, physical, design constraint and
  plain) with their id, text, risk and verification method, elements with a
  type and a document reference, and the seven relationships —
  contains, copies, derives, satisfies, verifies, refines, traces — drawn as
  SysML draws them. Renaming a requirement renames every relationship that
  points at it. The rest of SysML is written in the families above, and four
  templates show how: a block definition diagram as a class diagram of
  «block»s, a state machine, and an activity, beside a requirements model of
  the same system. See [`docs/sysml.md`](docs/sysml.md).
- **Mindmaps** (`mindmap`) — the tree laid out for you, the root in the
  middle and its branches balanced on both sides, each branch in a colour of
  its own. Grow it from the keyboard as mindmap tools do: **Tab** adds a
  child, **Enter** a sibling, **Alt+↑/↓** reorders, **Delete** removes a
  whole branch, and dragging from one idea to another moves a branch under
  it. All seven of Mermaid's outlines (plain, square, rounded, circle,
  cloud, bang, hexagon), icons, classes, and bold and italic labels; the
  file keeps its own style, written back line for line when nothing changed.
  Loaded only when a mindmap is opened.
- **Timelines** (`timeline`) — periods on an axis with their events under
  them, left to right or top to bottom, sections as coloured bands and the
  title above. **Enter** adds a period, **Tab** an event, **Alt+arrows**
  move one along the axis; double-click a period or section to rename it,
  and set events and sections in the inspector. Deleting a section keeps its
  periods. Loaded only when a timeline is opened.
- **Kanban boards** (`kanban`) — columns of cards, each card with its
  assignee, ticket and priority (a coloured edge). **Drag** a card to another
  column or another place in its own and it lands where you let it go;
  **Enter** adds a card, **Alt+arrows** move one a place up or down or a
  column across. Double-click a card or column to rename it; set the rest in
  the inspector. Deleting a column deletes its cards. Loaded only when a
  board is opened.
- **Sankey diagrams** (`sankey-beta`) — nodes as bars, each as tall as what
  passes through it, and flows as bands as wide as their amounts, laid out
  the way Mermaid lays them out: sources first, ends last. **Drag** from one
  bar to another to add a flow; **Enter** adds a node fed by the selected
  one. Pick a bar to rename it — every flow that names it follows — and set
  its flows' amounts; pick a band to set its amount or move its ends. A flow
  that would come back round is refused, since Mermaid's drawing fails on
  one ("circular link"), and a file that already has one shows its loop in
  red. With nothing picked, the flows are a table beside the canvas, each
  node with what flows in and out, and rows pasted from a spreadsheet or a
  CSV replace them. Comments and untouched lines are kept as written.
  Loaded only when a sankey diagram is opened.
- **Git graphs** (`gitGraph`) — commits on a lane per branch, in the order
  made and in Mermaid's lane order, each marked as Mermaid marks it (merge,
  highlight, reverse, cherry-pick), with its id and tag; left to right, top
  to bottom or bottom to top. Pick a commit to rename, tag or retype it —
  the cherry-picks that name it follow — and to add a commit after it, a
  branch off it (the steps after it stay where they were), another branch
  merged in, or a copy cherry-picked onto another branch: only branches that
  exist at that point are offered. **Enter** adds a commit, **Alt+arrows**
  move one a step — past a switch of branch, onto the other. Pick a branch's
  label to rename it in every step or commit on it. Links between lanes
  never run through a commit or an id. With nothing picked, the steps are a
  list beside the canvas; a file Mermaid refuses — a switch to a branch not
  yet made, a merge with nothing new — opens there, the step marked with
  why. Loaded only when a git graph is opened.
- **Block diagrams** (`block-beta`) — blocks in the grid they describe:
  each in its group's columns, as wide as it spans, groups framing grids of
  their own, spaces left empty, `style` colours painted. Pick a block to
  relabel it (or double-click), change its shape (all fourteen), width, id
  — renamed in its links and styles — and place; **Enter** adds a block
  beside it, **Alt+arrows** swap it with its neighbour. Pick a group for its
  columns, or to add inside it. **Drag** from one block to another to link
  them; pick a link to label or delete it; a deleted block takes its links
  with it. With nothing picked, the grid editor is beside the canvas, and a
  file Mermaid refuses opens there. Loaded only when a block diagram is
  opened.
- **Use case diagrams** (`usecase-beta`) — actors as figures, use cases as
  ellipses (or boxes), system boundaries as frames, notes, and every
  relationship drawn as Mermaid draws it: an association's head, an include
  or extend dashed with its keyword, a generalization's hollow triangle.
  Laid out once and then yours to arrange, the places kept like a
  flowchart's. Add actors and use cases from the palette; **drag** from one
  to another to relate them; pick a relationship to label it, change its
  head, or make it an include, extend or generalization — only what Mermaid
  takes between its two ends is offered. Renaming, reshaping and deleting
  edit the file where each thing is written: metadata, stereotypes,
  comments and the rest stay as they were. Loaded only when a use case
  diagram is opened.
- **Swimlane diagrams** (`swimlane-beta`) — Mermaid's flowchart with lanes:
  each top-level subgraph is a lane, a band across the page as long as the
  whole process, and every step sits in its lane where it happens in the
  flow. Everything a flowchart's canvas does works here — the shapes, the
  icons, labels, styles — and dragging a step into another lane moves it
  there in the file. **Auto-layout** puts the steps back in order along the
  lanes: columns top to bottom, rows left to right.
- **Fishbone diagrams** (`ishikawa-beta`) — an effect and its causes, drawn
  as Mermaid draws them: the effect the head on the right, the spine
  running left from it, each category a bone slanting off it — above, then
  below, in pairs — and its causes along the bone, a cause's own causes
  indented under it. Edited like a mindmap: **Tab** adds a cause inside the
  one picked, **Enter** one after it, **Alt+arrows** move it past its
  sibling, and deleting takes what is under it. With nothing picked, the
  effect is in the inspector. Laid out from the outline every time;
  comments and indentation are kept as written.
- **Event models** (`eventmodeling`) — a system told as a timeline, laid
  out as Mermaid lays one out: screens and automations, commands and read
  models, events, each in its lane (a lane of its own for each namespace),
  the frames left to right in the order written, and the relations Mermaid
  draws — the `->>` written, and from the order the rest. A frame is
  renamed, retyped, given data or made a reset frame in its line; **Enter**
  adds the frame that usually follows it (a command after a screen, an
  event after a command…), **Alt+arrows** move it along the timeline, and
  a drag to a later frame writes a `->>`. Notes, scenarios and data blocks
  are kept as written. Unlike Mermaid 12.3, frames never land on one
  another, and a namespace's frames share its lane.
- **Gantt charts** (`gantt`) — on the canvas, drawn as Mermaid draws them
  from the dates Mermaid works out: a row per task, each section on its
  band, a bar from each task's start to its end in Mermaid's colours (done,
  in progress, critical), a milestone a diamond, excluded days shaded, the
  axis in the chart's `axisFormat`. A day has a width, so a plan of a week
  and one of a year are both readable. A task picked has its name, status,
  critical and milestone flags, id, start (a date or `after a1`) and
  duration or end; **Enter** adds a task after it, **Alt+↑/↓** move it
  among its section's, and a bar dragged along the axis starts on another
  day (one that starts after another task stays put, and says why). With
  nothing picked, the task list is in the inspector. Only the line a change
  touches is rewritten — the rest of the plan, its comments and its `click`
  lines stay exactly as written.
- **Wardley maps** (`wardley-beta`) — drawn as Mermaid draws them: evolution
  along the bottom through its stages, visibility up the side, each
  component a circle where its line puts it, anchors in bold, pipelines,
  evolve arrows, inertia, sourcing, notes, annotations and accelerators. A
  component is **dragged** to where it belongs and its coordinates are
  rewritten in the style the file uses (`0.42` or `42.0`); a drag from one
  component to another links them; **Enter** adds what the picked one
  needs, below it and linked. Renaming a component renames it in every
  link, evolve and pipeline that names it; deleting one takes its links. A
  link picked can be dashed, given a flow and a label.
- **Tree views** (`treeView-beta`) — a folder tree, drawn as Mermaid draws
  it: the root and a row per node, indented by depth, with the lines
  between, descriptions (`## …`) in a column of their own and highlighted
  rows on a band. A node picked is renamed (what follows its name kept),
  made a folder or a file, or described; **Tab** adds a file inside it,
  **Enter** one after it, **Alt+↑/↓** move it past its sibling, and a
  folder deleted takes what is in it. A tree written with box-drawing
  characters (`├──`) is drawn and not edited.
- **Venn diagrams** (`venn-beta`) — laid out as Mermaid lays them out
  (venn.js, the same pairwise overlaps filled in): each set a circle as big
  as its size, each written overlap's label where the circles cross, text
  nodes in their area, styled fills kept. A set or overlap picked is
  relabelled or given another size; a **drag** from one set to another
  writes their union; deleting a set takes every union, text and style that
  names it.
- **Cynefin frameworks** (`cynefin-beta`) — drawn as Mermaid draws them:
  the four domains in their quarters with what is done in each, the fold,
  boundary and cliff between them, Confusion in the middle, each item a
  badge under its domain's name, transitions as curved arrows. An item is
  **dragged into another domain** to move it there in the file, renamed,
  added after with **Enter**, moved among its domain's with **Alt+↑/↓** or
  deleted; with nothing picked, the transitions are added and removed in
  the inspector.
- **Agent flows** (`agentflow`) — the flowchart grammar under its own
  header, edited as a flowchart is, with a palette of agentflow's own
  steps: tasks, tools, decisions, inputs and actions, each the shape
  agentflow gives it, and flows grouping them (written `flow … end`). A
  shape the canvas has no drawing of — a document, `@{ shape: lin-doc }` —
  is drawn as a box and written back as it was.
- **Railroad diagrams** (`railroad-beta`, and its EBNF, ABNF and PEG
  dialects) — each rule drawn as its track, laid out as Mermaid lays it
  out: terminals in rounded boxes, other rules in square ones, choices
  branching, optional parts bypassed, repetitions looping back. A
  `railroad-beta` rule picked is renamed (every `nonterminal` naming it
  with it), its definition rewritten, a rule added after it with
  **Enter**, moved with **Alt+↑/↓** or deleted; a dialect's rules are
  drawn and edited in the code.
- **Pie charts** (`pie`) — on the canvas as Mermaid draws them: a wedge per
  slice clockwise from the top in the order written, its share on it, the
  title over the pie and the legend beside it (values in it with
  `showData`). A wedge picked is renamed or given another value — the
  others follow — **Enter** adds a slice after it and **Alt+↑/↓** move it
  round the pie. With nothing picked, the slices are a table in the
  inspector as before, sortable, pasted into from a spreadsheet.
- **Quadrant charts** (`quadrantChart`) — on the canvas, every quadrant,
  label and point where Mermaid's own layout puts it. A point is
  **dragged** to where it belongs and its coordinates are rewritten as
  Mermaid's lexer takes them; picked, it is renamed or its place typed;
  **Enter** adds a point beside it. With nothing picked, the inspector
  holds the title, the axes, the quadrants' names and the plot the chart
  had before its canvas. Comments, `classDef`s and a point's styling stay
  as written.
- **XY charts** (`xychart-beta`, `xychart`) — on the canvas, laid out by
  Mermaid's own chart builder: the title, the axes with their labels, ticks
  and titles, the legend, a bar per value and each line with a point on
  every value. A bar or a point picked is given another value — typed, or
  dragged along the value axis, held inside the y range when the chart gives
  one — its category renamed, its series renamed or turned from bars to a
  line; **Enter** adds a category after it, **Alt+←/→** move it along the
  axis, **Delete** removes it with its value in every series. With nothing
  picked, the data is a table in the inspector as before: **Paste data…**
  takes a table copied from a spreadsheet or a CSV, and axis titles, the y
  range and horizontal orientation are fields below.
- **Radar charts** (`radar-beta`) — on the canvas as Mermaid draws them:
  the rings (circles, or polygons through the axes), an axis per axis
  clockwise from the top with its label, each curve through its values —
  round, or a polygon — the title over it and the legend at its top right.
  **Drag** a curve's point along its axis for another value, or pick it to
  type one or rename its axis; **Enter** adds an axis after it,
  **Alt+←/→** move it round, **Delete** removes it with its value in every
  curve. A curve is picked by its area, renamed or deleted. With nothing
  picked, the inspector has the radar and the table as before — each point
  a slider to a screen reader there, a table pasted from a spreadsheet
  replacing the values — and the scale, rings and legend below. Curves keep
  the form they were written in, values in order or keyed by axis.
- **User journeys** (`journey`) — on the canvas as Mermaid lays them out:
  the actors' legend down the left, the tasks left to right under their
  sections' bands with their actors' dots on them, a dashed line down from
  each to its face — higher the better it went — and the arrow of time. A
  **face dragged** up or down scores its task; a **task dragged** to another
  place in the journey moves there, into that place's section. A task
  picked is renamed, scored or given its actors; **Enter** adds a task after
  it, **Alt+←/→** move it in its section, **Delete** removes it. A section
  is renamed, given a task, or deleted with its tasks. With nothing picked,
  the inspector has the sections and tasks with Mermaid's five faces as
  before, and every actor with the way the journey went for them.
- **Packet diagrams** (`packet-beta`) — on the canvas as Mermaid draws them:
  rows of 32 bits, each field a box as wide as its bits, a field that runs
  past the end of a row carried into the next, its first and last bit over
  it. A field picked is renamed or made wider or narrower, and every field
  after it is renumbered so the packet stays contiguous from bit 0, which is
  what Mermaid wants; **Enter** adds a field after it and **Alt+←/→** move it
  along the packet. With nothing picked, the inspector lists the fields as
  before, with what Mermaid would refuse named and a button to close the
  gaps.
- **Treemaps** (`treemap-beta`) — on the canvas, laid out as Mermaid lays
  them out (d3's squarified treemap, the same room for a section's header
  and round what it holds): each section a box with its name and total,
  each leaf as big as its value. A part picked is renamed or given another
  value; **Tab** adds a part inside it, **Enter** one after it, **Alt+↑/↓**
  move it past its sibling, and deleting a section takes what it holds.
  With nothing picked, the outline the treemap had before its canvas is in
  the inspector, with its problems named and fixed, and its styles.

The palette, inspector, and "New…" menu adapt to the active diagram kind.
Plus: **undo/redo** (Ctrl+Z/Y — the code being the source of truth makes
history a stack of snapshots), **cut/copy/paste** (Ctrl+X/C/V, id-remapped, edges
included — a copy is also a picture for a slide and Mermaid for an editor,
and a picture pasted onto a flowchart becomes an image node), **resizing** with drag handles or typed width and height,
snap-to-grid, **alignment guides** while dragging, double-click any node or
edge to rename it, drag-and-drop, **the next node on the fly** (let a line go over
the empty canvas, press the + beside a picked node, or Alt+Shift+arrow), the
**code and the canvas pointing at each other** (what is picked is marked in the
code, a click on a line of it picks what it says), direction switch, ELK auto-layout,
`.mmd` open/save, **PNG/SVG/PDF export** of the canvas, or an
**editable PowerPoint or draw.io file**, or one that moves (**GIF, SVG, MP4**) — to a file, or
straight to the clipboard to paste into a document — **printing** on one page
(Ctrl+P), a **full-screen presentation** of the open tabs that can bring in a
flowchart step by step (Ctrl+Alt+Enter), copy code, localStorage
autosave, live Mermaid preview tab.

The source panel behaves like an editor: **drag its edge** to give the code
more room (or the canvas more, and the width is remembered), **Ctrl+=** and
**Ctrl+-** set the type size — Ctrl+wheel and the A−/A+ buttons do the same,
and Ctrl+0 goes back — and **Shift+Alt+F** formats the document, which
re-indents blocks and tidies blank lines without touching what any line says.
The `%% graph:…` comments the app writes for itself start **folded** into a
single line naming what they hold; they are still in the file, and one click
opens them.

The PDF is a single page, either cut to the diagram or centred on A4 or
Letter, turned landscape when the diagram is wider than it is tall. It
carries the diagram as a losslessly compressed image at the chosen quality
rather than as vector paths — 3× is 288 dpi, which prints cleanly, and SVG
remains the export for artwork that has to scale without limit.

**PowerPoint** and **draw.io** files hold shapes and connectors, not a picture
of them. A node is one shape with its words in it, a connector is tied to the
two it joins and follows when one is moved, a container in draw.io takes along
what is inside, and an icon stays a drawing. Every family is exported, from the
same drawing as the SVG: what neither program has a shape for, such as the slice
of a pie, is drawn point by point and can still be recoloured. PowerPoint has no
elbow connector with round corners, so there they are square; and it has three
arrowheads, so a diamond or a crow's foot is a small shape beside the line.

The **animated** exports build the drawing up a step at a time — by the steps of
the presentation where its links have any, else along the links, a sequence
message by message — or show all of it with its links running. The SVG plays by
itself with no script in it, in a README or a page, and stands still for readers
who asked for less motion; the GIF goes wherever a picture does; the MP4 is made
by the browser's own encoder, so it is offered where there is one. All of it
happens on your computer, like the other exports.

## For reviewers and buyers

Archyne is local-first by construction: no backend, no accounts, no
telemetry, and nothing it needs to fetch — Mermaid's renderers and the icon
collections all ship in the build. Your diagrams never leave the machine.

One request can go out, and only when you ask for it by name: importing an
icon from a link you pasted. `connect-src` in the Content Security Policy
names the five hosts that makes possible and nothing else — never
`*` — and a test fails if that list and the code disagree.

| Document                                         | What it covers                                                               |
| ------------------------------------------------ | ---------------------------------------------------------------------------- |
| [Security policy](SECURITY.md)                   | The threat model, what is in scope for a report, and how to report privately |
| [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) | Dependency licences; `npm run sbom` emits a CycloneDX SBOM                   |
| [NOTICE](NOTICE)                                 | The one bundled thing that is not MIT: Microsoft's Azure icons               |
| [Code signing policy](CODE_SIGNING.md)           | What is signed, who approves it, and what the app sends over the network     |
| [CHANGELOG.md](CHANGELOG.md)                     | What shipped, and what is deliberately unfinished                            |

Untrusted diagram text is held by two independent layers — Mermaid's
sanitizer and the CSP — each verified separately in a real browser on every
pull request. Accessibility is checked the same way: `axe` reports no WCAG
2.2 AA violations across seventeen interface surfaces, in both themes.

Two things stated up front rather than discovered later: the desktop
installers are **not yet code-signed** (see the
[code signing policy](CODE_SIGNING.md)), and the accessibility work is a
self-assessment rather than a signed VPAT. A fuller security architecture
note and a criterion-by-criterion conformance report exist and can be shared
on request.

## Code signing policy

Free code signing provided by [SignPath.io](https://about.signpath.io),
certificate by [SignPath Foundation](https://signpath.org). The application
is pending, so the Windows installer is still unsigned;
[CODE_SIGNING.md](CODE_SIGNING.md) has the status, what gets signed, who
approves it, and the privacy policy.

## License

[MIT](LICENSE) — for Archyne's own code. Third-party dependency licenses are
listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md); all are compatible
with MIT distribution (elkjs is EPL-2.0, consumed unmodified as a library;
the Iconify collections are CC0/MIT/Apache-2.0, and Font Awesome's free icons
CC-BY-4.0, with depicted logos remaining their owners' trademarks). The full breakdown is also available in-app, under
**About Archyne** in the ⋯ menu.

**One bundled thing is not MIT.** The 636 Azure architecture icons in
`src/icons-azure.generated.json` are Microsoft's, shipped under
[their terms](https://learn.microsoft.com/azure/architecture/icons/), which
permit use in architectural diagrams, training materials and documentation.
Archyne's MIT grant does not extend to them. [`NOTICE`](NOTICE) states the
terms in full — read it before redistributing a build.

## Trademarks

Archyne is an independent project. It is **not affiliated with, endorsed by,
or sponsored by** Mermaid, Mermaid Chart, or Microsoft. Microsoft, Azure and
the Azure icons are trademarks of the Microsoft group of companies, used here
only to identify the icons they publish.

"Mermaid" is a trademark of its respective owner. It appears here and in the
interface only to describe the file format Archyne reads and writes — the
kind of use that identifies compatibility, not origin. The Mermaid library
itself is used under its [MIT licence](https://github.com/mermaid-js/mermaid),
which grants rights over the code and none over the name.

Vendor logos in the bundled icon collections likewise remain trademarks of
their respective owners.
