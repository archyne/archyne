# archyne-render

Draw a Mermaid diagram as a self-contained SVG string — real geometry, real
text, and its own colours inlined, so the picture survives the page that made
it.

This is [Archyne](https://github.com/archyne/archyne)'s renderer, extracted. It
is **not an alternative to Mermaid**: Mermaid does the parsing, and this draws
what it parsed. If you already have Mermaid, you already have half of it.

## Install

```sh
npm install archyne-render
```

`mermaid` is an optional peer dependency, needed only for the `/mermaid` entry
point. The rest comes along and is loaded lazily: `elkjs` for a document that
does not carry its own layout, `katex` for one with a formula, an icon set for
one that names an icon of it.

## Entry points

The first two differ in what they cost, which is why they are separate; the
third is the second wrapped as an HTML element.

```js
import { renderSvg } from "archyne-render";
```

Draws a graph you have already parsed and laid out. Runs anywhere JavaScript
does — **no DOM, no Mermaid, no dependencies at all**.

```js
import { render } from "archyne-render/mermaid";

const { svg, width, height } = await render(`
flowchart TD
  a["Start"] --> b["Finish"]
`);
```

Parses with Mermaid, lays out with ELK, and draws what the editor would: the
`fa:fa-user` icons and the `$$x^2$$` formulas in its labels included. Needs a DOM: Mermaid's parser runs
every label through DOMPurify, which wants a `window`. In a browser or a webview
that is free; in Node, give it jsdom before importing:

```js
import { JSDOM } from "jsdom";
const dom = new JSDOM("<!doctype html><html><body></body></html>");
globalThis.window = dom.window;
globalThis.document = dom.window.document;
const { render } = await import("archyne-render/mermaid");
```

Text is measured a little differently in the two places, and it is worth knowing
which you are in. A browser is asked directly, through canvas `measureText`, and
the answer is exact. Node has no canvas — jsdom does not implement one — so
widths are summed from a table of per-glyph advances measured from the same
fonts. On a typical label the two agree to the rounding; what the table cannot
see is kerning, so a string like "AVATAR" comes out a few percent wide. It errs
wide rather than narrow, which is the harmless direction: a box slightly too big
clips nothing.

### `<archyne-diagram>`, for a page you write

The simplest way onto a page — a docs site, a blog built with VitePress,
Docusaurus or Astro, plain HTML. Import the element once; write the diagram
between its tags, or point `src` at a `.mmd` file.

<!-- recipe:element -->

```js
import "archyne-render/element";
```

<!-- prettier-ignore -->
```html
<archyne-diagram>
  flowchart LR
    write[Write it] --> ship[Ship it]
</archyne-diagram>

<archyne-diagram src="./diagrams/checkout.mmd" theme="light"></archyne-diagram>
```

It draws into a shadow root as real SVG, not an iframe, so it scales with the
text around it, prints, and is found by find-in-page, while the page's CSS
cannot restyle it. The indentation your markup gives the source is taken off.
`theme` is `light`, `dark`, or `auto` (the default, which follows the reader's
setting as it changes). A family Archyne has no drawing for — `gantt`, `pie` —
is drawn by Mermaid instead, at `securityLevel: "strict"`. The picture is an
`img` to assistive technology, named by the element's `aria-label` or the
diagram's title. It fires `archyne-render` once drawn and `archyne-error`
(with `detail.error`) when the source cannot be fetched or parsed; setting the
element's `code` property redraws it.

## Three ways to plug it in

Whatever draws your Markdown — VS Code's built-in preview, Markdown Preview
Enhanced, a static site generator, a build script — it is one of three shapes.
The difference between them is not the tool: it is **where the code runs**, and
therefore whether there is a DOM.

The code below is not an illustration. `tests/e2e-recipes.mts` in the Archyne
repository extracts these blocks from this file and runs them, so a recipe that
stopped working fails a build rather than wasting your afternoon.

### 1. In a preview that runs your script

VS Code's built-in Markdown preview, MPE's preview, any Electron page. A webview
is a real browser, so this is the easy one: Mermaid's parser has its DOM and the
text measurement is exact.

<!-- recipe:webview -->

```js
import { render } from "archyne-render/mermaid";

// Inside a function, not at the top level. A preview script is injected as a
// classic `<script>`, which cannot have top-level `await` — and bundling one to
// `iife` fails outright rather than at run time.
async function drawAll() {
  // Whatever your host turns a mermaid fence into. In VS Code's preview a
  // markdown-it plugin makes `<pre class="diagram">source</pre>`.
  for (const el of document.querySelectorAll("pre.diagram")) {
    const source = el.dataset.source ?? el.textContent ?? "";
    if (el.dataset.done === source) continue; // previews redraw on every keystroke
    el.dataset.source = source;
    el.dataset.done = source;
    const { svg } = await render(source, { theme: "dark", background: false });
    el.innerHTML = svg;
  }
}

// Previews swap their DOM in on every edit, so redraw when it changes.
new MutationObserver(() => void drawAll()).observe(document.body, {
  childList: true,
  subtree: true,
});
void drawAll();
```

Bundle it: a webview has no module resolution, so Mermaid and ELK have to be in
the file you ship. That is a few megabytes, and it is what drawing diagrams in a
preview costs — Mermaid's own extension pays the same.

### 2. In Node, before the page is built

MPE's `~/.crossnote/parser.js`, a markdown-it plugin in a static site generator,
anything that rewrites the document server-side. There is no DOM here, and
Mermaid's parser wants one — so bring jsdom.

The payoff is that the SVG is _in the HTML_: it survives export to HTML and PDF,
which a preview-only script does not.

<!-- recipe:node -->

````js
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
globalThis.window = dom.window;
globalThis.document = dom.window.document;

const { render } = await import("archyne-render/mermaid");

/** Replace every mermaid fence in a Markdown document with its picture. */
export async function drawFences(markdown) {
  const fences = [...markdown.matchAll(/```mermaid\n([\s\S]*?)```/g)];
  let out = markdown;
  for (const [whole, source] of fences) {
    const { svg } = await render(source, { background: false });
    out = out.replace(whole, svg);
  }
  return out;
}
````

### 3. Rendered to files, ahead of time

A build step or a file watcher that turns each fence into a `.svg` beside the
document and rewrites the fence to an image. Ugly, and it works **everywhere** —
GitHub, a wiki, a PDF pipeline, a preview that has never heard of Archyne. It
asks nobody's permission.

<!-- recipe:files -->

````js
import { writeFile } from "node:fs/promises";
import { JSDOM } from "jsdom";

const dom = new JSDOM("<!doctype html><html><body></body></html>");
globalThis.window = dom.window;
globalThis.document = dom.window.document;

const { render } = await import("archyne-render/mermaid");

/** Write each fence to `<name>-<n>.svg` and point the document at it. */
export async function extractFences(markdown, name, dir) {
  const fences = [...markdown.matchAll(/```mermaid\n([\s\S]*?)```/g)];
  let out = markdown;
  for (const [i, [whole, source]] of fences.entries()) {
    const file = `${name}-${i + 1}.svg`;
    const { svg } = await render(source);
    await writeFile(`${dir}/${file}`, svg, "utf8");
    out = out.replace(whole, `![](${file})`);
  }
  return out;
}
````

Note what this one needs that the others do not: the SVG has to render as an
`<img>`, with no help from the page. It does — the labels are `<text>`, not a
`<foreignObject>`, which is the difference between this working and coming back
as boxes with no words in them.

## Rendering a whole directory

`render()` is safe to call concurrently and will not go any faster for it.
Mermaid's parser keeps one database per diagram family, as a module singleton
that every parse clears before it starts, so all parsing here goes through a
lock. `Promise.all` over five hundred fences is correct and finishes in the same
time as a `for` loop: **throughput is one diagram at a time, per process.**

If that is too slow, the unit to multiply is the process — a worker pool, one
`render()` at a time in each — not the number of calls in flight. A rejected
parse does not strand the ones queued behind it, so one malformed diagram in a
directory costs you that diagram and nothing else.

## What the output is

Geometry as `<rect>`, `<path>` and `<polygon>`; labels as `<text>` with the line
breaks worked out from measured widths; the palette inlined as a `<style>`
inside the `<svg>`. Nothing resolves against the host page, so the file renders
in an `<img>`, on GitHub, in resvg or librsvg, and in a PDF pipeline — not only
in a browser.

Mermaid's own default output puts labels in a `<foreignObject>`, which those
renderers do not paint. This does not.

## It does not look like Mermaid

That is the point rather than an oversight. Edges are routed orthogonally, with
stubs off each face, rounded corners, hops where two lines cross, and parallel
edges spread apart. Connections sharing a face are given berths along it rather
than all meeting its centre, so five edges leaving one node's underside fan out
instead of coinciding. Labels are placed knowing about one another, so one does
not come to rest on a box's words, on another label, or on a line it does not
name. Nodes are sized and laid out by ELK. The same source drawn by Mermaid will
look different.

## Families

All thirty-two that Archyne edits on the canvas: flowchart, state, ER, class,
C4, architecture, sequence, SysML requirements, mindmaps, timelines, kanban
boards, sankey diagrams, git graphs, block, use case, swimlane and fishbone
diagrams, event models, gantt charts, Wardley maps, quadrant charts,
packet diagrams, treemaps, tree views, Venn diagrams, Cynefin frameworks,
agent flows, railroad diagrams, pie charts, XY charts, radar charts and user journeys. `canRender(kind)` says so, and `renderSvg` throws
`UnsupportedFamilyError` for a kind it does not know rather than returning half
a picture.

A sequence diagram needs its statement stream as well as its nodes and edges —
its rows _are_ its layout. `render()` supplies it from the parse; a caller of
`renderSvg` passes `seqItems`.

## Links

A node with a `click a href "https://…" "tip" _blank` is an `<a>` in the SVG, with
the tip as its `<title>`. `javascript:`, `data:` and `vbscript:` addresses are left
out, as Mermaid leaves them. A `click` that calls a function does nothing. Shown
with `<img>`, an SVG has no links that can be followed: put the markup in the
page, or use `<archyne-diagram>`.

## Icons and formulas

`render()` and `<archyne-diagram>` draw them with nothing to set up: the Font
Awesome icons in a label or as a node of their own (`a@{ icon: "fa:user" }`), the
formulas between `$$`, an architecture diagram's built-in icons, and those a
diagram carries inside itself.

Font Awesome's icons and KaTeX are loaded by the first diagram that has any. A
bundler that writes a single file has them in it either way, the icons for about
1.5 MB.

### Vendors' logos

`logos:aws-s3` and the like come from packs you choose, so that you install only
those you use. Any of [Iconify's sets](https://icon-sets.iconify.design/) will
do: install it, and register it once.

```sh
npm install @iconify-json/logos
```

```js
import { registerIconPacks } from "archyne-render/mermaid";

registerIconPacks([
  { name: "logos", loader: () => import("@iconify-json/logos").then((m) => m.icons) },
]);
```

It takes what Mermaid's `registerIconPacks` takes, `{ name, icons }` included, so
one list serves both. `name` is the prefix diagrams use, and a `loader` runs when
one first does. The editor's palette is `logos`, `devicon`, `carbon`, `tabler`,
`simple-icons` and `azure`. A pack's markup is drawn as it is: register only
those you trust.

Azure's icons are not on Iconify, so they come with this package:

```js
import "archyne-render/azure";
```

They are Microsoft's, who permit their use in architectural diagrams, training
materials and documentation, and nothing else. `NOTICE` has the terms.

### What could not be drawn

One wrong name, a pack not registered or a mistake in a formula leaves out that
much and no more, and `render()` says so:

```js
const { svg, problems } = await render('flowchart LR\n a["fa:fa-usr Me"]');
// [{ kind: "icon", source: "fa:usr",
//    message: "There is no Font Awesome icon by this name. Did you mean fa:fa-user, …?" }]
```

### A graph of your own

`draw(nodes, edges, kind, options)`, from `archyne-render/mermaid`, does the same
for a graph you have laid out, and resolves to `{ svg, problems }`. `renderSvg`
looks nothing up: a formula is its text there, and icons are the ones you pass.

```js
import { renderSvg } from "archyne-render";
import { iconNames } from "archyne-render/mermaid";

const icons = Object.fromEntries(
  await Promise.all(iconNames(nodes, edges).map(async (n) => [n, await yourLoader(n)])),
);
renderSvg(nodes, edges, "architecture", { icons });
```

`fa:fa-user` in a label is `fa:user` in that list. `render` and `draw` take
`icons` too, and look for none of the names in it. Markup passed this way is
inserted verbatim: sanitise anything you did not author.

## Options

| Option       | Meaning                                             |
| ------------ | --------------------------------------------------- |
| `theme`      | `"dark"` (default) or `"light"`                     |
| `padding`    | Space around the diagram, in px                     |
| `background` | `false` leaves the ground transparent               |
| `icons`      | Resolved icon markup, by name                       |
| `heading`    | The title over it: the file's own, or `""` for none |
| `fontFamily` | What it is written in, as CSS writes one            |

`heading` also takes the title with a look of its own, every field but `text`
optional: `{ text, color: "#5b6ee1", size: 24, bold: false, italic: true, font:
"Georgia", at: { x: 0, y: -12 } }`. `font` is the name of a font, and
`at` is how far it stands from its place over the middle. A file made in Archyne
says the same in its `%% graph:title` line, which `render` reads.

`fontFamily` is for `renderSvg` and `draw`: `render` lays a file out in the font
its config names, so say it there. An SVG holds a font's name and not the font: it is drawn as meant
where that font is installed, and in the nearest generic one elsewhere. Without
a browser the boxes are measured by estimate for any font but the default.

## Licence

MIT, the same as Archyne. The icons are not: Font Awesome Free's are CC BY 4.0,
and the Azure ones are Microsoft's, for use in diagrams and documentation. See
`NOTICE`.
