# Changelog

All notable changes to this project are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Versioning policy

From 2.0.0 Archyne follows semantic versioning. The alpha line ended there:
the releases before it carry an `-alpha.N` suffix, and the public surface
could still change between their minor versions. These count as the public
API:

- the **`.mmd` file format contract** — in particular the `%% graph:positions`
  and `%% graph:waypoints` comments, which must always leave the file valid
  Mermaid
- the **embed `postMessage` protocol** (`src/embed.ts`)
- the **MCP tool names and their schemas** (`mcp/server.ts`)
- the **`archyne-render` entry points** and the options they take, whose version
  is the same as this one

Breaking any of those requires a major version. The React component structure,
CSS class names and internal store shape are _not_ public API.

## [Unreleased]

### Added

- **The page says when the browser is not storing your work**, because its storage is
  full or blocked, for as long as that is so, with a button to save it to a file. It
  asks before it is closed, and stores the work by itself once there is room. Until now
  nothing was said, and a reload brought back the diagram as it was before.
- **Room for diagrams with pictures in them.** Diagrams are kept in the browser's database
  (IndexedDB) rather than in `localStorage`, which had a few megabytes for all of them.
  Those you have are moved at the next start, and taken out of the old place once they
  have been read back from the new one. Nothing is sent anywhere, as before.
- **A diagram keeps its file when the app is started again.** The one that was open had
  lost it: on the desktop Ctrl+S asked where to save, and a change to the file was not
  noticed. A file whose writing takes a moment stays with its diagram, too, when another
  is opened meanwhile.
- **Large diagrams move twice as fast.** Moving a box lays out only the connections it
  changes, and only those are drawn again: with 300 boxes a step takes 94 ms, from 179.
- **Tabs of the browser follow each other.** What is drawn in one shows in the others that
  have the same diagram open, where Ctrl+Z takes it back, and so do the diagrams made,
  renamed, moved and deleted.

### Fixed

- A diagram made in one tab no longer drops out of the list when another tab, opened
  before it was made, writes. Diagrams already lost that way are put back in the list at
  the next start.
- Two tabs changing the same diagram no longer write over each other: if one had not seen
  the other's change, what it has becomes a copy.
- A share link opened in a second tab no longer takes the place of the one still open in
  the first.

## [2.8.0] — 2026-12-31

### Added

- An entity's own name can be changed from its form, in every relationship,
  group, class and style that says it, with the rest of the file left as it was
  written. The field that was called "Name" is "Alias" now, which is what it
  changes: the text the entity is shown under (#235). Classes, participants,
  and the actors and use cases of a use case diagram have the same two fields.

### Changed

- The two sides of a relationship between entities are called by both names in
  its form, `ENTITY1 (A) side`, where an entity has an alias (#235).
- A name that cannot be given is said under its field, and stays there to be put
  right: a requirement's, a git branch's and a block's were put back, or left
  looking changed, without a word. So is a second pie slice, sankey node, Wardley
  component, git commit or gantt task by the name of another, which Mermaid drew
  as one, or not at all.

### Fixed

- A gantt chart that went over the end of October stopped the page, wherever the
  clocks go back that night.
- A gantt task's new id is followed by the tasks that start after it, and a task
  given its first one keeps the day it starts on.
- An entity whose name begins with a digit, or is a word of the syntax such as
  `end` or `class`, is written in quotes, without which Mermaid does not read
  the file.

## [2.7.0] — 2026-12-31

### Added

- **The code and the inspector share the side panel as you like.** Drag the line
  between them, or move it with the arrow keys, to give either more height; a
  double-click puts it back. The choice is remembered (#230).

### Fixed

- Moving the side panel's divider with the arrow keys no longer moves the selected node
  as well.

## [2.6.1] — 2026-12-30

### Fixed

- Mind maps, git graphs, event models, Wardley maps, and Sankey, use case and Venn
  diagrams kept the page at full work with nobody touching it: they were measured and
  drawn again without end, and everything done on them was slow.

## [2.6.0] — 2026-12-30

### Added

- **The next node on the fly.** Let a new line go over the empty canvas and a
  node is there, joined and ready to be named. A picked node has a **+** on each
  side that does the same, and so do Alt+Shift with an arrow key and **Add the
  next node** in its menu. What comes is what follows in that family: a step
  after a step, a state after a state, a table, a class, a service. A line let go
  inside a group puts it in there, and one undo takes it all back.
- **The code and the canvas point at each other.** What is picked on the canvas
  is marked in the code, which scrolls to it; a click on a line of the code picks
  its node or its link, in every family.
- **Exports that move.** Export has an animated **GIF**, an **SVG** that plays by
  itself and a **video** (MP4). The drawing is built up a step at a time, by the
  steps of the presentation or else along its links, a sequence message by
  message; or it is all there with its links running. The SVG stands still for
  readers who asked for less motion.
- **Tidy up.** Next to Auto-layout, and on a right click on the canvas: it lines up
  what is almost in line, moves apart what overlaps and makes room in the groups,
  and leaves the rest of a drawing laid out by hand where it is.
- **Import from D2.** A `.d2` file becomes a flowchart, a sequence, an ER or a class
  diagram, whichever it is, with its containers, looks and links. Variables,
  classes and globs are followed, and each layer, scenario or step is a page.
- **Import from Structurizr.** Each view of a `.dsl` workspace becomes a C4 diagram,
  holding what Structurizr puts in it. A dynamic view can be a sequence diagram.
- **Themes for the diagram.** The inspector has Mermaid's themes, for the canvas and
  every export: default, dark, neutral, forest, base and redux. Every kind of diagram
  takes their colours, slices, bars and branches too. **Hand-drawn** draws its borders
  and lines as by hand, and writes by hand too, in any theme. They are kept in the file as
  Mermaid's `theme` and `look`, so a file that already said one is now drawn in it.
  **Diagram style**, in the **⋯** menu, is the look of every diagram without its own.
  The preview of a file with a dark theme stands on a dark page.
- **A colour for one part.** Pick a pie's slice, a curve of a radar chart, a series of an
  XY chart, a quadrant's point or a Venn diagram's set, and the inspector has its
  **Colour**; so do a treemap's sections and leaves, a journey's and a timeline's
  sections, a Sankey diagram's nodes and a mind map's branches. The tables of values,
  with nothing picked, have it beside each row. It is kept in the file
  where Mermaid has it, so Mermaid draws it too, and goes along with its part when that
  is moved or another is deleted.
- **Two versions side by side.** In the version history, **Compared with** takes
  another version as well as what is on screen, and the dialog says when a version
  is kept.

### Fixed

- The version history shows an older version of another kind as it was drawn, in
  place of a line that called it text. An imported diagram is kept as it came: its
  history began with the diagram that was there before it.
- Export pressed right after a change of format or colours saved the picture as it
  was before the change, under the name of the new format.
- A label stays by its connection. Between two boxes too close for it, it went to the
  nearest clear space, which could be next to another box. Auto-layout now makes the
  room, and with none to be had the label keeps beside its own line. Nor does it
  cover the name of a group any more. Two connections side by side have each their
  label on their own line, where one used to push the other's off.
- Fitting the drawing in the window leaves room for its title, which could be cut off
  at the top.
- The steps of a C4 dynamic diagram have their numbers on the canvas and in its
  exports, as in Mermaid.
- In the import preview, another page of a file is read as what it is, no longer as
  the kind of diagram of the page before it.
- In a git graph, the commits after a `branch` go on that branch, as in Mermaid, with no
  `checkout` needed: they were drawn on the one before it. Ten branches or more are in
  the order they were made.
- A journey with settings above it, a theme for one, can be edited on the canvas: its
  settings were taken for tasks. Tasks before any section have the first one's colour,
  as in Mermaid.

### Changed

- What reads the files of other programs is no longer part of the first load.
- The colours a file already gives its parts, or the classes of a treemap, are drawn on
  the canvas and in the exports, where they were Mermaid's alone. The periods of a
  timeline with no sections have each its own colour, as in Mermaid.

## [2.5.0] — 2026-12-28

### Added

- **The title, moved and dressed.** Click the title over a drawing to pick it:
  the inspector has its text, colour, size and font, bold and italic. Drag it
  anywhere, or use the arrow keys; a double click puts it back over the middle.
  Every export has it as the canvas does, PowerPoint and draw.io included. Mermaid
  has no word for any of this, so it is kept in a `%% graph:title` comment, and
  the title is drawn as usual everywhere else. A chart that draws its title among
  its own shapes, such as a pie or a Gantt chart, keeps it as it is. (#207)
- **Fonts.** The inspector has a font for the whole diagram, for the nodes picked
  and for the title: fourteen that most computers have, or any other by its name.
  The diagram's is Mermaid's own `fontFamily` and a node's is `font-family` in its
  `style`, so Mermaid draws them too, and files that already say either are now
  drawn in it on the canvas and in every export, their boxes made for it. An SVG,
  PowerPoint or draw.io file names the font and does not hold it: whoever opens
  it needs it installed. (#207)
- A diagram without a title can be given one: **Add a title**, on a right click on
  the empty canvas and among the commands (Ctrl+K), or the field in the inspector
  with nothing picked. Before, only a C4 diagram and a timeline had the field.
- `archyne-render`: `heading` takes the title's look as well as its text, and
  `fontFamily` what the diagram is written in. `render` reads both from the file.

### Fixed

- The whole page no longer scrolls when a side panel is longer than the window:
  the shapes with **More shapes** open, or the table of a long journey, packet or
  radar chart. Only the panel does.
- A class given a **Size** in the inspector and no colour was saved to a file that
  did not open again: Mermaid's class diagrams refuse `font-size` as the first
  thing in a `style`. Something they take now goes before it.

## [2.4.0] — 2026-12-28

### Changed

- **Mermaid 13.** The preview, and an export drawn by Mermaid, have its new look:
  the colours, the rounded links, the labels as real text. A file that asks for
  the old one says `theme: classic` or `theme: classic-dark`. The canvas draws
  as it did, and `archyne-render` still takes Mermaid 11 and 12 as well.
- A `\n` written in a label breaks the line on the canvas and in the exports, in
  every family, as it does in Mermaid 13.
- A label in braces, `a@{ label: "**x**" }`, is bold only with
  `labelType: markdown`, or in backticks: Mermaid 13 no longer takes it for
  markdown by itself. Archyne writes `labelType`, which 11 and 12 read too.
- A formula Mermaid cannot read no longer costs the whole preview: the diagram is
  drawn with the formula as it is written, and what is wrong is said under it.

### Fixed

- A state edited in a composite state with several regions is written in its own
  region. In the last one, where it went, Mermaid 13 moves the state there.
- A label of several lines on a link is centred on the canvas, as it is in the
  exports.

## [2.3.0] — 2026-12-27

### Added

- **The look of a link.** A flowchart's links have a colour, a text colour, a
  width and an animation in the inspector, written as Mermaid's own `linkStyle`
  and `e1@{ animation: slow }`. What a file already says of its links —
  `linkStyle`, `linkStyle default`, a class on a named link — is drawn on the
  canvas and in the exports, arrowheads included. Before, it was kept in the file
  and not shown. The same goes for swimlanes and agentflows.
- **Thirty-nine more flowchart shapes.** The ones Mermaid has only by name,
  `@{ shape: doc }`: documents, cloud, delay, manual input, stored data, folder,
  person, text, braces, fork, start and stop and the rest. They are drawn on the
  canvas and in the exports, chosen in the inspector, and added from **More
  shapes** in the palette. Before, each was a plain box. Lucidchart and Visio
  drawings that use them come in with them.
- **What a label can hold.** The HTML Mermaid reads in a label is drawn as it
  asks: bold, italic, underlined and struck words, `<sub>` and `<sup>`, code,
  a colour, a highlight, a list. So are Font Awesome icons (`fa:fa-user`,
  `fab:fa-github`, by the names of versions 4 to 6) and formulas between two
  `$$`. On the canvas and in every export, as shapes and text and not as HTML,
  so a formula is there in a PNG, a PDF and Inkscape too. Before, the canvas and
  the exports showed the tags. The icons are in the preview as well, where
  Mermaid left a gap. A sequence diagram's messages and notes take formulas.
- **A button for a label's icons.** **Insert icon…**, under the label of a node,
  a link, a subgraph or an idea, searches Font Awesome and puts the icon where
  the caret is.
- **What is wrong in a label is said.** A formula with a mistake and an icon by a
  name there is none of are marked on the canvas, with the reason under the
  pointer and, in the inspector, the likely fix a click away. The preview says
  which line stops it and why, in the interface's language.
- **`archyne-render` draws what the editor draws.** `render()` and
  `<archyne-diagram>` have the Font Awesome icons and the formulas of a label, the
  built-in icons and those a diagram carries, with nothing to set up. The
  vendors' logos are in the packs you choose, added with `registerIconPacks` as
  in Mermaid, and Azure's in `import "archyne-render/azure"`. `render()` also
  resolves to `problems`, what it could not draw, and `draw()` does the same
  for a graph already laid out.
- **What a node opens.** The address, the tooltip and the tab of a node's link are
  in the inspector, for flowcharts, swimlanes, agent flows, classes and states,
  and written as Mermaid's own `click a href "https://…" "tip" _blank`. A node
  that has one is marked on the canvas, and the mark opens it. The link is in the
  exported SVG and in what `archyne-render` draws; an address that would run a
  script is left out, as in Mermaid. Before, the line was kept in the file and
  nothing else came of it.
- **Cut.** Ctrl+X, and **Cut** in the menu of the right button, take the selection
  away and keep it to paste. In a diagram that could not take it back, a pie or a
  Gantt chart, nothing is cut and a message says so.
- **To the front, to the back.** In the menu of the right button and the command
  palette, for the diagrams whose nodes are placed by hand. A container stays under
  what is not one.
- **Lock.** A locked node is not dragged, nudged, resized or deleted, and
  Auto-layout arranges the others round it. In the same menu, and in the inspector.
  Both are kept in the `%% graph:nodes` comment, so the diagram's text is the same
  for every other tool.
- **Print.** Ctrl+P, and **Print…** in the toolbar's menu and the command palette,
  print the diagram by itself on one page, turned the way the drawing is wider, in
  the light colours. Before, the browser printed the window, panels and all.
- **Copying takes what is inside.** A group is copied with its nodes, a mindmap's
  idea with its branch, a kanban column with its cards, a sequence's participants
  with their notes. Before, a group was left out and a column came back empty. The
  classes come along to a diagram that has not got them, and a branch is pasted
  under the idea that is selected.
- **`npx archyne mcp`**, the MCP server in the npm package. An agent gets it with
  `claude mcp add archyne -- npx -y archyne mcp`; before, it took a clone of the
  repository.
- **An agent sees the diagram and edits part of it.** Two tools more in the MCP
  server: `draw_diagram` returns a PNG, and `edit_diagram` renames, moves, removes,
  adds or replaces, touching only the lines it is about. Before, an agent wrote
  the whole file again and could not look at the result.
- **Export to PowerPoint and draw.io**, as shapes and connectors to go on editing,
  not as a picture. A node is one shape with its words in it, and a connector
  follows the shapes it is tied to. Every diagram family is exported, icons
  included, on a white, a dark or a transparent ground. **Export all diagrams**
  writes a slide, or a page, to each tab; and an agent gets the same files from
  `draw_diagram`, with `save_as`.
- **A flowchart node that is an icon is drawn as one.** What Mermaid writes as
  `a@{ icon: "logos:aws", form: "circle" }`, and what **Generate** answers with,
  has its icon on the canvas and in every export, and its icon, size, look and
  name's place in the inspector. Before, it was a plain box with the name in it.
- **Present.** Ctrl+Alt+Enter, and **Present** in the toolbar's menu and the
  command palette, show the diagrams over the whole screen, a slide to each tab.
  A flowchart can be told a step at a time: a link given a **step** in the
  inspector appears at that step with what it leads to. It is written as Mermaid's
  own `e1@{ step: 2 }`.
- **The diagram's title.** The `title:` of the front matter, and a sequence's or a
  C4 diagram's own, is over the drawing on the canvas and in every export. Before,
  only the families with a title among their shapes showed one. (#201)
- **What an attribute is for.** The comments of an ER diagram's attributes are a
  column of the table, in italics, on the canvas and in the exports. (#201)
- Shapes imported from draw.io, Graphviz and Excalidraw keep their link.
- Characters said by name in a label, `#infin;` or `&rarr;`, are drawn.

### Changed

- `npx archyne` installs Archyne and nothing else: 100 MB instead of 800. The
  libraries it uses were in it already, and npm fetched them all a second time.
  What it carries is listed in the package's `sbom.json`.
- The desktop app takes 420 MB on Windows once installed, and took 1130, for the
  same reason. The installers are smaller on every system.

### Fixed

- The cardinalities of a class diagram, `"1" --> "0..*"`, were read and not drawn.
  They are at the ends of the relation, on the canvas and in the exports. (#193)
- A connection's label that reaches past the last box is whole in the exports. It
  was cut at the edge of the picture.
- The list of keyboard shortcuts, when it is longer than the window, is scrolled
  with the arrow keys. It took a mouse.
- A diagram an agent wrote again kept its layout and lost the look of its nodes and
  links, and the icons imported into it.
- The words of a C4 diagram, in an SVG opened outside a browser, were dark on
  dark.
- A node copied from inside a group was pasted far from where it stood, and
  pasting twice put the second copy over the first.
- Nodes pasted into another kind of diagram were written nowhere, and left their
  positions in its file. The paste is now refused, with the reason.
- A selected node is drawn where it is in the order. It jumped over the others, so
  that picking a background hid what stood on it.
- Deleting a sequence's participant brings it back no more, by way of a note
  that was still over it.
- A link in the preview and in the viewer can be clicked. It opens in a new tab,
  and never in place of the editor or of the embedded diagram.
- A file with statements on the header's own line, `graph TD; a --> b`, could
  have them written a second time by an edit on the canvas.
- `@{ shape: database }`, `diam`, `hex` and the other names Mermaid has for the
  shapes with brackets were drawn as plain boxes.
- Choosing another shape for a node written `A:::hot@{ … }` no longer leaves a
  line Mermaid cannot read.
- A flowchart link that ends in a circle or a cross (`A --o B`, `A --x B`) is
  drawn with one. The canvas and the exports drew an arrowhead.
- A mindmap's idea, a class and a state are as big as the label they show, and
  not as the tags it is written with.
- A link pasted from a named one gets a name of its own, instead of one that two
  links in the file then shared.
- **Generate** with a local server: typing another address while the first was
  still answering could bring back the first one's models, Ollama's as a rule,
  under the new address.

### Security

- The desktop app opens only web and mail addresses in other programs. A link
  in somebody else's diagram could ask it for a file on the computer or for an
  installed program.
- semver 7.8.6, which closes a moderate advisory (GHSA-rfgr-cjwv-66j6) in
  packages that Generate's local models bring along. The tools that build the
  installers and the VS Code extension are updated too: tar 8, minimatch 11
  and vsce 4 close 28 more, none of them in what is shipped.

## [2.2.0] — 2026-12-26

### Changed

- **An edit on the canvas changes only the lines it is about.** Renaming a node
  in `A[One] --> B[Two] --> C` used to write the whole file again, in
  Archyne's order, quoting and indentation. In the same thirteen families the
  edit now goes into the text as it was written: a label where it stands, a
  chain cut where a link was removed, `linkStyle` numbers moved along. Moving a
  node into or out of a group, and the few edits it is not sure of, still write
  the file whole.

### Fixed

- **An edit on the canvas no longer drops what the canvas cannot show.**
  Renaming one box in a flowchart, swimlane, agent flow, state, ER, class,
  sequence, architecture, C4, requirement, mindmap, timeline or kanban diagram
  wrote the whole file again from the drawing, and everything the drawing had
  no word for went: every `%%` comment below the header, `click`,
  `linkStyle`, a state diagram's notes, C4's `UpdateRelStyle`. Those lines
  are now carried over beside the line they stood by, and go only with the
  box they are about.
- **More of Mermaid survives in the statements themselves**: link ids, lengths
  and `e1@{ … }` metadata, classes on edges and subgraphs, icon forms;
  participant types, `box`, `create`/`destroy`, `title`, `autonumber`'s
  numbers, two-way and half arrows; concurrent regions and styles in state
  diagrams; ER subgraphs and styles; class styles, lollipop interfaces and
  names in backticks; C4 technologies, sprites, tags and links; an
  architecture service's icon text.
- A `par_over` block came back as a file Mermaid could not read.
- A flowchart's invisible link (`A ~~~ B`) came back as a visible one. It
  shows as a faint dotted line on the canvas, is left out of exports, and is
  one of the line styles in the inspector.
- A class diagram with a lollipop interface (`bar ()-- A`) opened as an
  empty canvas, and a plain association (`A -- B`) was exported with an
  arrowhead.
- A namespace or a C4 boundary with nothing in it was saved as a file that
  Mermaid, and so Archyne, could not open again. It is left out until something
  is in it.
- Diagrams with more than 500 connections open; the limit is now 5 000.
- State, ER and class diagrams draw the colours of their `classDef`s on the
  canvas and in canvas exports.

## [2.1.0] — 2026-12-26

### Added

- **Hide the side panels** (#176). Two buttons in the toolbar put the shapes
  panel and the code panel away and bring them back, each on its own, so the
  canvas can have the whole window; the command palette has them too, and the
  choice is remembered. Asking for something that lives in a hidden panel —
  **Rename** on a node, **Generate** — brings the panel back.

### Changed

- **PNG and PDF exports are drawn, not captured.** The canvas's PNG and PDF
  now come from the renderer the SVG export and the clipboard already used,
  so every format of a diagram is the same picture. On a **light**
  background it is drawn in the light palette; with the app in its dark
  theme it used to be dark boxes on white, with captions too pale to read.
  `html-to-image` is gone, and with it the `data:` fonts the Content
  Security Policy allowed.

### Fixed

- **SVG export and copied pictures** now show what the canvas shows, as do the
  embedded viewer, the extensions and `archyne-render`, which draw the same
  way: a sequence diagram's notes and `alt` / `loop` blocks, which an export
  left out; connections inside a coloured container, which its fill covered;
  the icons of an architecture diagram on a dark ground, which were black;
  thick links; the grey of a C4 element outside the system; an entity's
  columns and a table's title band; a container's icon and tint; where
  `text-align` and `vertical-align` put a label; and the last word of a
  class or requirement row, which could drop under its box.
- **VS Code** — “Open on canvas” now appears above Mermaid blocks in Markdown
  files with Windows line endings (#169).

## [2.0.1] — 2026-12-24

### Changed

- **React Flow 13**, the canvas's engine (from 12). It hands changes over as
  changesets; the store keeps taking arrays, so nothing that edits the
  diagram changed. Kept as 12 had them: edges stay under the boxes when one
  is picked (13 lifts them above, over the labels they join), the cursors
  on the empty canvas, and the fit — 13's default 5% is per side, the same
  room as 12's 0.1; the read-only preview's 0.06 is now "3%". React Flow 13
  is published compiled by the React Compiler, which made the first download
  25 KB larger (325 KB, over the 310 KB budget); it is built from the
  TypeScript sources the package ships instead, as 12 was, and the first
  download stays at 302 KB.

### Security

- hono 4.13.28, which closes a low advisory (GHSA-fchq-xxfc-3c5m) in a
  dependency of the MCP server.

## [2.0.0] — 2026-12-24

The first release off the alpha line. Every Mermaid family Archyne edits —
thirty-two — is edited on the canvas, the ones that were forms beside
Mermaid's drawing included; diagrams travel as links, embed read-only in
any page, keep a version history, and are edited inside Obsidian as well as
VS Code.

### Added

- **An Obsidian plugin** (`extensions/obsidian`). A ` ```mermaid ` block in a
  note opens on the canvas beside the note — from the command palette with
  the cursor in it, from the editor's context menu, or from an **Edit on
  canvas** button on the block in reading view — and every edit is written
  back into that block alone, through the note's editor when it is open (one
  step of its undo), the prose round it untouched; typing in the note
  reaches the canvas. A `.mmd` or `.mermaid` file in the vault opens straight
  on the canvas, Obsidian keeping the file. **New Mermaid diagram** makes a
  `.mmd`, **Insert a Mermaid diagram** a block at the cursor. The canvas
  follows Obsidian's light and dark themes. It is the same editor build as
  everywhere else, shown as an iframe's `srcdoc` because Obsidian serves a
  plugin's files only to its own origin, with stylesheets taken in as
  `<style>` because Obsidian's policy refuses them as links; tested in a real
  Obsidian with a profile and vault of its own (`tests/e2e-obsidian.mts`).
  Installed as the three files the community list hands out: `main.js`
  carries the editor, gzipped (about 16 MB, as the Excalidraw plugin carries
  its own), and unpacks it into the plugin's folder the first time a canvas
  opens — once per version, behind a `.gitignore` for vaults kept in git.
  Not in Community plugins yet: built and copied into a vault by hand.
- **Embed protocol:** a `theme` message (`"light"` or `"dark"`) for hosts
  with a theme switch of their own, applied for the session and not saved as
  the person's choice; and `peer=parent` with `file=host` for an app that
  ships Archyne as its own files, honoured only off HTTP.
- **Copy share link** (⋯ menu and command palette). The diagram — layout
  included — travels compressed in the link's fragment, the part after `#`,
  which browsers never send to a server: opening the link uploads nothing,
  and whoever hosts the page never sees the diagram. From `npx archyne`, the
  desktop app or VS Code the link points at the public demo; from a
  self-hosted copy it points at that copy. The format is Mermaid Live's own
  `#pako:`, so a link from either opens in the other, and a link too long
  for chat apps says so when copied.

- **Archyne works offline, and installs as an app.** After one visit to the
  web version the editor opens and draws with no network — every family, with
  auto-layout. Only the app itself is fetched ahead (about 8 MB); the vendor
  icon packs and the local model's runtime, ~50 MB between them, are kept the
  first time they are used rather than downloaded by everyone. The browser's
  install button, or **⋯ → Install as an app**, puts it on the desktop and in
  the Start menu or Dock; installed, it opens `.mmd` files from the file
  manager, and **Save writes back to that file**. Updates arrive on the next
  reload. Only the https web version does this: `npx archyne`, the desktop
  app and VS Code already run from your own disk.

- **Embed a diagram, read-only, in any web page.** **Copy embed code** (⋯ menu
  and command palette) gives an `<iframe>` on a new viewer page, `view.html`,
  which loads the renderer and none of the editor — 147 KB gzipped to start,
  against the editor's 470. It draws the diagram as the SVG export does,
  vendor icons included, with zoom and pan, and through Mermaid for families
  Archyne has no drawing for. The diagram travels in the fragment, as a share
  link's does; the viewer stores nothing, and its Content Security Policy
  allows no connection beyond its own origin. `?theme=`, `&bg=transparent`
  and `&edit=0` adjust it, and **Edit in Archyne** opens the same diagram in
  the editor.

- **`<archyne-diagram>`, a web component in `archyne-render`.**
  `import "archyne-render/element"`, then write a diagram between
  `<archyne-diagram>` tags or point its `src` at a `.mmd` file — for docs
  sites (VitePress, Docusaurus, Astro) and plain HTML. It draws real SVG into
  a shadow root, not an iframe: it scales with the text around it, prints,
  and the page's CSS cannot restyle it. `theme` follows the reader's setting
  unless set; families Archyne has no drawing for are drawn by Mermaid at
  `securityLevel: "strict"`; the picture is named for screen readers by its
  `aria-label` or the diagram's title; `archyne-render` and `archyne-error`
  events report the outcome. The package README's recipe for it is run
  against the packed tarball in CI, like the others.

- **Version history, with a visual diff.** **⋯ → Version history…** keeps every
  document's earlier versions in the browser (IndexedDB), on their own: when
  a diagram is opened or saved, every few minutes while you edit, when an
  agent or a teammate changes the file on disk (both sides), and before
  Generate, Reload from disk or a restore replace the drawing. Name a version
  to keep it for good; unnamed points are thinned to the newest sixty per
  document. The dialog lists them beside a comparison of the one picked
  (at first, the newest that differs) with the canvas, drawn as **one
  picture**: added in green, removed put back faded and dashed in red,
  changed in amber, moved in blue, connections included, with the counts in
  words. The Mermaid text line by line is one click away. The comparison is by element, not by line:
  reordering the file or switching the direction is not reported as an
  edit, and moves are only reported where both versions were placed by hand.
  **Restore** is an ordinary edit, so Ctrl+Z takes it back, and what was on
  screen is kept first. Not when embedded, where the host owns the history.
- The SVG the renderer writes marks each node and connection with
  `data-id`, the id it has in the Mermaid source — what the history's
  picture colours, and a handle for anyone scripting an embedded diagram.

- **Import every diagram in a Markdown file, and export them all as one.**
  Import now reads `.md`, `.markdown` and `.mdx`: each Mermaid fence —
  backtick or tilde, indented in a list, or Azure DevOps' `::: mermaid` —
  is offered as a page, all of them ticked, and opens in a tab named after
  the heading above it. A `.zip` of `.mmd` files opens the same way, one tab
  per file. **⋯ → Export all diagrams…** writes the whole workspace as one
  Markdown document (a heading and a fence per diagram, which GitHub, GitLab,
  Obsidian and most wikis draw as they are) or as a `.zip` of `.mmd` files;
  either imports back into the same diagrams, layout comments included. A
  Markdown file or a zip with no diagram in it says so instead of opening as
  something it is not.

- **Bold and italic labels.** In a flowchart, Ctrl+B and Ctrl+I — on the
  canvas while renaming, or in the inspector — bold and italicise the
  selection, and the label is written as a Mermaid markdown string
  (``"`**bold** _italic_`"``), which GitHub, GitLab and Mermaid itself draw
  the same way. The canvas, the SVG export and the embedded viewer draw its
  bold, italic and line breaks; label plates are measured without the
  marks. The inspector's **Formatted text** checkbox shows which a label is
  and switches it; off, the asterisks are characters again. Nodes,
  connections and subgraph titles alike; a picture's caption stays plain,
  since Mermaid takes no markdown string there.

- **Mindmaps, edited on the canvas.** `mindmap` joins the families with a
  visual editor. The tree is laid out for you — the root in the middle, its
  branches split between the two sides so neither is much taller, each in a
  colour of its own, linked by curves that thin away from the root. It grows
  from the keyboard: Tab a child, Enter a sibling, Alt+↑/↓ to reorder,
  Delete to remove a branch whole; dragging from one idea to another moves a
  branch under it, and nothing can be hung under its own descendants. The
  inspector sets the outline (all seven of Mermaid's), the icon and classes,
  and takes Ctrl+B and Ctrl+I like any label. The file keeps its style:
  quotes and ids are written only where they were or have to be, so a map
  read and written back is the same text. Its code is a chunk of its own,
  fetched the first time a mindmap opens — the first download grew by
  2.6 KB, the strings and the palette. The SVG export, the embedded viewer,
  `<archyne-diagram>` and the history's comparison draw a mindmap as the
  canvas does: outlines, links and branch colours come from one module both
  drawings use, written inline so the SVG needs no stylesheet, and a
  comparison marks each idea that was added, removed or changed.

- **Timelines, edited on the canvas.** `timeline` is the tenth family with a
  visual editor: periods on an axis with their events stacked under them,
  left to right or — with `timeline TD` — top to bottom on one straight axis,
  sections as coloured bands over their periods, the title above. Enter adds
  a period after the selected one, Tab an event in it, Alt+arrows move it
  within its section; double-click renames a period or a section, and the
  inspector sets a period's events (one per line) and its section. Deleting
  a section keeps its periods, under the section before it. A colon that
  would split an event is written `#58;` and read back as typed. Drawn by the
  renderer too — export, viewer, `<archyne-diagram>` and the history's
  comparison — from one module the canvas shares, and loaded on demand like
  the mindmap.

- **Kanban boards, edited on the canvas.** `kanban` is the eleventh family
  with a visual editor: columns side by side, cards stacked in them, each
  card with its assignee, ticket and priority, shown as a coloured edge.
  Drag a card to another column, or to another place in its own, and it
  lands where it was dropped; let it go where it was and nothing changes,
  not even the undo history. Enter adds a card after the selected one,
  Alt+arrows move it a place up or down or a column across (mirrored in a
  right-to-left page); double-click renames a card or a column, and the
  inspector sets a card's column, assignee, ticket and priority. Deleting a
  column deletes its cards; each column shows how many it holds. A board
  read and written back is the same text, bare and bracketed lines alike.
  Drawn by the renderer too, from one module the canvas shares, and loaded
  on demand like the mindmap. Auto-layout is no longer offered for mindmaps,
  timelines and boards, whose layout comes from their structure, in the
  toolbar or the command palette.

- **Gantt charts, edited as a task list.** A gantt chart stays Mermaid's
  drawing on the canvas, and the panel beside it now lists its sections and
  tasks: open a task to change its name, status, critical and milestone
  flags, id, start (a date, or `after a1` from a list of the chart's ids)
  and duration or end; add, reorder and delete tasks and sections; set the
  title and date format. The text is read as written rather than through
  Mermaid's computed dates, so only the line a change touches is rewritten —
  durations stay durations, `after` stays `after`, and comments, `excludes`
  and `click` lines are kept. **New… → Gantt chart** starts one. The editor
  loads when a gantt chart is first opened.

- **Pie charts, edited as a table.** A pie chart stays Mermaid's drawing,
  and the panel beside it lists its slices: label, value, a bar with its
  share of the whole, and the total. Slices are added, moved, deleted or
  sorted largest first; the title and `showData` are set there too, on the
  header or their own line, wherever the file had them. **Paste data…**
  takes rows from a spreadsheet or a CSV — tab, semicolon or comma
  separated, a heading row left out, decimal commas read — and replaces the
  slices with them. Only the line a change touches is rewritten; a label
  holding quotes is quoted so Mermaid still reads it, and a value is written
  as Mermaid's lexer takes it (`1e3` as `1000`). **New… → Pie chart** starts
  one; the editor loads when a pie chart is first opened.

- **Quadrant charts, edited on a plot.** A quadrant chart stays Mermaid's
  drawing, and beside it is a plot of its points: drag one to where it
  belongs and it is written at the coordinates it was let go at; click an
  empty spot to add a point there; the arrow keys nudge the focused point
  (Shift for steps of 0.1) and Delete removes it. Below the plot are the
  title, both axes, the four quadrants' names, laid out as they sit on the
  chart, and each point's name and exact coordinates. Only the line a change
  touches is rewritten, a point's class and styling kept. Mermaid's lexer is
  strict, and what it would refuse is written so it accepts it: coordinates
  kept within 0 to 1 and written `1`, not `1.0`; names, axis ends and
  quadrant names holding brackets, colons or quotes quoted. **New… →
  Quadrant chart** starts one; the editor loads when one is first opened.

- **XY charts, edited as a table.** An `xychart-beta` stays Mermaid's
  drawing, and beside it is its data as a table: a row per category on the
  x axis, a column per series, each series bars or a line, named in its
  header. Enter moves down a column and selects the cell, as a spreadsheet
  does; rows are added, moved and deleted with their values in every series;
  series are added, renamed, switched between bars and line, and removed.
  **Paste data…** takes a table copied from a spreadsheet or a CSV —
  categories in the first column, a series in each other, names in an
  optional first row, decimal commas read — and replaces the data, each
  series keeping the kind of the one it replaces. Axis titles, the x and y
  ranges and horizontal orientation are fields below. Only the lines a
  change touches are rewritten; numbers are written as Mermaid's lexer takes
  them (no exponent) and text it would misread is quoted. **New… → XY
  chart** starts one; the editor loads when one is first opened.

- **Sankey diagrams, edited as flows and nodes.** A `sankey-beta` stays
  Mermaid's drawing, and beside it are its flows — from, to and amount —
  each end offering the names already in use so a typo does not make a
  second node. Below, every node with what flows in and out, and by how
  much the two differ where they should match; renaming a node there
  rewrites every flow that names it. A flow that comes back round to where
  it started is accepted by Mermaid's parser and then refused by its
  drawing ("circular link"); the editor names the flows on the loop and
  marks them, and the warning goes when the loop does. Flows are added
  (onward from where the last one went), moved, deleted, and replaced by
  rows pasted from a spreadsheet or a CSV. Fields are written as CSV
  wants them — quoted when they hold a comma or a quote, a quote doubled.
  **New… → Sankey diagram** starts one; the editor loads when one is first
  opened.

- **Radar charts, edited on a radar.** A `radar-beta` stays Mermaid's
  drawing, and beside it is a radar of its curves: drag one of the picked
  curve's points along its axis and it is written at the value it was let
  go at, rounded to a step that suits the scale. Each point is a slider —
  the arrow keys move it a step, Shift ten, Home and End to the ends of the
  scale — so it works without a pointer and reads as one to a screen
  reader. Every value is also in a table, an axis to a row and a curve to a
  column, where axes and curves are added, renamed and removed and a table
  pasted from a spreadsheet replaces them. The scale, rings (how many;
  circles or polygons) and legend are fields below. A curve keeps the form
  it was written in, values in order or keyed by axis, and an axis or curve
  sharing a line with others keeps sharing it. Values are written as
  Mermaid's lexer takes them: no sign, no exponent. **New… → Radar chart**
  starts one; the editor loads when one is first opened.

- **User journeys, edited as their tasks and actors.** A `journey` stays
  Mermaid's drawing, and beside it are its sections and tasks. A task's
  score is picked from Mermaid's five faces, drawn as Mermaid draws them;
  they are radio buttons, so the arrow keys move along them. Its actors are
  chips, added from a field that offers the names already in the journey
  and keeps the focus for the next one. Below, every actor with the way the
  journey went for them — a line through their scores, task by task, and
  the average — and renaming one there renames them in every task. Tasks
  are added (with the actors of the one before), moved and deleted;
  sections added and deleted with their tasks. A colon typed into a task or
  section name, which Mermaid would misread or refuse, is written `∶`; an
  actor's comma, which would make two actors, a space. **New… → User
  journey** starts one; the editor loads when one is first opened.

- **Git graphs, edited as their steps.** A `gitGraph` stays Mermaid's
  drawing, and beside it are its steps — commit, branch, switch, merge,
  cherry-pick — each with the fields it takes and the branch it happens on.
  Mermaid builds the history while it parses and refuses the whole file
  over a single step git would refuse: a switch to a branch not yet made, a
  branch made twice, a merge of a branch into itself, of one that does not
  exist, of one with no commits or nothing new, a cherry-pick of a commit
  already on the branch or of one that does not exist. The editor walks the
  steps the same way and marks each such step with the reason, a total at
  the top; a repeated commit id, which Mermaid takes, is noted. **New
  branch** makes a branch and switches to it in one go; **Merge** offers
  the branch most recently made. Direction is set there too. **New… → Git
  graph** starts one; the editor loads when one is first opened.

- **Packet diagrams, edited by field width.** A `packet-beta` stays
  Mermaid's drawing, and beside it are its fields — a name and a width in
  bits each — with the bits each covers. Mermaid refuses a file whose
  fields are not end to end from bit 0, so the bit numbers are never typed:
  widen, move, add or remove a field and the fields after it written by
  their bits (`16-31`) are renumbered, those written by their width
  (`+16`) left as they are. A ruler of 32-bit rows shows where each field
  falls, as the drawing will. A file with a gap or an overlap keeps its
  editor open, marks the field with where Mermaid wants it to start, and
  **Close the gaps** lays every field end to end. **New… → Packet diagram**
  starts one; the editor loads when one is first opened.

- **Block diagrams, edited as a grid.** A `block-beta` stays Mermaid's
  drawing, and beside it is the grid it describes: blocks in the diagram's
  columns, each as wide as it spans, groups holding grids of their own,
  spaces left blank, a block arrow carried as written. A block is a button —
  picked by pointer or keyboard — and its label, shape (all fourteen of
  Mermaid's), width, id and place are fields below; blocks, spaces and
  groups are added, a new block picked so it can be named. Renaming an id
  renames it in its links and `style` lines; deleting a block or a group
  takes its links with it. Links are listed with their ends and label.
  Several items may share a line: a change rewrites the lines it touches,
  and labels are always written quoted, as Mermaid needs them. **New… →
  Block diagram** starts one; the editor loads when one is first opened.
- **Wardley maps on the canvas.** Mermaid's `wardley-beta`, drawn as Mermaid
  draws it from what Mermaid reads: evolution along the bottom through its
  stages, visibility up the side, each component a circle where its line
  puts it, anchors in bold, a pipeline's box under its square, evolve
  arrows dashed and red, inertia, sourcing, notes, annotations and
  accelerators. A component, anchor or note is dragged to where it belongs
  and its coordinates are rewritten in its line, in the style the file
  uses (`0.42` or `42.0`); a pipeline's component moves along its
  pipeline. A drag from one component to another links them; Enter adds
  what the picked one needs, below it and linked to it; the palette adds a
  component, an anchor or a note. Renaming a component renames it in every
  link, evolve and pipeline that names it, the other end of a link left as
  written; deleting one takes its links, evolve and pipeline. A link is
  picked and made dashed, given a flow and a label, or deleted. The
  renderer draws Wardley maps too.
- **Quadrant charts on the canvas.** Every quadrant, label, the border and
  every point where Mermaid's own QuadrantBuilder puts them, in each
  theme's colours, a point's class or styling colour and size kept. A
  point is dragged to where it belongs, its coordinates rewritten as
  Mermaid's lexer takes them; picked, it is renamed or its place typed;
  Enter adds a point beside it and the palette one in the middle. With
  nothing picked, the inspector holds the title, axes, quadrant names and
  plot as before, and it still opens a file Mermaid refuses. The renderer
  draws quadrant charts too.
- **Packet diagrams on the canvas.** Drawn as Mermaid draws them, from the
  rows Mermaid breaks the fields into: each field a box as wide as its
  bits, one that runs past the end of a row carried into the next, its
  first and last bit over it (from the right, with a descending bit order),
  the title under the rows. A field picked is renamed or given another
  width, the fields after it renumbered so the packet stays contiguous from
  bit 0; Enter adds a field after it, written the way it is (by its bits or
  by its width), and Alt with ← or → moves it along the packet. With
  nothing picked, the field list is in the inspector as before. The
  renderer draws packet diagrams too.
- **Treemaps on the canvas.** Laid out as Mermaid lays them out — d3's
  squarified treemap at Mermaid's size, the same room for each section's
  header and round what it holds, largest first — each section a box with
  its name and total over what it holds, each leaf as big as its value,
  its name sized to fit. A part picked is renamed or given another value;
  Tab adds a part inside it (a leaf becoming a section), Enter one after
  it, Alt with ↑ or ↓ moves it past its sibling, and a section deleted
  takes what it holds. With nothing picked, the outline is in the
  inspector as before. The renderer draws treemaps too. `d3-hierarchy`,
  already installed under Mermaid, is now a dependency of its own.
- **Tree views on the canvas.** Mermaid's `treeView-beta`, drawn as Mermaid
  draws it from the tree Mermaid builds: the root and a row per node,
  indented by depth, the lines between, descriptions in a column of their
  own, highlighted rows on a band, an icon where one is given. A node is
  renamed — its class, icon and description kept — made a folder or a file
  or described in its line; Tab adds a file inside it (making it a
  folder), Enter one after it, Alt with ↑ or ↓ moves it past its sibling,
  and a folder deleted takes what is in it. A tree written with
  box-drawing characters is drawn and not edited, Mermaid turning those
  into indents before it reads them. The renderer draws tree views too.
- **Venn diagrams on the canvas.** Mermaid's `venn-beta`, laid out as Mermaid
  lays it out — venn.js at Mermaid's size, the pairwise overlaps of a
  three-way one filled in as Mermaid fills them — each set a circle as big
  as its size in its colour (a style's fill, stroke and opacity kept), each
  written overlap's label where the circles cross, text nodes in a grid in
  their area, the title over all. A set or overlap is relabelled or given
  another size in its line; a drag from one set to another writes their
  union; deleting a set takes every union, text and style that names it.
  The renderer draws Venn diagrams too. `@upsetjs/venn.js`, already
  installed under Mermaid, is a dependency of its own now.
- **Cynefin frameworks on the canvas.** Mermaid's `cynefin-beta`, drawn as
  Mermaid draws it: the four domains in their quarters with what is done
  in each, the wavy fold and boundary and the cliff (waving the same way
  every time, where Mermaid's change with each render), Confusion in the
  middle with its first three items and a count of the rest, each item a
  badge under its domain's name, transitions as curved arrows with their
  labels. An item is dragged into another domain and moves there in the
  file (a block written for a domain that had none), renamed, added after
  with Enter, moved among its domain's with Alt and ↑ or ↓, or deleted.
  With nothing picked, the inspector lists the transitions, each removed
  with a click, and adds one from a domain to another. The renderer draws
  Cynefin frameworks too, and the formatter leaves their indentation
  alone.
- **Agent flows on the canvas.** Mermaid's `agentflow`, the flowchart grammar
  under its own header, edited as a flowchart is — nodes dragged and
  connected, labels, styles, the positions comment — with a palette of
  agentflow's own steps (task, tool, decision, input, action), each the
  shape agentflow gives it, and its groups written `flow … end`, as
  agentflow wants them, never `subgraph`. Flowcharts gain from it too: a
  node written with a shape the canvas has no drawing of
  (`@{ shape: lin-doc }`) used to come back a plain box on the next save;
  it is drawn as a box and written back as it was while it stays one.
- **Railroad diagrams on the canvas.** Mermaid's `railroad-beta` and its
  EBNF, ABNF and PEG dialects, each rule drawn as its track, laid out as
  Mermaid's railroad renderer lays it out: the rule's name and markers,
  terminals in rounded boxes, other rules in square ones, specials between
  question marks, choices branching and joining on arcs, optional parts
  with a bypass over them, repetitions with a loop under them. A
  `railroad-beta` rule is renamed — every `nonterminal` naming it renamed
  with it — its definition rewritten in the inspector, a rule added after
  it with Enter, moved with Alt and ↑ or ↓, or deleted, in its own text,
  comments kept; a dialect's rules are drawn and edited in the code. The
  renderer draws railroad diagrams too.
- **Pie charts on the canvas.** Drawn as Mermaid draws them: a 450-square
  pie, a wedge per slice clockwise from the top in the order written (one
  under 1% kept out of the pie and in the legend), its share on it, a ring
  round them, the title over the pie and the legend to its right, with
  values when the chart says `showData`, a donut's hole when its config
  gives one. A wedge — the only part of its slice's box that takes a click,
  so every slice can be picked — is renamed or given another value in its
  line, a slice added after it with Enter, moved round the pie with Alt
  and ↑ or ↓, or deleted. With nothing picked, the slices' table is in the
  inspector as before. The renderer draws pie charts too.
- **XY charts on the canvas.** Laid out by Mermaid's own chart builder —
  the title, the axes with their labels, ticks and titles, the legend, a
  bar per value and each line — so the canvas and Mermaid's drawing agree.
  A bar, or a point on a line, is picked and given another value: typed, or
  dragged along the value axis, rounded as finely as the values written and
  held inside the y range when the chart gives one. Its category is renamed
  in the x axis, its series renamed or turned from bars to a line; Enter
  adds a category after it, Alt and ← or → move it along the axis, Delete
  removes it with its value in every series. Horizontal charts too. With
  nothing picked, the data's table is in the inspector as before. The
  renderer draws XY charts too.
- **Radar charts on the canvas.** Drawn as Mermaid draws them: a 600-square
  chart, its rings — circles, or polygons through the axes — an axis per
  axis clockwise from the top with its label just past the end, each curve
  through its values as Mermaid's closed round curve or a polygon, the
  title over it and the legend at its top right. Each value is a point on
  its axis, dragged along it for another value — rounded as finely as the
  curve's values, held inside the scale when the chart sets a `max` — or
  picked to type one or rename its axis; Enter adds an axis after it, Alt
  and ← or → move it round, Delete removes it with its value in every
  curve. A curve is picked by its area — the only part of its box that
  takes a click — renamed or deleted. With nothing picked, the radar and
  table are in the inspector as before. The renderer draws radar charts
  too.
- **User journeys on the canvas.** Laid out as Mermaid lays them out: the
  actors' legend down the left, the tasks 200 apart left to right under
  their sections' bands, each with its actors' dots, a dashed line down to
  its face — a smile, a straight mouth or a frown, higher the better it
  went — and the arrow of time across. A face is dragged up or down to
  score its task; a task is dragged to another place in the journey and
  moves there, into that place's section. A task picked is renamed, scored
  or given its actors; Enter adds a task after it, Alt and ← or → move it
  in its section, Delete removes it. A section is renamed, given a task, or
  deleted with its tasks. With nothing picked, the journey's editor is in
  the inspector as before. The formatter indents a journey's tasks under
  their sections, and the renderer draws user journeys too.
- **Gantt charts on the canvas.** Drawn as Mermaid draws them, from the
  dates Mermaid works out: a row per task in the order written, each
  section on a band of its colour with its name at the left, a bar from
  each task's start to its end in Mermaid's colours, a milestone a diamond,
  a `vert` marker a line, excluded days shaded and the axis ticked in the
  chart's `axisFormat`. Mermaid fills the page it is put on; here a day has
  a width, so a plan of a week and one of a year are both readable. A task
  is renamed, given a status, made critical or a milestone, given another
  id, start or end in its line; Enter adds a task after it, Alt and ↑/↓
  move it among its section's tasks, and a bar dragged along the axis
  starts on the day (or, with times in the date format, the hour) it was
  let go at, an end written as a date moving with it. A task that starts
  after another is not moved by a drag — its start says what it follows —
  and says so. With nothing picked, the task list is in the inspector as
  before, and still opens a file Mermaid refuses. The renderer draws gantt
  charts too, and the formatter indents tasks under their sections.
  Behind it, `model/families.ts`: the families drawn from what Mermaid
  works out answer the store, the canvas and the renderer through one
  interface (parse, write back, add, move, drop, connect), so each of the
  ones still to come is a module rather than a branch in thirty files.
- **Event models on the canvas.** Mermaid's `eventmodeling`, laid out as
  Mermaid lays one out: a band for each lane — screens and automations,
  commands and read models, events — the frames left to right in the order
  written, each in Mermaid's colours, a frame in another lane starting
  under the end of the one before. The relations are Mermaid's: the `->>`
  written, from frames written earlier, and for a frame with none, one from
  the nearest frame before it in another lane, unless it is a reset frame.
  Every layout and relation in the tests is checked against Mermaid's.
  Two things are done as Mermaid means them rather than as 12.3 does them:
  a namespace's frames share its lane (12.3 opens one for every such
  frame), and a frame never lands on the one before it in its lane. A
  frame is renamed (written as one word), retyped, given inline data or
  made a reset frame in its line; Enter adds the frame that usually follows
  it, Alt and an arrow move it along the timeline, a drag to a later frame
  writes a `->>` and one to an earlier frame is refused with why — Mermaid
  would not draw it; a relation written is picked and deleted, and a
  deleted frame takes its notes, scenarios and the `->>` naming it. Notes,
  scenarios and data blocks are kept as written; a file whose frames run
  over lines is drawn and not edited. The renderer draws event models too,
  and the formatter leaves them as written: a data block ends only at a
  `}` in the first column.
- **Fishbone (Ishikawa) diagrams on the canvas.** An effect and its causes,
  drawn as Mermaid draws them: the effect the head on the right, the spine
  running left with its arrowhead at the head, each category a bone
  slanting off it — above, then below, a pair at a time leftwards — and its
  causes along the bone, written to its left with a tick to it, a cause's
  own causes indented under it. The outline is read as Mermaid reads it,
  levels counted from the first category's indent, and every tree in the
  tests is checked against Mermaid's. Edited like a mindmap: Tab adds a
  cause inside the node picked, Enter a node after it (after the effect, a
  first category), Alt and an arrow move one past its sibling, a deletion
  takes what is under it; the palette adds a category or a cause. With
  nothing picked, the inspector holds the effect — a fishbone takes no acc
  lines. Laid out from its outline every time; comments and indentation
  stay as written. The renderer draws fishbones too.
- **Swimlane diagrams on the canvas.** Mermaid's `swimlane-beta` is its
  flowchart grammar with another layout: the top-level subgraphs are lanes.
  So it is edited as a flowchart is — shapes, icons, labels, styles,
  inspector and palette — and written back under its own header, the
  direction on it. What differs is the layout: the steps are ranked along
  the flow with the lanes set aside, then each is placed in its lane, the
  lanes bands side by side and as long as the whole process; two steps of
  one lane that would overlap sit side by side and widen it; a step in no
  lane gets a band after the rest. Top to bottom the lanes are columns,
  left to right rows. Dragging a step into another lane moves it there in
  the file; Auto-layout is one button, the lanes being the one arrangement.
  The renderer draws swimlanes as it draws flowcharts.
- **Use case diagrams on the canvas.** Mermaid's newest beta, and the
  fifteenth family on the canvas: actors as figures, use cases as ellipses
  or boxes, system boundaries as frames, notes, and every relationship as
  Mermaid draws it — an association's head (to, from, none, circle,
  cross), an include or extend dashed with its keyword, a
  generalization's hollow triangle. Laid out by ELK once, then dragged,
  the places kept as a flowchart's are. Actors and use cases are added from
  the palette and related by dragging; a relationship is labelled, its
  head changed, or made an include, extend or generalization — offering
  only what Mermaid takes between its ends (an include between use cases,
  a generalization between two of a kind), and refusing one to a boundary
  or a note. The grammar holds metadata, stereotypes and JSON tables a
  node does not, so the file is not written from the canvas: Mermaid's
  parser says where each thing is written, and a rename, a reshape, a
  relationship changed or something deleted edits it there — a use case
  another statement alone defined is kept when that statement goes — and
  what is new is added at the end or in its boundary. Its places come from
  Mermaid's cleaned text, comments taken out, and are put back in the
  file's by matching lines; a file that cannot be matched is drawn and not
  edited. The renderer draws use case diagrams too.
- **The families written into their own text no longer gain an `accTitle`
  at every edit.** A git graph's or use case diagram's acc lines were kept
  from the file and written again after its header.
- **The formatter indents a use case diagram's system boundaries.**
- **Block diagrams on the canvas.** The fourteenth family edited on the
  canvas: blocks in the grid they describe — each in its group's columns,
  as wide as it spans, rows wrapping where Mermaid wraps them, groups
  framing grids of their own, spaces left empty — drawn in their shapes
  (the fourteen are the flowchart's, under other names) with the colours
  of their `style` and `classDef` lines; block arrows are carried as
  written. A block picked is relabelled, reshaped, resized in columns,
  moved, and its id renamed in its links and styles; Enter adds a block
  beside it, Alt and an arrow swap it with its neighbour. A group picked
  has its columns, and blocks and spaces added inside. Links are drawn
  from block to block, labelled and deleted; a deleted block takes its
  links, a deleted group what it holds. Every node carries the file, and
  what changes is written into its lines — what is to go found by what it
  is, not where it was. Blocks, groups and links are the flowchart's, so
  the router, the labels and the renderer draw them already. With nothing
  picked, the grid editor is in the inspector.
- **The formatter indents a block diagram's groups**, `block:id … end`
  nested, instead of flattening them.
- **Git graphs on the canvas.** The thirteenth family edited on the canvas:
  commits on a lane per branch, in the order made and in Mermaid's lane
  order (`order:` and all), marked as Mermaid marks a merge, a highlight, a
  reverse and a cherry-pick, ids under them and tags over them, in any of
  the three directions. A commit picked is renamed (and the cherry-picks
  that name it follow), tagged and retyped; a commit is added after it, a
  branch off it — the steps after it staying on the branch they were on —
  another branch merged in, or a copy cherry-picked onto another branch,
  offering only the branches that exist at that point. Enter adds a commit;
  Alt and an arrow move one a step, past a switch of branch onto the other.
  A branch's label picked renames it in every step, or commits on it. Links
  between lanes are routed never to run through a commit or an id. With
  nothing picked, the steps list is in the inspector, and it is still what
  opens a file Mermaid refuses. Every edit is an edit of the steps, the
  rest of the file kept as written; the renderer draws git graphs too.
- **Sankey diagrams on the canvas.** The twelfth family edited on the
  canvas: nodes as bars, each as tall as what passes through it, flows as
  bands as wide as their amounts, coloured from source to target and laid
  out as Mermaid's d3-sankey lays them out — a column per step from the
  sources, the ends in the last, bars nudged toward what they connect to.
  Drag from one bar to another to add a flow; Enter adds a node fed by the
  selected one, and so does the palette's Flow. A bar picked is renamed in
  every flow that names it and keeps its selection; its flows' amounts are
  set beside it. A band picked has its amount and ends; one that would come
  back round is refused, since Mermaid's drawing fails on it, and a file
  that already loops shows the loop in red. With nothing picked, the flows
  table is in the inspector as before. A file is written back as it was
  read — front matter, comments, quoting and untouched lines — but for the
  flows that changed. The renderer draws sankey diagrams too, so the SVG
  export, the viewer and `<archyne-diagram>` match the canvas.
- **Treemaps, edited as an outline.** A `treemap-beta` stays Mermaid's
  drawing, and beside it is the outline it is written as: each part a row,
  as deep as it nests, a leaf with its value, a section with the total of
  what it holds, and every row's share of its section. Rows are edited in
  place and from the keyboard like an outliner — Enter adds a part after,
  Alt with the arrows moves one in and out of a section, earlier and
  later, keeping what was typed — and the same moves are buttons for the
  row picked. A part added inside a leaf takes its value, so nothing in the
  drawing changes size. Styles (`classDef`) are listed with a fill colour
  and their CSS, given to the picked part, renamed with every part in them
  following. Rows indented under a leaf — which Mermaid draws beside it,
  not inside — are pointed out with a fix, and so are spaces at the end of
  a line, over which Mermaid refuses the whole file. Every tree read here
  is checked against the one Mermaid builds. **New… → Treemap** starts one.

### Changed

- **`archyne-render`'s budget is 31 KB, and each family's is 2.5 KB.** Every
  family is coming onto the canvas, and the renderer has to draw each as the
  canvas does; sankey diagrams took it from 29.9 to 30.8 KB gzipped. From
  here the total grows by what each family brings, and
  `npm run size:render` measures every family's own modules alone and fails
  one over 2.5 KB — so a jump is still caught however many families there
  are. The SVG text escape moved to `render/svgText.ts`, shared by every
  family's drawing.
- **`archyne-render`'s budget is the core's plus each family's.** A total
  raised by hand at every family had become a ritual: `npm run size:render`
  now holds the core — routing, labels, what every drawing shares — to
  28 KB and each family's own modules to 2.5 KB. Git graphs add 2.1 KB.
- **A new diagram is shown whole.** New… left it wherever the last one had
  been, at full size in a corner, with a sankey diagram's names or a git
  graph's tags cut off; it is fitted to the view, as an opened file is.
- **The renderer loads at the first export, not with the page.** It carries
  a drawing for every family, and most sessions export nothing: the first
  download went from 291.8 to 285.5 KB gzipped with sankey diagrams in it,
  and families to come add nothing to it. Whether a family can be drawn is
  asked of `render/families.ts`, which loads none of them.
- **The command palette lists what acts on the selection before the
  New… entries.** With a family per entry those are a long list, and the
  palette shows its first forty rows before anything is typed.

- **The first download is 43% smaller: 276 KB instead of 481 KB gzipped.**
  The code editor — CodeMirror and Mermaid's grammar for it — is now loaded
  just after the canvas instead of before it, so the diagram appears first
  and the editor a moment later, its text shown in place meanwhile so the
  panel does not open empty. The PNG capture library is loaded on the first
  export. Nothing is fetched from anywhere new, and offline the editor is
  among the files kept at install. The bundle budget follows the saving down,
  from 490 KB to 310, so it cannot quietly grow back.

### Fixed

- **The first edit on the canvas dropped what the file said above its
  diagram.** Front matter — `config: layout: elk`, a theme, `look:
handDrawn`, a `title` — an `%%{init: …}%%` directive and comments above the
  header were gone once a box was moved or renamed, and `flowchart-elk`
  became `flowchart`, losing the ELK layout with it; `graph` was respelt
  too. All of it is kept now (`model/preamble.ts`), for every family the
  canvas writes from its boxes; the ones written line by line already kept
  it.
- **A block diagram read its front matter as blocks.** The `---` lines and
  the YAML between them came onto the canvas as boxes, and renaming one wrote
  a file Mermaid refuses. Front matter is kept as it is, line for line.
- **New… opened a wide chart cut off.** The families that start from a
  document of their own — gantt, pie, quadrant, XY, radar, user journey,
  packet, treemap — opened wherever the last diagram had left the view, so a
  journey or a gantt chart wider than the canvas showed only its left part.
  They are fitted to the view on opening, as every other New… is.
- A gantt, pie or other chart edited beside Mermaid's drawing lost its
  editor the moment its text stopped parsing — the list that could fix it
  gone, the panel showing only the error. The family is now recognised by
  its header, so the editor stays open with the error shown beside it.
- A table pasted into the XY chart editor from a CSV file split a quoted
  cell at its comma, so `"2,5"` became two cells. Pasted rows are now read
  as CSV reads them — a quoted cell holds commas and doubled quotes — in
  the XY and radar editors alike.
- The inspector's buttons for mindmaps, timelines and kanban boards, and a
  gantt chart's sections, sat against the panel's left edge; they line up
  with the fields above them now.
- **Format (Shift+Alt+F) no longer flattens a mindmap.** It re-indented
  every statement to one level, and in a mindmap — like a kanban board or a
  treemap — the indentation is the structure, so formatting made every idea
  a child of the root. In those families it now tidies blank lines and
  trailing spaces only.
- **Markdown-string labels kept their formatting only until the first
  edit.** A label written as ``"`**bold**`"`` was read without its backticks
  and written back as a plain one on any change to the diagram, so the file
  then said `**bold**` in so many characters, everywhere it was rendered.
- **Opening a shared link no longer replaces the diagram you were working
  on.** A `?code=` link wrote its diagram into whichever document was open.
  A link now opens in a new tab beside your work; it takes the place of the
  open document only when that holds nothing of yours — the starting sample,
  or an earlier link you never edited — so clicking through several links
  leaves no trail of tabs. A document saved to a file is never replaced. The
  diagram is then taken out of the address, so reloading keeps your edits
  instead of reopening the link. `?code=` links already sent keep working.

### Security

- es-toolkit 1.54.0, which closes a high advisory (GHSA-mc5p-3gj7-h877: its
  `compat` `template` compiled attacker-controlled options into executable
  source) in a dependency of Mermaid.

## [1.8.0-alpha.1] — 2026-12-11

### Added

- **Drag-to-pan when embedded.** A host that adds `&pan=drag` to the embed URL
  gets the gesture its own canvases have: dragging the empty canvas moves the
  view, and the selection rectangle is Shift + drag. Boxes and lines still move
  and select as before, unlike with the hand. The default is unchanged.
  Thanks to [@mriccobene](https://github.com/mriccobene).

## [1.7.0-alpha.1] — 2026-12-11

### Changed

- **Embedded, Archyne follows the host's theme.** Without a saved theme choice
  Archyne started dark, also inside a light host page. In an iframe
  (`?embed=1`) it now starts from "system": there `prefers-color-scheme` is the
  framing page's `color-scheme`, so the editor takes the host's theme, light or
  dark, and changes with it. A saved choice still wins; outside an iframe, and
  in the VS Code webview, the default stays dark. A host that sets no
  `color-scheme` gets the user's operating-system theme where it used to get
  dark. Thanks to [@mriccobene](https://github.com/mriccobene).

## [1.6.0-alpha.1] — 2026-12-11

### Changed

- **Embed protocol: before the first `load`, `getCode` answers
  `{ type: "code" }` with no `code`**, where it used to return the text of
  Archyne's own sample diagram. There is no host document yet, and a host that
  saves the reply would have written the sample over its file. A host should
  treat a missing `code` as nothing to save.
  Thanks to [@mriccobene](https://github.com/mriccobene).

### Fixed

- **Embedded, the sample diagram could replace the host's document.** On a
  fast start (Archyne already in the browser cache) the host's `load` landed
  before the sample diagram finished laying out, and the sample then drew over
  it and went back to the host as a `change` — a host that saves every change
  wrote it into its file. Overlapping loads now keep the last one asked for,
  and the bridge sends `change` only for edits made after the host's first
  `load`, never the loaded text itself.
  Thanks to [@mriccobene](https://github.com/mriccobene).
- **Embedded, Archyne opens no diagram of its own.** The sample diagram was
  still drawn in an iframe until the host's `load` arrived, as only the VS Code
  webview skipped it; a host leaving the editor in that moment read it back
  with `getCode` as if it were its document. The canvas now waits for the
  host's document, as in VS Code, and the embed demo sends its diagram on
  `ready`. Thanks to [@mriccobene](https://github.com/mriccobene).

### Security

- DOMPurify 3.5.1, which closes a high advisory in the sanitizer Mermaid's
  output passes through, and cross-spawn 7.1.2, which closes a critical and
  two high reaching the tree through the MCP SDK.
  Thanks to [@mriccobene](https://github.com/mriccobene).
- Electron 45.6.1.

## [1.5.0-alpha.1] — 2026-11-20

### Added

- **SysML requirement diagrams.** `requirementDiagram` — the one part of
  SysML that Mermaid draws natively — is now an editable family like the UML
  ones, where it used to open read-only. Requirements of all six kinds and the
  elements that answer them come from the palette; the inspector edits a
  requirement's id, text, risk and verification method, an element's type and
  document reference, and which of the seven relationships a connection is.
  The relationship is drawn on the line in guillemets, dashed with an open
  head, and containment as a solid line with a crosshair at the container. In
  this syntax a requirement's name is its identifier, so renaming one renames
  every relationship that points at it, and a name another requirement already
  has is refused rather than silently merging the two. Each field is a
  `Label: value` row with the label set back in a muted colour, so the value
  reads first. Exported SVG draws them too.
  Thanks to [@mriccobene](https://github.com/mriccobene).
- **Four SysML templates**, all of one small drone so that they read as one
  model: its requirements, a block definition diagram (a class diagram of
  «block»s with parts, values and ports), a state machine of its operating
  modes, and the activity of a mission.
  Thanks to [@mriccobene](https://github.com/mriccobene).

### Fixed

- **A class's annotations are split into words again.** The inspector's
  annotations field split what was typed on the letter "s" rather than on
  spaces, so `interfaceBlock` became `interface` and `Block`, and
  `constraintBlock` was cut in three. It splits on whitespace now, and takes
  off any `<<…>>` or `«…»` typed around a name, which used to be written back
  doubled. Thanks to [@mriccobene](https://github.com/mriccobene).

## [1.4.1-alpha.1] — 2026-11-19

### Fixed

- **A node's label keeps the spaces between its words.** Typing into the
  Label field of a flowchart node in the inspector dropped every space before
  the next character arrived, so "I went home" came out as "Iwenthome".
  Renaming on the canvas and the edge label field were never affected.
  Thanks to [@a-rastin](https://github.com/a-rastin).
- **The links in the About dialog are underlined.** They were told apart
  from the text around them by colour alone, and the accent is too close to
  the body text for that (2.4:1, where WCAG asks for 3:1).

### Security

- Electron 45.3.3, and current versions of hono and @hono/node-server.

## [1.4.0-alpha.1] — 2026-11-19

### Added

- **A hand for moving the canvas.** One button under the zoom controls swaps
  the pointer for the hand and back, and the cursor on the canvas follows:
  the arrow to select, the hand to move the canvas. With the hand a drag pans
  from anywhere, a box or a line included, and leaves them where they are. V
  and H pick one from the keyboard, and Space held gives the hand until it is
  let go. The canvas used to show the hand all the time while a left drag
  drew a selection, and panning took the middle or right button.
- **A code signing policy.** [CODE_SIGNING.md](CODE_SIGNING.md) says what
  will be signed (the Windows installer, built by the release workflow and
  nothing else), who approves each signing, and what Archyne sends over the
  network. Archyne has applied to SignPath Foundation for a free certificate,
  which asks for the policy on the home page and the download page: the
  README, the About dialog and every release page now link to it. The
  installers stay unsigned until the application is accepted, and the
  policy says so.

### Fixed

- **"In this diagram" lists the icons this diagram uses.** It listed every
  icon the browser had kept, from every diagram ever opened in it. The rest
  are under "Imported icons" now, where each can be forgotten — the way to
  clear out the ones that came out black before imported icons kept their
  colours, and import them again.
- **Switching documents no longer empties one, or overwrites it with
  another.** Opening a document makes it active at once and loads it after;
  anything that saved in between saved what was on screen into the wrong
  document. Clicking a tab just after a reload, while the page was still
  loading, emptied the document being left; clicking through tabs quickly
  wrote one document's diagram into the next; and text typed in the code
  editor, read back after a short pause, was saved into whichever document
  had been opened during the pause. Everything that saves now saves to the
  document the code was loaded for, and a load or a read-back overtaken by
  another is dropped.
- **A connection goes where it is dragged.** Sliding a run kept two corners
  to hold it and left the rest of the line to be routed again, which it was —
  differently: on the diagrams shipped here barely half the drags ended with
  the run where the pointer had left it, and the others bent the far end of
  the line, sent it through a box, folded it back on itself or moved a
  neighbour instead. What is kept now is the line as it is drawn, with that
  one run moved; the corners the router would draw anyway are dropped when
  the drag ends, by asking the router. And what was put somewhere stays
  there: the passes that share out a face and separate lines lying together
  move the other lines, not the one that was placed.
- **The run a line leaves or arrives on can be dragged**, and takes its end
  along the face with it, as far as the face goes; past that the line steps
  out and across. It used to do nothing, or to move the end of a different
  connection.
- **Other lines keep off connections routed by hand.** Two connections of
  one node with corners of their own were left out of the pass that
  separates lines lying together, so nothing else knew they were there and
  was drawn on top of them.
- **An end pinned to a face is reached from the right side.** The corner
  that pins it was routed to as a leg of its own, with no length: the line
  arrived from whichever side was nearer and turned straight back, or went
  round the block to get to where it already was — the tour an imported
  line took round its own node.
- **An imported line whose end cannot be met where it was pinned is drawn
  anyway.** draw.io pins most ends to a point of their box, and some cannot
  be reached from outside: the far end of a bar the line lies along, the
  side of an icon whose neighbour stands ten units off. Such a line went
  through the box it was joining, or reached its pin and turned straight
  back — 287 of the 1,721 squared connections in the draw.io examples were
  drawn folded over themselves. One that comes out so is laid again with the
  face left to the geometry, as it is for any other connection; 20 still
  fold. The corners in the file are untouched.
- **A draw.io elbow between two boxes one above the other is a straight
  line**, as draw.io draws it: the elbow would stand inside both boxes, so
  there is none. Every device hanging from a bus in a network drawing is
  such a line, and each used to leave by its device's side and go round to
  the end of the bar.
- **A line meets a picture, not the room round it.** A picture node holds
  its picture, a caption and padding, and is a good deal bigger than what is
  drawn: lines stopped short of the icon, and an icon just above a bar had
  no gap left to cross.
- **A line goes straight through a marker laid on it.** A small node with
  nothing joined to it — the numbered badge on each line of a drawing — was
  gone round, which put a hump in every line.
- **An end's point in a draw.io file is read with its offset**
  (`exitDx`/`exitDy`, `entryDx`/`entryDy`); without it the line set off from
  the corner of the box, with a hook.
- **A draw.io isometric connector is a straight line.** Squared off like
  the connector styles that do turn corners, the mesh of a WAN drawn with it
  became a maze of right angles round every router.
- **Lines leaving one point of a box leave it together.** A trunk out of a
  switch is several lines pinned to one point; their starts were pushed a
  head's width apart and each stepped back to the shared corner, a comb
  where draw.io has one line. Where lines arrive they are still kept apart,
  so that no arrowhead hides another.
- **Lines pinned to one point of a box arrive as one trunk with one
  arrowhead**, as draw.io draws them. They used to be parted a head's width
  each, and stepped off the trunk to do it.
- **Auto-layout keeps the lines it placed the boxes for.** The hierarchical
  arrangement works out where every line goes as well as where every box
  stands, and leaves room between the boxes for those lines; the lines were
  then thrown away and routed afresh, took the shortest way between the boxes
  as placed, and ran down one another's lanes. They are kept now, as each
  connection's corners, and given twice the room they had: in an
  order-handling flow of eight subgraphs the crossings went from six to one.
  The arrangements that place boxes without routing lines (compact, tree,
  organic) are routed as before.
- **Arranging a large drawing no longer holds the window still.** Automatic
  draws the file in every arrangement and judges each; the judging compared
  every run of every line with every run of every other, and took the second
  line apart again for each run of the first — fifty-three seconds on a
  drawing of 135 boxes, the window frozen for up to fifteen at a time. It
  takes six now, and the notice that it is working is in the middle of the
  canvas rather than along its foot, where it went unseen.
- **An imported icon keeps its colours.** Icons that paint their shapes from
  a `style` attribute — Inkscape's, and Microsoft's Azure set — lost it to
  the cleaning every imported SVG goes through, and came out as black
  silhouettes. What the style says about paint is now kept, as attributes.
  Icons imported before this have to be imported again.
- **Captions in the import preview can be read in the dark theme.** Words
  standing on a pale box keep the dark colour they were given; whether a
  word stands on one was asked of the open document rather than of the
  drawing being previewed, so in the preview every caption was turned pale
  for the dark canvas and vanished on the box under it.
- **Two boxes in neighbouring rows are joined across the gap between them**
  however far aside they stand. With less than two stubs between the faces
  the line went down past the lower box's head and came back up to it.
- **Moving a node keeps a routed line square.** Each corner was carried its
  own fraction of the way, so a level run came back as a step; the corners
  of one run now move together, and the run in line with a box goes with it.
- **A draw.io drawing is read as a flowchart**, cloud stencils or not.
  Drawings made of AWS, Azure, GCP or Cisco stencils used to go to
  `architecture-beta`, which lays the services out afresh and lost every
  container, caption and position; one Cisco icon in a PESTEL table was
  enough to send the whole page there. As a flowchart each keeps its layout
  and draws its stencils as pictures. Architecture is still in the import
  dialog for anyone who wants it.
- **Pictures from the web in an imported drawing are drawn, on the
  desktop.** draw.io shapes can be any image online — iconfinder, Wikimedia,
  a vendor's site — and the app loads images from a short list of hosts
  only, so each was an empty box. The desktop app now fetches them once, at
  import, and carries them in the diagram as data: it draws offline, and
  opening it later reaches nobody. The import dialog says how many came
  across and how many could not be fetched. In a browser they stay links.
- **draw.io's library shapes are drawn as draw.io draws them.** A Cisco
  router, an AWS service, a network switch or a BPMN symbol is a stencil: a
  small drawing program in draw.io's library, which the file only names.
  Importing now fetches draw.io's stencil library from draw.io's own
  repository, at a pinned version, and runs each stencil the file uses in
  the cell's own colours, as an SVG carried in the diagram. Nothing is
  matched by name: every library is drawn the same way. The library is not
  part of Archyne (it carries terms of its own) and is read as data, never
  run. Offline, or for a shape draw.io draws in code rather than from a
  stencil, it comes across as draw.io itself falls back to: a box in the
  cell's own colours.
- **A container's name sits where draw.io put it**: under the room, in the
  bottom corner of a namespace, beside a rack shelf. Words set over a
  picture — the numbered badges of a reference architecture — stay on it.
- **Lines drawn freehand end where they were drawn.** A network's bus bar
  and the drops onto it were tied to the room around them and routed to its
  edge, into a tangle; they now meet at the point drawn. Connections routed
  by hand out of the same node — a switch's rail past every device in its
  rack — share their trunk instead of fanning apart.
- **More of a draw.io home network comes across as drawn.** A device with
  a logo on its screen is a device, not an empty box round the logo; a
  draw.io group is never painted; a turned triangle — a house's roof —
  points the way it was turned; and a picture that cannot be
  loaded leaves its space blank instead of a broken-image mark.
- **A file opens fitted to the window.** The canvas fitted itself once, when
  it first appeared, so a file opened after that came up at full size
  wherever the last one had been left — a corner of an imported page, cut
  off at every edge.
- **An imported drawing reads in the dark theme.** draw.io drawings are made
  on a white page: words standing on the canvas in a dark colour are drawn
  in the theme's colour instead (on the canvas only — the file keeps its
  colours), and a room or subnet drawn see-through takes the colour it had
  on white, instead of letting the dark through and going muddy.
- **The canvas zooms out far enough to fit a whole imported page.** It
  stopped at half size, so a tall draw.io page with one label far below the
  rest was "fitted" onto the empty space in between, and showed nothing.
- **Words draw.io sets beside a shape stand beside it**: a rack's servers,
  fifteen units tall with their names on the right, had each name laid on
  the server below.
- **Connections go round pictures.** A node drawn as a picture has no fill
  and no stroke, and was taken for a caption the router may cross: a line
  from an API gateway ran straight through the icon of the service beside it.
- **A quoted word in a label shows its quotes.** Mermaid's parser hands a
  `#quot;` back as an internal placeholder, and the canvas drew that:
  `ﬂ°quot¶ßLogin failedﬂ°quot¶ß`.
- **A box lying across a container it is not in is drawn on top of it.** In
  draw.io's activity example "Invoice" sits across the line between two
  swimlanes; it was imported, and hidden under both lanes' fill. Connections
  between such boxes were hidden the same way.
- **A draw.io import looks much more like the drawing**, checked side by side
  against draw.io's own rendering of all 73 of its published examples:
  - **The words are set as they were**: type size, bold and italic, left or
    top alignment, see-through text, and the colour the label's own HTML
    gives — the org chart's names were white on pale grey, because only the
    style's colour was read. A large heading stays on one line.
  - **Connections keep their line**: straight where draw.io drew them
    straight, curved where curved, and a sequence diagram's messages level
    between their bars. An org chart's elbows leave and arrive along the
    rail they were drawn on. A direct line leaves its node from the point
    draw.io pinned it to, with no step out of the face first — stepped out
    square, every line from a home network's mesh router started with a
    hook, and `curved` lines (straight in draw.io when they have no points)
    came out as S-bends.
  - **Shapes keep their outline**: BPMN events, gateways and end events,
    UML actors, the X ending a lifeline. A shape with its words beside it
    has them beside it, not crammed inside and cut off. A vendor icon is an
    icon in its own colour rather than a solid block, and a `line` is a
    rule, not an empty box. A circle with words on it stays a circle.
  - **Colours resolve**: see-through fills, a fill of `swimlane` taken from
    the column it sits in, and `%status%`-style placeholders filled in.
  - **The words at a connection's ends** — a UML association's `0..1` — join
    its label instead of floating as nodes of their own.
  - A border drawn heavy in the diagram is heavy on the canvas and in SVG
    export.

## [1.3.0-alpha.1] — 2026-10-26

### Changed

- **Aligning a selection no longer piles it into one box.** "Left" on a row
  of icons lined up every left edge on one vertical line, so the whole row
  landed on the same spot. Whatever aligning would overlap now moves along
  the other axis instead, in the order it stood, 40px apart: a row aligned
  left becomes a column, and a column aligned on its tops becomes a row.
  The group the selection sits in grows to keep it. What was never going to
  overlap does not move.
- **Align and distribute are a toolbar of pictures.** The panel for a
  multi-selection was two rows of the browser's own grey buttons, each with
  one word on it — and "Left" left open which left. Each command now shows
  the line the edges meet on, and its tooltip says which edges ("Align: Left
  edges").

### Added

- **Same width, same height.** Beside align and distribute, two buttons make
  the selection as wide, or as tall, as the largest of it — aligning centres
  of boxes of different widths still looked untidy. A frameless picture is
  scaled rather than given a frame. Boxes are never sized to a group selected
  beside them, and a size, unlike an alignment, works across groups.
- **Group from the panel.** "Group N nodes" sits under the strip when the
  selection can be grouped. It was only in the right-click menu, where only
  someone who already knew it was there would look. The menu now offers it
  for class diagrams too, which the store could always group into a
  namespace.
- **Colour a selection.** With several nodes selected the panel offers the
  same colours, presets and type size as for one, applied to all of them in
  one step of undo. A colour the nodes do not share is striped rather than
  shown as the first node's, and a type size they disagree on is left empty.
  Nodes that take no style (an architecture service, a note) are left alone,
  and the panel says how many the colours reached.
- **The palette arranges as the panel does.** Ctrl+K lists "Same width as
  the widest", "Same height as the tallest" and "Group N nodes" beside
  align and distribute, whenever they can act, so none of the selection's
  commands is reachable only by pointer.
- **Select several nodes in the outline.** Ctrl+click (⌘ on a Mac) adds a
  row or takes it away and Shift+click takes the run from the last row
  clicked, as on the canvas; Ctrl+Shift adds the run. A run follows the
  rows as filtered, so a selection can be gathered by name and then
  arranged or coloured in the panel.

## [1.2.0-alpha.1] — 2026-10-25

### Added

- **Copy from the canvas, paste anywhere.** Ctrl+C (or Copy in the menu)
  puts the selection on the system clipboard as a picture and as its Mermaid
  at once: PowerPoint and Word paste the picture, a text editor pastes the
  code. The picture has no background, so it sits on the slide or page as
  drawn shapes do, and is drawn in the light theme's colours so its words
  read on a white page whatever theme the app is in. With nothing selected
  the whole diagram goes. The right-click menu adds "Copy as image" and
  "Copy as text", for when the form an application prefers is not the one
  wanted. Before, a copy never left the app.
- **Crop a picture.** "Crop image…" in a picture's right-click menu opens
  it with a frame to drag, or numbers to type. The crop is cut into the
  picture itself, so the Live Editor and every export show it cropped too;
  the part kept stays the size it was on the canvas, and undo brings the
  rest back.
- **Paste a picture onto the canvas.** An image copied from a web page or
  any other application, pasted onto a flowchart, becomes an image node in
  the middle of the view — scaled down if it is large, since it travels
  inside the Mermaid. Pasting the app's own copy still brings back the
  nodes, not a picture of them.
- **Any page of a draw.io or Visio file can be imported — or several.** The
  import dialog lists the pages and previews the one picked; only the first
  was reachable before, and a file of an overview and its details lost the
  details. Ticking more than one, or "All pages", imports each into a tab of
  its own, named after its page. A file of dozens of pages keeps the list
  in a box that scrolls, so the dialog still fits the window.
- **A flowchart group's colours can be set in the inspector** — fill, border
  and title — as a node's can.
- **Ready-made colours in the inspector.** A row of fill-and-border pairs —
  draw.io's palette, and a dark one — sets a node's or a group's colours in a
  click, with a text colour that reads on the fill; the pickers offer the
  same colours among their suggestions.
- **Vendor icons in a flowchart.** The palette's 13,000-icon search, its
  categories and favourites — architecture's alone until now — are offered in
  a flowchart too, where an icon arrives as a picture with its name under it:
  the shape a cloud diagram drawn as a flowchart, or imported from draw.io, is
  made of. The icon's SVG is carried in the file, so it draws offline and in
  every Mermaid viewer.

### Fixed

- **The palette's icon section is tidier**: a search field with a clear
  button, the categories in an even grid, the icons on light tiles — black
  logos were invisible on the dark panel — with the name of the one pointed at
  read out under the search, and the import buttons below the grid. The Azure
  category shows Microsoft's icons; it showed every brand logo there is.
- **Connections go round the nodes in their way.** A connection whose two
  ends faced each other — the commonest kind — went straight through any
  node between them: the search for a way round started on the node's own
  face, inside its own margin, and gave up at once.
- **Connections leave and arrive square.** Moving apart two connections that
  shared a corridor could slide the run attached to a node, so a line set
  off along the node's border, or ran along it into the arrowhead with a
  small curl at the end.
- **Two or more connections between the same two nodes start from the right
  side.** They were hung from a node's first handle — its left side — so
  `a --> b` written twice set off from behind `a` and crossed it. They are now
  drawn like every other connection, side by side, as SVG export already drew
  them.
- **A connection between two nearly level nodes is straight**, instead of a
  Z with a step a few units high.
- **Connections reach the outline of a diamond, circle or other shaped
  node**, not the box around it. Off a diamond's point, where several
  connections sharing a side are placed, a line stopped short in the air.
- **Resizing a picture resizes the picture.** Dragging the handles of a
  picture with no frame round it made the box bigger and left the picture
  small in the middle of it, and the Mermaid kept the old size. Now the
  picture grows and shrinks with the handles, in proportion, and the box
  hugs it when let go; the size fields do the same.
- **Pictures in the SVG export and in a copy.** A node's picture — every
  icon of an imported Azure or AWS diagram — was missing from the SVG
  export and from a copy pasted into a slide, which kept only the captions.
  Pictures linked from the web are fetched and carried inside the copy.
  Captions with no box round them keep the slim padding they have on the
  canvas, rather than breaking onto an extra line over the icon above.
- **draw.io pictures come across as pictures.** Icons pasted into a drawing —
  most Azure, AWS and GCP diagrams — and ones from draw.io's own library are
  drawn with their caption above or below and no box round them, instead of
  an empty square with the caption cut short inside it. A drawing made mostly
  of such pictures opens as a flowchart rather than as `architecture-beta`.
- **draw.io groups are dissolved.** A group made with Ctrl+G became a
  subgraph titled with its id — `g1`, `g10` — round the panel that really
  was the box; its shapes now stand where they were, and the panel becomes
  the group. Panels nested inside containers are found as well, and a
  container with no title has none.
- **draw.io connections keep where they meet their boxes.** An end pinned to
  a point of a box, or resting on one, becomes a corner just outside that
  point, so the line leaves and arrives where the author put it instead of
  by whichever face lay nearest the far end — two lines leaving one box no
  longer lie along each other for it. An arrow with its only head at the
  start is turned round, where its head was dropped.
- **Imported pictures stay where they were drawn**: a caption wider than its
  icon no longer pushes the icon off to one side.
- **Groups take the colours a diagram gives them.** `style vnet fill:…` on a
  flowchart subgraph was read and thrown away; it is now kept, written back,
  and drawn on the canvas and in SVG export — with a solid frame, as mermaid
  draws a styled subgraph, unless it has a `stroke-dasharray`. draw.io panels
  arrive with their own fill, frame and dash, white where draw.io leaves the
  fill to its default, and words lying on a panel are written in a colour
  that reads on it rather than in the theme's.
- **Undo takes back a colour picked by dragging in one step.** The picker
  sends a change for every colour the pointer crosses, and each was a step
  of its own, so undo walked back through all of them.
- **Exporting mermaid's own drawing works when a label has two lines.**
  Mermaid hands its drawing back with a bare `<br>` in such a label, which no
  XML reader accepts: PNG and PDF export failed with "could not rasterize the
  mermaid SVG", and the .svg it saved opened nowhere. It is now written out
  as well-formed XML.
- **Large diagrams are drawn in the preview and in export.** Mermaid stops at
  50,000 characters and draws "Maximum text size in diagram exceeded"
  instead; a draw.io import whose icons travel in the file passes that with a
  dozen of them. The limit is now 5,000,000.
- **A group on the canvas has one frame, on its edge.** React Flow's own
  styling drew a second, solid frame round it and set the dashed one 11px
  inside, where neither the SVG export nor draw.io draws it.
- **Imported words stay inside what holds them.** The canvas's text runs a
  little wider than draw.io's, so a label that fitted there could run over
  its box's border here, or across the frame of the zone it sat in. Such a
  label is now set a little smaller — down to the size at which it fits — and
  a zone's title drawn across the frame is moved in off it, unless that
  would put it on a shape beside it. A name breaks at its hyphens, as the
  browser breaks it, and words drawn beside a shape are left as they are.
- **More of a draw.io drawing arrives.** A shape in the corner of its group,
  which draw.io writes with no coordinates, is no longer dropped, and an arrow
  whose end rests on a shape without being glued to it is tied to that shape.
- **Words with no box keep their whole text** on the canvas rather than being
  cut to the box they came in.
- **draw.io and Visio files with an unlabelled shape open.** A box with no
  text — an icon, a dot, a separator — was written as `n1[""]`, which Mermaid
  refuses, so one of them stopped the whole import from opening. The same
  went for a flowchart node or group whose text was deleted in the editor.
- **draw.io colours Mermaid cannot read are left to the theme**: `default`,
  and the `light-dark(…)` pair draw.io writes since its dark mode, whose light
  half is kept.
- **An architecture import with a node named "Title…" opens**: the grammar
  reads `title` at the start of any id as the diagram's title.
- **A draw.io zone drawn round other shapes is imported as a group.** A
  trust boundary, a VPC or a coloured panel laid over the shapes it encloses
  became a giant node with its title in the middle, and an obstacle every
  connection inside it was walled in by. An unfilled box round any shapes, or
  a filled one round two or more, is now a subgraph holding them.
- **Connections drawn inside a draw.io swimlane keep their corners where they
  were**, instead of short of the lane by its offset.
- **A connection's label breaks at `<br>` on the canvas and in exported SVG**,
  instead of showing the tag; a `<br>` draw.io wrote with a style on it no
  longer joins the lines it separated.
- **Small imported tags show their text**: a 40×20 box read "A" for "AV11".
- **A connection with corners leaves and arrives by the faces that look at
  its first and last corner**, and meets the face level with that corner, as
  Visio and draw.io glue one. Chosen against the far node instead, imported
  connections tied knots beside their ends.
- **Busy diagrams route round their nodes.** The search for a way round was
  switched off for any diagram of more than sixty nodes; it now looks only at
  the boxes near each connection. A panel behind other nodes, and text with
  no box, are no longer obstacles.
- **No connection is drawn on the slant**: separating two runs that shared a
  line could pull a neighbouring run off square.
- **Renaming a node in place shows the words as they will be.** The field
  came up in the browser's own type size rather than the label's, so the text
  grew when double-clicked; and it was painted with the canvas's background,
  so a pale node's dark text — common in imported drawings — turned black on
  black in the dark theme. It now sits inside the label and takes the node's
  fill.
- **The import preview and `archyne-render` draw connections as the canvas
  does.** Both rebuilt the diagram from its text without the corners, the
  connection styles and the node looks the document keeps in its comments,
  so an imported drawing's connections were routed from scratch there and
  looked nothing like the canvas it was about to open on.
- **Lines leaving one face set off from different points**, instead of from
  one spot and on top of each other for their first stretch — including two
  boxes stacked edge to edge, whose imported corner sat on the line between
  them.
- **Lines on one face are ordered so that turning off does not cross**: of
  two lines leaving a side and both dropping down, the one that drops first
  takes the lower place, as on a metro map, instead of the order their far
  ends happened to give. Once routed, lines that turned through one shared
  column are put in order again — places, columns or both swapped wherever
  that crosses fewer lines and hides none.
- **A connection's label keeps clear of arrowheads.** Only an arrowhead's tip
  was kept out from under a label, so a plate could cover the rest of the
  head on a straight last leg, and one that just cleared a head on one
  machine sat on it where the font is a little wider. The whole head is
  avoided now, with a few units to spare.
- **Arrowheads on one face no longer touch.** Heads are kept apart along the
  face whatever moved them there, and on a round node only the middle of
  each face takes connections, so heads from two faces do not meet on the
  curve.
- **Connections sharing a corridor are fanned out in the order that crosses
  least**, onto lanes nobody else holds, never across a node, and never in
  towards the node a run leaves — that last check was the wrong way round, so
  a separated run could end up a couple of units off its node with no
  straight line behind the arrowhead.
- **No long detour round both boxes** when two nodes sit close side by side
  but far apart down the page: the faces with room between them are used.

## [1.1.1-alpha.1] — 2026-10-24

### Fixed

- **A connection drawn both ways keeps both arrowheads in exported SVG.** A
  two-way flowchart arrow (`a <--> b`) and a C4 `BiRel` lost the head at their
  start in SVG export and in `archyne-render`; the canvas was never affected.
  Thanks to [@jspizziri](https://github.com/jspizziri).
- **A connection drawn without an arrowhead is exported without one.** A
  flowchart's open link (`a --- b`) and an architecture edge without `<` or
  `>` came out of SVG export and `archyne-render` with an arrowhead the
  canvas does not draw.

### Security

- Electron 44.9.1, and current versions of undici, body-parser and fast-uri.

## [1.1.0-alpha.1] — 2026-10-24

### Added

- **Generate: edit the diagram on screen by asking.** In the overflow menu,
  **More → Generate** takes a request in your own words — "put a cache in
  front of the database", "retry the payment twice" — and turns it into an
  edit of the diagram you are looking at. The answer is ordinary Mermaid: it
  lands on the canvas and in the code, and each one can be undone on its own.
  Archyne ships and hosts no model; Generate uses one you choose. The guide is
  [`docs/generate.md`](docs/generate.md).
- **A model on your own computer, everywhere.** Any server that speaks the
  OpenAI chat API — Ollama and LM Studio have presets — works in the web
  app, the desktop app and VS Code. The web app reaches this computer only:
  its content security policy allows nothing else, so a diagram cannot be
  sent to another machine from it by mistake.
- **A hosted service, from the desktop app and VS Code**: anything
  OpenAI-compatible, Anthropic, Azure OpenAI and AI Foundry, Amazon Bedrock,
  Google Vertex AI and Alibaba Cloud Model Studio. Signing in can be a key in
  any header, HTTP Basic, OAuth (in the browser with PKCE, with a device code,
  as a machine with a secret, a private key or a certificate, or as a service
  account — a Google key file is taken as it is), AWS Signature V4, or a
  client certificate; certificates and keys are loaded from a file, `.pfx`
  included. Checked by hand against Azure: a key, a Microsoft Entra sign-in,
  and in seven languages gpt-5-mini drew 104 of 105 held-out requests right.
- **Keys kept in a cloud vault instead of on this computer.** A service's
  secrets can be read, through the vendor's own command-line tool, from Azure
  Key Vault, AWS Secrets Manager, Google Secret Manager, Alibaba Cloud KMS or
  HashiCorp Vault / OpenBao. Nothing is read until you authorize it, once, in
  a window of the app's own that names the secret, the vault and where it
  goes; the value is held in memory only.
- **Each answer says what it changed.** Nodes and connections added, renamed
  or removed are listed under the answer and marked on the canvas until the
  next thing you do there, and an empty conversation suggests requests built
  from the diagram's own names. All of it in the seven languages of the
  interface.

### Changed

- **Mermaid 12.** The Preview tab draws with Mermaid's own new defaults —
  white fills, black strokes, orthogonal connections — which is what Preview
  is for. Mermaid 12 needs Node 22.12 or later, and so does Archyne.
- Generate loads when it is first opened, so the editor's first load did not
  grow with it.

### Fixed

- **In VS Code 1.143, a `.mmd` file opened from outside VS Code could come
  up as text** despite being associated with Archyne: VS Code sometimes
  opens it before it starts the extension. The extension now starts on the
  file and moves it onto the canvas.

### Security

- **The page never holds a credential.** Every key, password, token and
  certificate stays with the desktop app's main process or VS Code's
  extension host, in the operating system's keychain or VS Code's secret
  storage, and is never sent back to the page. A secret is bound to the
  address it was saved for: a service pointed elsewhere arrives there with
  none. `SECURITY.md` sets out what is in scope.
- DOMPurify 3.4.17, which closes a critical and a high advisory in the
  sanitizer Mermaid's output passes through, and current versions of the MCP
  SDK, Zod, Hono, ip-address and, in the extension, follow-redirects and
  markdown-it.

## [1.0.0-alpha.1] — 2026-08-30

### Changed

- **Archyne moved to its own name.** The repository is now
  [`archyne/archyne`](https://github.com/archyne/archyne) and the demo is at
  <https://archyne.github.io/archyne/>. Nothing about the software changed;
  what changed is where it lives. The move was made deliberately early, while it costs almost nothing:
  a project with real users cannot relocate its identity without spending
  theirs.
- **The extension stays `naxeris.archyne`, and that is the right answer.**
  Moving it to a publisher of the project's own name is not possible: a
  Marketplace extension _name_ is unique across the whole registry, not per
  publisher, so `archyne` is already reserved — by this extension. The
  Marketplace offers no transfer between publishers either. The constraint
  turns out to remove the reason for the move: the risk it was meant to close
  was somebody else registering the publisher `archyne` and publishing
  something that looked more official, and nobody can, because that publisher
  is now held and the name is spoken for. What is left is a publisher ID that
  reads oddly on the listing, and a display name fixes that without touching
  the identifier anyone has installed.
- **`https://dariodd.github.io/archyne/` is gone rather than redirected.**
  Git and web URLs follow a transferred repository permanently, but GitHub
  Pages does not, so that address is a plain 404 and this is the one link the
  move genuinely breaks. The demo is at <https://archyne.github.io/archyne/>
  and every reference in the project points there. It remains a platform's
  address rather than Archyne's own, which is a thing to fix on the day a
  domain is worth its upkeep, and not before.

### Internal

- The trusted publishers for `archyne` and `archyne-render` are registered
  against the repository's owner, name and workflow filename, so both were
  re-registered against `archyne/archyne` before this version was cut.
  Publishing fails closed if they disagree, which is the desired behaviour and
  also the thing to remember the next time anything moves.

## [0.6.0-alpha.1] — 2026-08-29

### Added

- **Lucidchart files import as flowcharts — the seventh foreign format.** A
  `.lucid` file is a zip holding a `document.json`, the interchange format
  Lucid documents for its own import, and that document on its own is
  accepted too. Shapes, text, colours, connections and their labels, line
  styles, hand-routed corners and the original layout all come across, and a
  file with several pages offers them in the preview and imports whichever
  one is chosen. Lucid groups are selection-grouping rather than containment,
  so their members arrive free; rotation, opacity and image fills have no
  Mermaid counterpart and are counted out.
- **An "Automatic" arrangement, which decides for the file.** Until now
  Arrange spread the picture the way you named, and one named way cannot be
  right for both a flowchart and a network of springs. But the reading of a
  file already knows the answer: every arrangement in the menu is drawn on
  the file, and the one that reads best is kept. "Best" is a ranked score of
  what a reader recognises first — a node sticking out of its own container
  outranks boxes covering each other, which outranks connections drawn on
  top of each other, a line running flush with a border, connections
  travelling across each other, a label lying on a connection it does not
  name, a label hiding its own line, a label over someone's words — and,
  only where two arrangements read equally well, the ground the drawing
  stands on. The parts are ranked rather than weighted because they have no
  honest exchange rate, and the score is arithmetic over what the router and
  the label layers will actually draw, so the same file always picks the
  same arrangement and settles on the same positions. The score lives in
  `src/layout/choose.ts`.
- **The arrangements menu shows its hand.** Each entry draws the shape it
  makes beside the list, and the arrangement the canvas currently sits in is
  ticked — which is how "Automatic" announces which arrangement won. The
  tick is a claim a session makes, not a file's: a document that loads from
  disk (or a sequence diagram, whose geometry it did not choose) ticks
  nothing.
- **The canvas says when it is being rearranged.** The layout engine takes
  its time on a large file, so while it works the canvas carries a progress
  notice — a busy picture coming together, rather than a frozen one.

### Fixed

- **An arrowhead is always at the end of a straight run.** A connection that
  had approached its node from the wrong side used to turn and cut through
  the box it was heading for, come straight back out, and leave its arrowhead
  standing at the end of a spike on the node's border. The two boxes a
  connection joins now count as obstacles like every other — it may touch
  them at the faces it uses, but nothing draws through either box's middle —
  and the legibility suite now _fails_ a diagram whose arrowhead sits on a
  bend, instead of watching and waiting.
- **A connection leaves a spread bunch square-on again.** When the separation
  pass slides a whole corridor of connections sideways, the corner of a run
  one of them _arrived_ on can land on the plane of the node's face; the
  last few units then run along the face itself, and the arrowhead reads as
  arriving sideways. After the corridors have been put back apart, such an
  arrival is squared one more time — a corner slid onto the face's plane is
  pushed back out to a full stub, and the straight run into the face is whole
  again — but only where nothing stands where the stub would go, so a route
  that cannot be rebuilt is left drawn sideways rather than gone.

## [0.5.2-alpha.1] — 2026-08-22

Supersedes `0.5.1-alpha.1`, which carries exactly these changes and was
withdrawn for a packaging mistake of its own. Either one has the fix below;
this is the one with a release page.

### Fixed

- **The macOS app opens.** Every `.dmg` up to and including `v0.5.0-alpha.1`
  was refused by macOS on launch, and nothing a user could do got past it. The
  installers were being built without a valid signature; they now carry one.

  macOS will still ask you to confirm an unidentified developer, because the
  app is not signed with an Apple certificate — but that is a prompt you can
  accept, and the download works. The instructions on the release page have
  been corrected to match.

## [0.5.0-alpha.1] — 2026-08-19

**A crowded diagram is legible again, and so is the strip of tabs under it.**
Five connections leaving one node's underside used to leave from the same
point, so five lines lay on top of each other and the picture said there was
one. Labels sat wherever the middle of a route happened to be, which on an
imported drawing is very often on top of a box's words. Both are now decided
knowing about every other connection on the diagram, and both change what
`archyne-render` draws as well as what the canvas shows — the minor moves for
that, not for anything about the file format.

What Archyne writes has not changed. Nothing under `src/model/kinds/` was
touched and the round-trip suite is unchanged and green: this release moves
where lines are drawn, not what is saved.

Alongside it, the workspace stops hiding itself. Past about eight documents a
tab was a badge and one letter, and the only way to reach the ninth was to go
looking. There is now a list of all of them, and an order you choose.

### Added

- **Every open diagram in one list, in the order you put them.** The tab strip
  shows the tabs that fit; past that it was a scroll and a hunt. There is now a
  list of all of them beside the `+`, with each diagram's family, its unsaved
  mark and the one you are in. Drag a tab along the strip to move it, or reach
  the same thing from the list with Alt and the arrow keys, and the order is
  kept. Or sort the lot by name — numerically, so `Untitled 2` comes before
  `Untitled 10` rather than after it — or by which you used last.

### Changed

- **Connections leaving the same side of a box fan out instead of coinciding.**
  A connection used to meet a box in the middle of whichever face pointed at
  the other end, which is right for one connection and wrong for the second:
  five edges leaving a node's underside all set off from the same point, so
  five lines lay on top of each other and five arrowheads landed in the same
  place. The picture said one connection where there were five, and no amount
  of routing afterwards separates lines that never cross. The face is now
  shared out along its length, in the order the far ends lie, so the lines
  spread without crossing on the way — and a single connection still meets the
  face dead centre.

- **A label moves along its own line rather than sitting on top of something.**
  Put a label in the middle of every route and, on a diagram with a few
  connections, that is the end of it. Import a real drawing and the middle of
  one route is the middle of a box, or of the route beside it, and the label's
  plate hides a node's words or another label. Labels now slide along the line
  they name, which is the one direction that never leaves you wondering which
  connection they belong to; stepping off to the side is a last resort. On a
  crowded diagram there is often nowhere clean at all, so the least bad
  placement wins rather than the first one tried.

- **Tab names stop being squeezed down to nothing.** Past about eight
  documents a tab was a badge, one letter and a close button — the strip
  answered "how many are open" while refusing to say which. Tabs now stop
  shrinking while there is still a name to read, and the strip scrolls
  instead: with the wheel, by dragging a tab to its edge, or with the chevron
  that appears over the end that has more behind it.

### Fixed

- **Switching to a diagram that does not parse no longer shows you the last
  one.** Moving from a diagram that draws to one that is broken or empty left
  the previous picture on the canvas: you were in one document, looking at
  another. Keeping the last good picture is right only while you are typing
  into the diagram already on screen, which is now the only place it happens.
  Everywhere else the canvas says which of empty and broken it is.

- **Unticking "arrowheads at both ends" takes the second arrowhead off.** It
  went on and would not come off again, and the file was right the whole time
  — only the picture disagreed, until the next time the source was re-read.
  The same fault took the back arrow off a C4 birel and cleaned up markers
  left over when a document changes family.

- **The light theme colours Mermaid source the way the dark theme does.** It
  had one colour where the dark theme had five: the keyword naming the diagram
  was green and everything else was plain text.

- **Hovering a tab highlights the tab.** The highlight used to take the shape
  of whichever half of the tab the pointer was over, most visibly a small
  block under the × alone.

## [0.4.1-alpha.1] — 2026-08-13

**Diagrams drawn outside a browser now measure their text properly.** If you
pre-render Mermaid to `.svg` files in a build step, or rewrite a document
server-side, this is the release that makes the words fit the boxes.

### Fixed

- **Text measured without a browser was a guess, and is now a measurement.**
  With no canvas to ask — which is the case in Node, and in jsdom — each
  character was sorted into one of four width classes. Across a sample of
  labels that put the median 4.2% out and the worst case 36%: enough to break a
  line in the wrong place and size a box visibly wrong. Widths now come from a
  table measured from the fonts themselves, one advance per glyph, which is
  exact for a typical label. What is left is kerning, on pairs like the "AV" in
  "AVATAR", and it errs wide, so nothing clips.
- **Bold labels were measured as though they were not bold.** The old width
  classes had no notion of weight at all, so every semibold label came out
  narrower than it draws. Measured faces cover both weights the stylesheet asks
  for.

### Documentation

- **`archyne-render` explains the three ways to plug it in** — a preview that
  runs your script, Node before the page is built, or files written ahead of
  time. They are not three tools but three places the code can run, which is
  what decides whether there is a DOM: VS Code's built-in preview and Markdown
  Preview Enhanced are the same recipe. Each is executed by the test suite
  rather than illustrated, so a recipe that stops working fails a build.
- **What rendering a whole directory costs.** Mermaid keeps one parser database
  per diagram family, so parsing is serialised: `Promise.all` over five hundred
  diagrams is correct and no faster than a loop. The README says so, and says
  that the unit to multiply is the process.

## [0.4.0-alpha.1] — 2026-08-13

**Archyne's renderer is now a package you can install.** `archyne-render` draws
a Mermaid diagram as a self-contained SVG string — real geometry, real text, its
own colours inlined — so the picture survives the page that made it. It is not
an alternative to Mermaid: Mermaid still does the parsing, and this draws what
it parsed, with ELK layout and orthogonal edge routing.

Why it matters: every Markdown preview that draws diagrams bundles a library or
shells out to a binary, and none of them offers a hook where a third-party
extension supplies the renderer. Archyne could only ever be _embedded_ — an
iframe and a `postMessage` protocol. It can now be imported.

What Archyne writes has not changed. A file saved by this release is
byte-identical to one saved by the last.

The rest of the release follows from the same work. Making a picture without a
browser meant a node's size had to be _worked out_ rather than assumed, and the
constants that stood in for it were wrong in ways nothing had ever checked — so
auto-layout, the draw.io import and the SVG export all move with it.

### Added

- **`archyne-render` on npm.** Two entry points, because they cost differently:
  `archyne-render` draws a graph you have already parsed and laid out, and runs
  anywhere JavaScript does — no DOM, no Mermaid, no dependencies at all.
  `archyne-render/mermaid` parses and lays out for you, bringing Mermaid as an
  optional peer and ELK lazily. It draws all seven families Archyne edits, and
  refuses a diagram kind it does not know rather than returning half a picture.

### Changed

- **Exporting to SVG gives you an SVG.** The vector download used to be
  html-to-image's capture of the live page: one enormous `<foreignObject>` full
  of HTML, which opens in a browser and nowhere else — not in an `<img>`, not on
  GitHub, not in Inkscape, not in a PDF tool. It is now geometry and text: shapes as
  `<rect>` and `<path>`, labels as `<text>`, and the colours inlined so nothing
  resolves against the page it lands in. PNG and PDF are unchanged, which is the
  right tool for a raster.

- **Nodes are sized by what is written in them.** The layout engine was being
  handed constants — every state 150×46, every entity and class exactly 210
  wide, whatever they contained — so it reserved room for a diagram other than
  the one on screen. Sizes are measured now, which shows up as auto-layout
  leaving the right gaps rather than approximately right ones.

### Fixed

- **A drawing imported from draw.io is no longer packed too tightly.** The
  import works out how much to stretch the original coordinates by asking how
  much room a service needs, and it asked with a node carrying **no name** — a
  question whose answer was 23px short of the truth for every labelled node in
  the file. Nodes could end up overlapping, and spilling out of the subnet they
  belonged to.

- **A C4 element is the height it should be.** Every one of them reserved room
  for the 26px disc that only a _person_ draws.

## [0.3.2-alpha.1] — 2026-08-11

A patch on the terms 0.3.1 set: **what Archyne writes has not changed.** A file
saved by this release is byte-identical to one saved by the last, and the
`%% graph:` comments hold the same things.

What changed is reach. The VS Code extension no longer needs a `.mmd` file to
be useful — a fenced Mermaid block in a Markdown document is editable where it
sits. That is where most Mermaid in a repository actually is, and until now
none of it could be drawn on a canvas without first being moved out of the
document it belonged to.

The other two entries are the release plumbing catching up with itself: `npx
archyne` was handing out a build from before the import subsystem, and the link
the README gives for desktop installers was resolving to the wrong page.

### Added

- **The VS Code extension reaches Mermaid inside Markdown.** A fenced
  ` ```mermaid ` block in a README, an ADR or a page under `docs/` now carries
  an **Open on canvas** action above it, and what you draw is written back into
  that fence — the rest of the document, and the block's own indentation inside
  a list item, left alone. Most Mermaid is not in a `.mmd` file, and until now
  none of it could be edited visually without being moved out of the document
  it belonged to. The command palette has the same action for the block at the
  cursor, and `archyne.codeLens.enabled` turns the lens off.

### Changed

- **`npm install archyne` and `npx archyne` now give you the current
  release.** They were giving `0.1.0-alpha.1`, the build from before the
  import subsystem, because releases were published under the `next` dist-tag
  and `latest` was never moved off the first one. Releases now publish to
  `latest`; `next` is no longer maintained, so pin a version if you were
  relying on it.

- **The [latest release](https://github.com/dariodd/archyne/releases/latest)
  link resolves to a release** rather than to the list of them, which is where
  the desktop installers are. Releases are no longer flagged as prereleases on
  GitHub — that flag is what excluded them — so read the version itself:
  every release so far is an alpha, and says so in its name.

## [0.3.1-alpha.1] — 2026-08-11

A patch, not a minor, and the distinction is the one 0.3.0 drew: **what
Archyne writes has not changed.** A file saved by this release is
byte-identical to one saved by the last, the `%% graph:` comments hold the
same things, and nothing was added to the format. What changed is where
Archyne runs and what it lets you do with the mouse.

It now runs inside VS Code, on the file the editor already has open, and the
extension is published to both registries. Messages in a sequence diagram can
be dragged between rows and into a `loop` or `alt`. Nodes stop shrinking where
their contents stop fitting rather than at a number that could not know what
they hold. An architecture diagram is laid out along the sides it already
names, instead of downwards past them.

Three of the fixes are the same shape, and worth saying together: something
was stated once in the code and then quietly restated somewhere else, where it
went stale. The version in the About dialog, the version the MCP server gave
its clients, and the rule that a host's diagram never reaches `localStorage`.
Each now has one source.

Still alpha, and the caveats under "What is not done" in the 0.1.0-alpha.1
notes all still hold: unsigned desktop builds, a self-assessed accessibility
report, unreviewed translations, no independent security review.

### Added

- **Archyne runs inside VS Code.** Published as `naxeris.archyne` on the
  [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=naxeris.archyne)
  and on [Open VSX](https://open-vsx.org/extension/naxeris/archyne), which is
  where VSCodium, Cursor, Windsurf, Gitpod and Theia look and which cannot
  install from the first. Open a `.mmd` and pick Archyne, and the canvas opens
  on the file the editor already had.

  It is an optional editor, not a replacement: `.mmd` still opens as text
  unless you ask otherwise, and VS Code keeps owning the document, so the
  dirty dot, undo, save and the diff against `HEAD` are the ones already
  there. The extension never writes to disk itself.

  Inside it, Archyne withdraws the controls that are no longer its own —
  Save, Save as…, Open, Reload from disk, New diagram, Rename, Duplicate and
  the document tabs. The line is not "hide the file menu" but between binding
  to a file and editing the diagram in front of you: templates, import,
  export and everything on the canvas stay, because VS Code saves whatever
  comes out of them. `Ctrl+S` and `Ctrl+O` reach VS Code rather than being
  intercepted — a hidden Save button beside a live `Ctrl+S` would be the same
  contradiction, only harder to see.

- **The embed protocol gained a second transport**, which is what the
  extension is built on. The messages are unchanged — `load`, `getCode`,
  `export` in, `ready`, `change`, `code`, `exported` out — and only the pipe
  differs: inside a webview there is no framing page to answer, and the
  extension host sits behind `acquireVsCodeApi()` instead.

  Pages that embed Archyne in an iframe are unaffected, default-deny origin
  allowlist included. The webview does not carry one and does not need one: it
  is the top document, nothing may frame it, and there is no second candidate
  an allowlist could exclude. What guards it is the extension's
  `localResourceRoots` and the page's own policy.

- **A message is dragged to where it goes, into a loop or out of one.**
  Reordering was two buttons in the inspector moving one row at a time, which
  is a poor way to say "this one happens inside the retry" — and on the canvas
  the arrows were the one thing that could not be picked up and moved. Each
  message now carries a grab strip: drag it and the rows part to show where it
  will land, the frame of the `loop` / `alt` / `opt` it would fall into
  lights up and opens to take it, and dragging past the closing row carries it
  back out.

  Containment is not a second thing to maintain — blocks live in the same
  statement stream as an opening row and a matching `end`, so landing between
  the two _is_ what puts a message inside one. The gesture writes nothing
  until it is dropped, Escape abandons it, and a plain click still selects the
  arrow rather than nudging it, so the strip adds a gesture without taking
  one away.

### Fixed

- **A host's diagram no longer reaches `localStorage`.** "In embed mode the
  host owns the data — never touch localStorage" is a rule the workspace
  states about itself, and it enforced it by looking for `?embed=1`. A VS Code
  webview has no query string to carry that flag, so the check answered no and
  the file was copied into Archyne's own storage — the copy that then showed,
  briefly, the next time it opened. One predicate now answers for both kinds
  of embedding, and the splash is held until the host's document arrives
  rather than another being drawn first.

  A webview is also bound to one document, so the tab strip is gone there for
  a reason that was not cosmetic: switching to a second document sent that
  one's text back as an edit to the file the host still had open.

- **Archyne says which version it is.** The About dialog reported `0.1.0`, and
  had done since that really was the version — through 0.2.0, 0.2.1 and
  0.3.0. The MCP server introduced itself to every client with the same stale
  string, so an agent's logs named a version that had not been current for
  three releases. Both now report the one that shipped.

- **A node stops shrinking where its content stops fitting.** The handles
  stopped at a flat 48×28 for every node in the app, so a box with a 44px icon
  and a two-word name dragged to that size simply cut both off — the floor was
  a single number that could not know what any particular node was carrying.
  It is now measured from the drawn element as the gesture starts, and the
  typed width and height in the inspector are raised the same way, so the two
  controls for one property can no longer disagree.

  The two directions are settled differently, and deliberately. The narrowest
  the content goes is a fixed number, so width gets a hard stop during the
  drag. How _tall_ the content needs to be depends on how wide the box is — a
  label taking four lines at 54px takes one at 250 — so a height stop would
  have to move mid-gesture, and React Flow picks which way to apply a clamp
  from the sign of the vertical travel, which is zero on a horizontal drag:
  a rising `minHeight` there comes out subtracted, and the node ends up with a
  negative height. So height snaps back on release instead, which also leaves
  a wide flat box reachable, since at that width it fits.

- **An architecture diagram is laid out along the sides it already names.**
  `architecture-beta` has no direction statement; what it has is a side on
  every end of every edge, and `web:R --> L:db` says db stands to the right of
  web. Auto-layout ignored those and laid the graph downwards anyway, so the
  edge had to leave rightwards, drop past its target and come back into its
  left face, passing behind the very node it pointed at — the starter diagram
  arrived with its one arrow looking detached, the line ending on one side of
  the box and the arrowhead sitting on the other. The sides were the layout
  all along. The dominant axis decides, because one graph gets one direction,
  and every other family answers that it has stated nothing and keeps the
  direction it came with.

## [0.3.0-alpha.1] — 2026-08-10

A minor bump rather than a patch, for a reason that outlives the feature
list: what Archyne _writes_ changed. Every picture now carries its size and
`constraint: "on"`, a new icon carries `fill:none,stroke:none`, and states,
classes and entities keep the `style` statement they were quietly losing on
save. A file written here is still ordinary Mermaid and still opens in the
version before this one — but it is not byte-for-byte the same file, and a
patch would say nothing had happened.

The work itself is about the two views agreeing. An icon that looked right
on the canvas arrived in the Mermaid Live Editor as a 200×16 smear; a type
size was stored and never drawn; a colour was read, ignored and then written
back out as nothing. Each of those was the canvas and the file telling
different stories, which is the one thing a local-first editor cannot do.

Alongside it, the families were levelled up to each other: every node is
renamed by double-clicking it, labels hold a second line where mermaid
allows one, and the same row of colour controls serves four diagram kinds
instead of one. Where a family genuinely cannot follow —
`architecture-beta` accepts neither `<br>` nor `style` — it is left out and
said so, rather than given something that would write a file it could not
reopen.

Still alpha, and deliberately: the caveats under "What is not done" in the
0.1.0-alpha.1 notes — unsigned desktop builds, a self-assessed accessibility
report, unreviewed translations, no independent security review — are all
still true. This publishes under `next`, as every release since 0.2.0-alpha.1
has.

### Added

- **A loop in a C4 or architecture diagram says what will become of it.**
  Both families accept a connection from a node to itself — it parses, and
  mermaid renders it without complaint — and both then draw an arrowhead and
  a label at the corner of the box rather than a loop. The file is right and
  the canvas here draws the loop, so the edge is made and a note says where
  the two part company. Not a refusal: refusing valid mermaid is not ours to
  do. Not a nag either — it is said when one is drawn, not when a file
  carrying one is opened.

- **Colours and a type size, in every family that can hold them.** Only a
  flowchart shape had anywhere to keep a `style <id> …` statement, so a state
  diagram or a class diagram that arrived with colours was parsed, drawn
  plain, and written back out without them — the file lost what it came with.
  States, classes and entities now read, draw and write their own, through
  the same row of controls rather than four copies of it.

  Which families those are was settled by asking mermaid's parsers, not by
  guessing: `style` is accepted in flowchart, state, class and ER diagrams,
  and `architecture-beta` has no such statement at all — which is why a
  service is not offered the row. C4 has a syntax of its own
  (`UpdateElementStyle`) and is left for its own change rather than bent into
  this one.

- **An icon is asked the same question everywhere.** A flowchart picture had
  a "No frame" tick box and an architecture service a "Look" menu — one
  choice, two spellings. Both are now the menu, in the same words: a box with
  the icon in it, or the icon alone. What reaches the file still differs,
  `fill:none,stroke:none` against the `look` in the graph comment, because
  `architecture-beta` has no `style` to write; the question does not.

- **Every node is renamed by double-clicking it.** It was flowchart shapes
  alone: in the other six families the only way to change a label was to find
  the field in the inspector. States, entities, classes, services, C4
  elements, participants, notes and containers all take the same editor now,
  lifted out of `ShapeNodeView` rather than copied into each of them.

  The field is laid over the words rather than put in place of them: these
  nodes are mostly the size of what they hold, so a field with a width of
  its own is a node that changes shape the moment it is double-clicked —
  which it did, in seven families out of eight. The text stays in the
  layout, unseen, holding the box open, and the field sits on top of it. No
  border either, for the same reason; an outline is drawn without taking
  room.

  A second line comes with it, where mermaid will have one. Its parsers were
  asked rather than assumed: `<br>` is accepted in flowchart, state, class,
  ER, sequence and C4 labels, and rejected outright by `architecture-beta` —
  so a service is renamed one line at a time and Shift+Enter there has
  nothing to do but finish. On a table node it is the title that is typed
  into, not the rows: attributes, members and methods have a syntax of their
  own and the inspector already takes it.

- **A node's label has a type size.** A number in pixels beside the three
  colours, written as `font-size:NNpx` — which is a label style in mermaid's
  own reckoning, so a size chosen here is a size every reader of the file
  draws with. Back at the default the declaration comes out again rather
  than being spelled on every node: 12px written down is 12px nobody chose.

- **Shift+Enter puts a label on a second line.** Mermaid holds a second line
  as `<br>`, which is right for the file — every other tool reading it draws
  two lines too — and wrong for a text field, where it is markup standing
  where a line break should be. Both editors now show the lines and write
  the `<br>`: on the canvas, Enter still ends the rename and Shift+Enter
  makes the line; in the inspector the label field is a proper multi-line
  one, where Enter has nothing to submit and simply makes the line.

  The field takes exactly the room the text takes, at one line or at four,
  so renaming an unframed node — which is the size of what it shows — does
  not make it grow while you type. That cost the field its border, which is
  now an outline: an outline is drawn without taking room.

- **An icon arrives without a frame around it.** Mermaid draws a rectangle
  tight around an image node, taking its fill and border from the node's own
  style, and around a logo that box is noise. Choosing a picture now writes
  `fill:none,stroke:none` — ordinary Mermaid, not a private flag, so the icon
  stands bare in the Live Editor as well as here — and clearing the picture
  takes those back off, since a node with no picture and no frame is a node
  you cannot see. The "Look" menu overrides it either way, and a frame put
  back by hand survives the next edit to the node.

  An unframed picture is also the size of what it shows. A picture does not
  grow the box it is drawn in — that rule stands, and a node's size is the
  author's — but with no frame there is no box, and 160×54 of nothing around
  a 60px logo is not a size anybody chose either: it is where the selection
  outline stood and where the edges arriving at it stopped. So that node
  shrinks onto its picture and its label, the way a bare service node
  already did and the way mermaid draws the same node. Dragging a handle or
  typing a size still wins, and "Auto size" gives the fitted one back.

### Fixed

- **An icon on a flowchart node drew as a smear everywhere but here.** The
  node looked right on the canvas and arrived in the Mermaid Live Editor as
  a 200×16 rainbow bar. Mermaid draws an image shape at the picture's
  _intrinsic_ size, which for an icon set is the `width: 1.25em` in the SVG
  — about 20×16 — and then, whenever the node has a label, widens it to the
  flowchart wrapping width of 200px and stretches it to fit with
  `preserveAspectRatio="none"`. Archyne wrote neither a size nor a
  constraint, on the principle that a file should not carry values nobody
  chose; the principle was right and the conclusion was wrong, because the
  canvas fits every picture with `object-fit: contain` and so does choose
  one. `w`, `h` and `constraint: "on"` are now written for every picture,
  which is what makes Mermaid derive the width from the height and the
  picture's own ratio rather than from the wrapping width. An `icon:` node,
  which Archyne never writes and only hands back, still gains nothing it did
  not arrive with.

- **The canvas ignored every text style but the colour.** `styleProps` read
  five declarations, and mermaid puts eighteen on the label — so a file
  carrying `style a font-size:22px` was parsed, kept, and written back out
  intact while being drawn at 12px like everything else. The type size, the
  weight and the italic are now drawn as well as stored, which is also what
  makes the new field above show its effect rather than only its number.

- **Renaming a node took its picture away while you typed.** The editor
  replaced the whole label block, and the picture was part of it — so a node
  with an icon lost the icon for the length of the rename, and an unframed
  one collapsed to a lone text box floating where the icon had been. The
  field now stands in for the words only, and the picture stays where it is
  — taking exactly the room the name took, since a node with no frame is its
  own contents and a field wider or taller than the text would be a node
  that resized itself the moment you started typing.

- **A connection let go anywhere on a node connects to it.** React Flow
  finishes one only within `connectionRadius` of a connection _point_, and
  that is a distance from a point — so whether the middle of a node counted
  depended on how big the node happened to be. Released dead centre, a
  flowchart box connected and an architecture service, twice the size, did
  not: the same gesture, two answers, for a reason nobody can see. The whole
  node is now a target, as it is in draw.io.

  Not the node it came from, and not a group. With the whole node a target,
  a drag that wandered back over its own node would leave a loop behind, and
  a container covers most of the canvas — every drag ending in open space
  inside one would connect to the container. Both are still reachable by
  their own connection points, which is where meaning to do it looks like
  meaning to do it.

- **One `SideHandles`, not two.** The architecture views kept a private copy,
  identical to the shared component down to the comment above it. Identical
  today; two things that stop being identical the first time either is
  touched — and the shared one had just been touched.

- **The connection points are shown when they are wanted.** Four dots on
  every node, at every moment, sitting over the labels and the icons they
  were meant to serve — on a node drawn as an icon, on top of the icon. They
  now appear on the node under the pointer, on the selected node, and on
  every node while a connection is being dragged, that last because the node
  you are aiming at is nowhere near the pointer when the drag starts.
  Finishing one never depended on hitting a dot: the connection radius is
  38px, so a line released near a node takes its nearest point.

- **An edge from a node to itself toured the diagram.** `bestSides` picks the
  two faces a connection uses by comparing the node centres, and for one box
  against itself every difference is zero — so it answered "leave the bottom,
  arrive at the top", which is a request to get from under the node to above
  it. The router obliged: down past the label, out through the wall of the
  enclosing group, and back up. A loop now uses two _adjacent_ faces and the
  corner between them, so it sits against the top-right of its node, squared
  off and hopped like every other connection here. An architecture diagram
  writes its faces into the file, and a loop takes those when it can —
  `db:B --> L:db` goes round the bottom-left — falling back only when they
  name two opposite faces, which is the request that produced the tour.

- **The colour row held three different heights.** "Reset" carried a rule of
  its own, written before the shared `.mini` existed and left behind when it
  arrived: 11px of dimmed text in a 23px box, next to 29px fields and 26px
  swatches. The row's own rule is gone, so the button is the one used
  everywhere else, and the swatches and the buttons are told the height a
  field in this panel comes out at. Four controls, one line.

- **Three blocks of the inspector sat 12px left of everything else.** The
  panel has no inset of its own — each row carries one, so a colour swatch
  and a text field line up down a single edge — and `.field-hint` and the
  align-and-distribute pane came from the dialogs, where the modal body
  supplies it. The hint under the picture field, and the whole selection
  panel, were flush against the edge of the panel. Every tick box was 4px out
  in the other direction, on the browser's own checkbox margin.

## [0.2.1-alpha.1] — 2026-08-10

Work on the editing surface itself: the source panel becomes an editor you
can size and read, and three defects in how icons behave are fixed — one of
which meant that clicking an icon sometimes did nothing at all.

Still alpha, and deliberately: the caveats under "What is not done" in the
0.1.0-alpha.1 notes — unsigned desktop builds, a self-assessed accessibility
report, unreviewed translations, no independent security review — are all
still true, and a version that lands on `npm i archyne` by default should
not carry them silently. This publishes under `next`, as 0.2.0-alpha.1 did.

There is no 0.2.0 release: that number, along with 0.2.1-rc.0, was taken on
npm by a publishing rehearsal in the days before the repository was
recreated, so the 0.2 line continues at 0.2.1 instead.

### Added

- **The side panel can be resized.** 380px is a reasonable guess and it is
  only ever a guess: a wide diagram wants the canvas, and reading somebody
  else's Mermaid wants the code. The divider between them is draggable, and
  a real `role="separator"` with a value rather than a bare div with a mouse
  handler — arrow keys move it, Home or End put it back, and so does a
  double-click. The width is remembered.

  Fitting that width to the window is left to the stylesheet's `clamp()`
  rather than done by rewriting the stored number on every resize, so a
  panel dragged wide on an external monitor narrows to fit the laptop and is
  itself again when the monitor comes back.

- **The code has a type size, as in any editor.** `Ctrl+=` and `Ctrl+-`,
  `Ctrl+wheel`, or the `A−`/`A+` buttons above the editor; `Ctrl+0` returns
  to the default. It is stored rather than left to the browser's zoom
  because zooming the page also zooms the canvas, and the point is to read
  the code without shrinking the diagram. Three spellings of the same press
  are bound, since on an Italian keyboard `+` is a shifted key and `=` is
  not where a US layout puts it.

- **Formatting, on `Shift+Alt+F` or the Format button.** Deliberately
  whitespace only: indentation per block depth, trailing spaces dropped,
  runs of blank lines collapsed. Mermaid does not care about indentation, so
  a formatter that only touches it cannot change what a diagram draws, while
  one that rewrites statements could — and a formatter that occasionally
  changes your diagram is one nobody dares press twice.

  Block keywords are scoped to the family that defines them: `opt` opens a
  block in a sequence diagram and is a perfectly good node id in a
  flowchart. The output matches what the app's own serializers emit, so
  formatting a file and then dragging a node in it do not produce rival
  diffs, and running it twice changes nothing the second time.

- **The `%% graph:…` sections are folded away by default.** They are how a
  diagram keeps its arrangement in a file that has to stay valid Mermaid:
  written by the app, never edited by hand, and occasionally enormous — a
  single `graph:icons` line can carry a whole imported SVG. Folded rather
  than hidden, into one line that names what it holds, because the file is
  the source of truth and a section you can open is a section you can check.
  Opening it is remembered.

  Every edit made on the canvas replaces the whole document in the editor,
  which discards its folds — and the edit that does so is very often a drag
  rewriting `graph:positions`. The fold is re-applied after each of those,
  so the section does not spring open the first time a node moves.

- **The icon picker says which icon is under the pointer.** A search for
  "postgres" answers with the same logo from four collections, told apart
  only by name, and the name was in a `title` attribute — a second of
  hovering, and nothing at all for the keyboard.

### Fixed

- **Picking an icon sometimes did nothing.** `IconView` draws its SVG
  through `innerHTML`, so every re-render replaced the icon's `<svg>` node —
  and a browser only fires a `click` when the press and the release land on
  a node that is still in the document. Any re-render between mousedown and
  mouseup therefore ate the click: the icon you clicked was not applied, in
  the picker and in the shapes palette both, with no error anywhere. The
  component is memoised and its markup kept stable, and the case is now
  covered by a browser test that clicks the ordinary, fast way — hovering
  first and then clicking quietly avoids the bug and proves nothing.

- **The picker's icons were browser default buttons.** The only rules for
  them were the palette's, so everywhere else they fell through to the
  system button: in a dark interface, a grey slab with a white outset border
  stretched to the full width of its grid column, 197px of chrome around a
  26px icon. The grid is now sized for the dialog it is in rather than
  inheriting a 170px palette's four columns, and "Choose icon…" is drawn
  like the two import buttons beside it instead of being the odd one out.

- **A picture on a flowchart node hung out of its shape.** Mermaid's image
  shape puts a 60px picture and a label inside a box 54px tall, and the
  block holding them had no height to be measured against, so the picture
  spilled 13px out of the top and the label 19px out of the bottom. The
  picture is now fitted into the shape — the shape is not grown around the
  picture, since a node's size is the author's — and a node resized smaller
  than its picture shrinks the picture rather than letting it escape again.
  The button that changes that picture also shows it, which it never did.

- **The shapes palette no longer changes width with the diagram type.** The
  architecture palette gave itself 200px against everyone else's 170, so
  choosing "Architecture" from the kind menu widened the left column and
  shoved the canvas sideways mid-edit. The columns hold still across a
  change that is about the diagram rather than about the window.

- **The icon controls line up with the fields around them.** The inspector
  puts its 12px inset on each field rather than on the panel, and the row of
  icon buttons did not carry it — so it started 12px to the left of every
  input above and below it, and sat flush against the field it belongs to.

## [0.2.0-alpha.1] — 2026-08-10

A minor bump rather than a patch: this adds a whole import subsystem — six
foreign formats, each previewed before it lands — a PDF export path, and a
multi-diagram workspace, which the 0.1.0-alpha.1 notes listed under "what is
not done". Still alpha, and the caveats in that section still stand except
where this release names them fixed.

### Added

- **Line breaks in a label are drawn as line breaks.** A Mermaid label holds
  more than one line as `<br>`, and Mermaid's own parser hands `&` back as
  `&amp;` once a label contains any markup — and the canvas was drawing both
  as characters. A node that should have read "Route53 / Cloudflare / DNS &
  Protezione DDoS" over two lines instead _said_
  `Route53 / Cloudflare<br>DNS &amp; Protezione DDoS` on one. It affected
  hand-written diagrams too, but an import produces such labels by the dozen,
  so every imported diagram looked broken.

  Deliberately not `dangerouslySetInnerHTML`: diagram text is untrusted — it
  comes from files, from imports, and from agents over MCP — so the string is
  split into lines and the handful of named entities decoded, and everything
  else stays literal text.

- **The import preview lets you overrule the family it chose.** Detection is a
  guess: a PlantUML file could be a sequence, class or state diagram, and a
  DOT file could be a graph or a class model. Where a source can be read more
  than one way the preview offers **Read as** and converts again, so the
  choice is made by whoever knows, and seen before it lands.

- **A cloud import keeps the arrangement it was drawn in.**
  `architecture-beta` has no coordinates, so the converter was throwing the
  geometry away and leaving the whole drawing to a layout engine — a wide
  diagram of subnets came back as a tall column with its connections crossing
  it. But Archyne's own `%% graph:positions` comment is read for _every_
  diagram family, not just flowcharts, so the places are kept there and the
  import opens looking like the file it came from. Groups keep their size too;
  a service keeps only its position, because it sizes itself around its own
  name and the box it happened to occupy in draw.io cropped that off.

- **Both preview panes are the same instrument.** The canvas is React Flow,
  which brings wheel-zoom, drag-to-pan and a fit button; the Mermaid rendering
  was one fixed picture in a scroll box with a pair of percentage buttons
  bolted beside it. Switching between the two meant switching how you look at
  things, which is a poor thing to ask of somebody comparing them. The
  rendering now pans and zooms with the same gestures — the wheel zooms about
  the pointer rather than about a corner — and its controls sit where React
  Flow's do and do the same three things.

- **The canvas components no longer reach for the open document.** The
  editor's edge components read `useGraphStore` directly to route a
  connection, which quietly meant _the_ open diagram. That was invisible until
  something else wanted to draw a canvas — the import preview shows a diagram
  that has deliberately not been loaded, so every connection came out missing.
  The graph now arrives through a context: the editor provides none and the
  store is used exactly as before, while a preview provides a static one and
  is read-only by construction, since a static graph has nowhere to put an
  edit. The preview draws with the editor's own router as a result — the same
  orthogonal paths, the same fan-out where several connections share a pair,
  the same hand-routed corners — instead of the stand-in that curved lines
  across the diagram.

- **A cloud drawing is imported as an architecture diagram.** A VPC with
  subnets and a database is not a flowchart, and reading it as one threw away
  the part that makes it legible: the icons. A draw.io file drawn with AWS,
  Azure, GCP or Kubernetes stencils now becomes `architecture-beta`, with the
  stencil turned into one of the 16 600 vendor icons already in the build,
  containers as groups, and each connection anchored on the side the other
  end actually lies — the only layout information that format can hold.

  Two things the grammar insists on, found by looking at the preview rather
  than by reading a specification: `architecture-beta` ids must be lower case,
  and a label takes letters, digits, spaces and underscores and nothing else,
  so `Amazon VPC (10.0.0.0/16)` would otherwise fail the whole document. The
  bracketed detail is dropped and the rest cleaned.

- **The preview shows the canvas, the render and the code.** It opens on a
  read-only Archyne canvas built from the same node components the editor
  draws with — so it is not an approximation of what you will get, it is what
  you will get — with React Flow's own zoom and pan for judging a large
  drawing. Two buttons switch to Mermaid's own rendering and to the generated
  source. The **Read as** control is always shown rather than only when there
  is a choice, because what it decided is worth stating even when it is the
  only option.

- **Every import is previewed before it lands.** A conversion is lossy by
  construction, and it was landing on the canvas before anyone could judge it
  — replacing what was on screen, with the caveats going by in a stack of
  toasts. The importer now runs first and puts its result up: the diagram
  drawn by Mermaid's own renderer, what family it became, the counts, and each
  caveat that applies — pages skipped, elements with no equivalent, a drawing
  that looked like a different sort of diagram. A button flips the pane to the
  generated Mermaid. Cancel costs nothing, because nothing has been placed.

  It covers every route in: the Import action, the fallback file input, and a
  file the desktop shell hands over. A `.mmd` is placed straight away — there
  is no conversion to check, so a dialog would only be in the way.

- **Import is its own action, and the diagram family is read off the file.**
  Converting a `.drawio` was hiding behind **Open**, which was the wrong word
  for it: opening a file means editing it and saving it back, and an import is
  never written back. **Import…** now sits in the overflow menu with its own
  file filters, and Open offers only what Save writes. Content still decides
  what a file is, so Open on a foreign file keeps working rather than
  reporting that it is not valid Mermaid.

  Each importer also chose one target family and stayed there, so a PlantUML
  class diagram was refused and a DOT class model came across as boxes full of
  pipe characters. The three _text_ formats say what they are, so now the
  family is read off the file:

  - **PlantUML class diagrams** become Mermaid class diagrams — classes with
    their fields and methods, `<<interface>>`/`<<abstract>>`/`<<enumeration>>`
    annotations, generics, packages as namespaces, and the extension,
    composition, aggregation and dependency relations with their cardinalities.
  - **PlantUML state diagrams** become `stateDiagram-v2` — states,
    transitions with labels, `[*]` at both ends, `<<choice>>` pseudostates and
    composite states as nested blocks. A composite named by a transition
    before it is opened now _becomes_ that state rather than appearing twice.
  - **Graphviz record labels** become a class diagram. A pipe-separated
    `record` label is how doxygen draws UML, and `dir=back` — its idiom for
    inheritance — is honoured so the arrow does not gain a second head.

  The three _drawing_ formats do not say what they are: draw.io, Visio and
  Excalidraw put every kind of diagram on one canvas. Those still import as
  flowcharts, but a draw.io file is checked for the tell-tale styles and one
  that looks like a sequence, ER or class diagram says so on import instead of
  leaving you to work out why it arrived as boxes.

- **Four more formats can be opened: SQL DDL, PlantUML, Visio and
  Excalidraw.** With draw.io and Graphviz that makes six, all through one
  sniff-and-dispatch point, all producing an ordinary Mermaid document, and
  none of them ever written back to.

  - **SQL DDL** (`.sql`, `.ddl`) becomes an **ER diagram** — the one import
    that is not a flowchart. Tables are entities and columns are typed
    attributes, and a foreign key's cardinality is read off the constraints
    rather than guessed: many at the child end unless the column is unique,
    optional at the parent end when it is nullable, and identifying only when
    the key is part of the child's own primary key. Dialect-agnostic, and
    shallow on purpose — views, triggers, grants and indexes are stepped over,
    so a whole `pg_dump` opens rather than a hand-trimmed excerpt. Constraints
    added afterwards by `ALTER TABLE`, which is how a dump always writes them,
    count the same as inline ones.
  - **PlantUML** (`.puml`, `.plantuml`, `.iuml`, `.wsd`) becomes a **sequence
    diagram**, and only that. PlantUML is a dozen languages behind one pair of
    markers; a class, state or component diagram is refused _by name_ instead
    of being half-converted into something that has to be checked line by
    line. Participants, messages and arrow styles, activation, notes and the
    `alt`/`opt`/`loop`/`par` blocks all come across.
  - **Visio** (`.vsdx`) is read out of its package: shapes and their text, the
    shape each master suggests, literal colours, the `<Connects>` table as
    edges, and the geometry — centres in inches measured up from the bottom of
    the sheet, turned into corners in pixels measured down from the top. This
    is the first format that is not text, so a binary file now travels from
    the picker to the importer as bytes rather than as UTF-8 that has already
    destroyed it.
  - **Excalidraw** (`.excalidraw`) gives up its boxes, ellipses and diamonds
    with the text bound to them, the arrows its bindings name — not the ones
    that merely look attached — frames as containers, and the positions.

- **Graphviz DOT files can be opened.** `.dot` and `.gv`, directed or not,
  `strict` or not. Unlike draw.io there is almost nothing to lose in the
  crossing — DOT describes a graph rather than a drawing, exactly as Mermaid
  does — so nodes, edges, shapes, colours, `rankdir`, edge labels, line styles
  and `cluster_*` containers all come across, while plain subgraphs stay
  invisible as they are in Graphviz. A graph with no coordinates is laid out
  with ELK; one that has been through `dot -Tdot` keeps the positions it
  already has.

  The point is the DOT nobody writes by hand: `terraform graph`,
  `go mod graph`, doxygen, dbt and most build tools emit it, and until now it
  was something you squinted at in whichever viewer was nearest. The grammar
  is small enough to parse properly, so there is a tokeniser and a
  recursive-descent parser rather than regular expressions, which come apart
  on the first quoted brace — and a generated file is full of quoted braces.

- **draw.io files can be opened.** Archyne could read exactly one format,
  which is a hard thing to ask of somebody with a folder of `.drawio` files
  and no way in. `Open` now takes them — both the plain and the compressed
  form, and the `.xml` older versions write — and converts them to a Mermaid
  flowchart: boxes, labels, shapes, colours, connections with their labels and
  line styles, swimlanes and containers as subgraphs, and the geometry, which
  goes into `%% graph:positions` so an imported diagram opens where it was
  drawn instead of being re-laid-out. Hand-routed corners come across too.

  It is a migration and not a mirror, and says so: a file with several pages
  converts the first and tells you, anything with no Mermaid equivalent is
  counted rather than dropped in silence, and the fourteen vertex shapes are
  matched as closely as draw.io's thousands allow. Two details worth their
  own line: node ids are named after the labels, because generated source
  nobody can read defeats the point of importing into Mermaid at all; and a
  pale draw.io fill is given dark text, because those palettes are drawn for
  black-on-white and the labels were otherwise invisible on Archyne's canvas.

  **The file it came from is never written to.** An import arrives unbound —
  no path, no handle — so Save is Save-as into a new `.mmd`, and a `.drawio`
  cannot be replaced by Mermaid its own editor could not open.

- **PDF export, and export straight to the clipboard.** PNG and SVG covered
  the web and the design tool; the formats a diagram is actually filed in —
  a report, a slide deck, something printed — were left to the user to
  convert. Export now offers PDF as a third format: one page, either cut to
  the diagram or centred on A4 or Letter, turned landscape when the diagram
  is wider than it is tall, and never enlarged to fill a sheet it does not
  need. Alongside it, **Copy image** puts the diagram on the clipboard ready
  to paste, and copies the markup instead when the format is SVG.

  The page holds the diagram as a losslessly compressed image at the chosen
  quality, not as vector paths: vector would mean translating the canvas to
  PDF drawing operators and embedding a font subset for every label, and the
  two libraries that do it are together larger than the whole initial bundle.
  3× is 288 dpi and prints cleanly; SVG stays the answer where the artwork
  has to scale without limit. The writer is Archyne's own — no dependency was
  added, and it is fetched only when someone exports a PDF, so the initial
  bundle is unchanged.

- **A multi-diagram workspace.** There was one `graph:code` key in
  localStorage, so opening a second diagram replaced the first and working on
  five meant five browser tabs. Documents now live in their own keys with a
  small index, shown as tabs under the canvas, and an existing single-document
  diagram is migrated on first load. Three things move with the document
  rather than the window: its file binding, its undo history, and the meaning
  of "New diagram" — which used to overwrite what was open.
- Group width and height can be typed in the inspector, so resizing no longer
  requires dragging a handle (WCAG 2.5.7).
- The single-key shortcuts `C` and `?` can be switched off from the overflow
  menu, remembered across sessions (WCAG 2.1.4).
- Opening a file lands in a new document rather than replacing the one on
  screen, unless that one is an untouched scratch.
- The unsaved-changes guard covers every document, not just the one on
  screen.
- **Open files are watched for changes made outside the app.** The MCP server
  writes `.mmd` files straight to disk, so an agent asked to restructure a
  diagram edits the file the editor has open — and the editor kept showing the
  version it read at open time until the next save quietly overwrote the
  agent's work. A changed file now lands on the canvas within a couple of
  seconds, including for documents open in other tabs of the workspace.
  A document with unsaved changes is never overwritten: the change is
  announced and the work stays, with **Reload from disk** in the overflow menu
  as the way to the other version.
- **Edges can be routed by hand.** Selecting an edge puts a handle in the
  middle of each segment; dragging one out of the line makes a corner, which
  can then be moved, double-clicked away, or typed as numbers in the
  inspector. The corners live in their own `%% graph:waypoints` comment,
  keyed by the edge's endpoints rather than by its index — inserting a line
  above an edge renames it, and the corners would otherwise follow the wrong
  connection. Straightening an edge takes the comment out of the file with
  it.
- **Nodes can be resized, not only groups.** Flowchart shapes, sticky notes,
  states, ER entities, classes, architecture services and C4 elements take
  drag handles, width and height fields in the inspector, and an
  **Automatic size** button — resizing is otherwise one-way, since nothing
  about a 300×90 box says what it would have been. The size travels in the
  positions comment beside the coordinates, and only for nodes that were
  resized on purpose: writing every node's measured size would bloat the
  comment and freeze each label at whatever width it happened to render at.
  Notation keeps its own size — a junction is a dot, a fork bar is a bar, and
  a sequence participant's geometry belongs to the overlay.
- **Alignment guides while dragging.** Lines appear as a node lines up with
  another's edge or centre, and the node snaps onto them — including onto
  positions the 12px grid cannot reach on its own. Dragged groups do not
  align to the children they are carrying, and a node inside a group can
  still align to one outside it: this arithmetic is a delta, and a delta
  means the same thing in every coordinate system.
- **Align and distribute.** With two or more nodes selected the inspector
  offers the six alignments and, from three, evens out the gaps along either
  axis. Dragging gets two boxes nearly level; arithmetic gets them level —
  and this is another way to arrange a diagram without dragging anything.

### Changed

- Toasts pause while the pointer is over them or focus is inside, and resume
  with the time each had left rather than restarting (WCAG 2.2.2).
- The canvas region announces the diagram's `accTitle`, its shape in numbers,
  the author's `accDescr`, and where the readable Outline is.

### Fixed

- **Exported diagrams had solid black boxes.** `html-to-image` inlines
  computed styles for HTML elements only and copies no stylesheets, so the
  rule painting node shapes was absent from the capture and every shape fell
  back to the SVG default fill. The export now carries those rules with it,
  read from the live stylesheet so they cannot drift.
- The preview tab grew past the panel that contains it, overlapping the
  inspector and snapping back on the way to another tab.
- The preview reserves its scrollbar's width, so the diagram no longer shifts
  sideways as the scrollbar appears.
- **The editor no longer reports the store's own edits back as typing.**
  Dragging a node rewrites the positions comment, which pushed new text into
  CodeMirror, which called `onChange` — so the store recorded an undo entry
  for an edit nobody made and re-parsed 400ms later. Re-parsing identical
  code is invisible, except that it rebuilds every node from the source: a
  drag started within that window was thrown away mid-gesture.
- **A selection survives the re-parse it triggers.** Any position-only edit
  rewrites the positions comment, which schedules a re-parse; the rebuilt
  nodes came back unselected. Moving a node with the arrow keys therefore
  deselected it a moment later and the next press did nothing.
- **The keyword naming the diagram now meets AA in the light theme.**
  CodeMirror's default colour for it, `#008855`, measured 4.05:1 on the
  active line and 4.18:1 on the editor background, against a 4.5:1 floor —
  so the first line of every document failed. It is `#00704a` now, 5.52:1
  and 5.70:1. It had been that way since the light theme existed;
  `axe-core` 4.13.0 is simply the first version to report it.

### Security

- **Every dependency advisory is closed.** `ip-address` 10.4.0 clears
  GHSA-mwp4-54f8-5fhr, a high reaching the tree through the MCP SDK's
  `express-rate-limit`, which the advisory gate had been failing on;
  `hono` 4.13.1 closes twenty-eight; `dompurify` 3.4.13 the detached-subtree
  XSS; and `mermaid` 11.16.1 five against the renderer — prototype pollution
  through the configuration APIs and architecture diagrams, CSS injection
  into siblings of the diagram, and the XY-chart and radar loops. The gate
  reports no advisories at all, in any severity.
- These are lockfile changes: the ranges in `package.json` already admitted
  every one of them, so an install of this package from the registry
  resolved the fixed versions regardless. What the lockfile governs, and
  what this therefore does change, is the desktop installers and CI.

## [0.1.0-alpha.1] — 2026-08-01

First public release, deliberately labelled alpha: the editor is complete
enough to be useful and the surrounding project is honest about what has and
has not been verified, but nothing here has been exercised by anyone other
than its author.

### The editor

Two-way sync between a canvas and Mermaid source, across seven diagram
families — flowchart, state, ER, class, sequence, `architecture-beta` and C4.
Structural edits regenerate the text; dragging a node rewrites only the
trailing `%% graph:positions` comment, so a diagram stays valid Mermaid that
GitHub, Notion and `mermaid-cli` all render, while hand-arranged layout
survives save, reload and rewrites by an LLM.

Families with no visual editor — `gantt`, `pie`, `mindmap` and the rest —
open read-only rather than being rejected, with the source fully editable.

Also: undo/redo over code snapshots, copy/paste with id remapping, ELK
auto-layout in a web worker, PNG/SVG export, `.mmd` open and save-in-place
through the File System Access API, a command palette, a template gallery,
and roughly 13 000 searchable vendor icons bundled for architecture diagrams.

### Ways to run it

- The hosted demo at <https://archyne.github.io/archyne/>
- `npx archyne`, which serves the build locally with no clone and no
  dependencies of its own
- Desktop builds for Windows, macOS and Linux, attached to this release —
  **not code-signed**; the release page explains what each platform will say
- An embeddable iframe with a default-deny `postMessage` origin allowlist
- An MCP server, so an agent can read and rewrite diagrams as text

### Accessibility

Keyboard operation of the canvas throughout: palette items place nodes,
`C` connects two of them, arrow keys move them. Dialogs trap and restore
focus. An Outline tab lists every node and its connections, because a canvas
conveys structure spatially and that is precisely what a screen reader cannot
recover. Parse errors announce through a live region wherever focus is.

`axe` reports no WCAG 2.2 AA violations across ten surfaces in both themes,
audited in a real browser. A criterion-by-criterion conformance report is
maintained privately and can be shared on request; it is a self-assessment
rather than a signed VPAT, and says why.

### Internationalisation

English, Spanish, Italian, German, Arabic, Simplified Chinese and Japanese.
Catalogues are typed against the English source, so a missing key is a
compile error, and lazily loaded, so the initial bundle grows by ~3 KB
regardless of how many exist. Right-to-left mirrors the chrome; the source
panel and canvas stay left-to-right on purpose. The translations have not
been reviewed by native speakers.

### Security

No backend, no accounts, no telemetry, and no network request of Archyne's
own — `connect-src 'self'` in the Content Security Policy states a real
invariant rather than a hope. Untrusted diagram text is held by two
independent layers, mermaid's sanitizer and the CSP, each verified separately
in a browser on every pull request. The threat model and what is in scope for
a report are in [`SECURITY.md`](SECURITY.md); a fuller architecture note is
maintained privately and can be shared on request.

Supply chain: a CycloneDX SBOM, an advisory gate on production dependencies
that requires written and expiring exceptions, a drift check on the
third-party notices, and npm publishing through trusted publishing, which
attaches SLSA provenance linking the tarball to the commit that produced it.

### What is not done

Named plainly, because an alpha that hides its edges is not an alpha:
desktop builds are unsigned; the accessibility report is a self-assessment
rather than a signed VPAT, and lists four real defects; the translations are
unreviewed; there is no multi-diagram workspace, so `localStorage` holds one
document; and there has been no independent security review.
