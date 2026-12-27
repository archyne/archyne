/**
 * `archyne-render/mermaid` — the whole journey, text to picture.
 *
 * Separate from the main entry because of what it brings with it: Mermaid,
 * which does the parsing and is a **peer dependency** (consumers of a Mermaid
 * renderer have it already, and two copies of a 2 MB package in one tree helps
 * nobody), and ELK, which does the layout and is lazily imported so a caller
 * whose documents all carry their own positions never loads it.
 *
 * What a label holds is drawn as the editor draws it: Font Awesome's icons and
 * KaTeX's formulas, each brought in by the first diagram that has one. The
 * vendors' logos are left to who wants them, and to the sets they want:
 * `registerIconPacks` takes them as Mermaid's does, and `problems` says so when
 * a diagram names one there is no pack for.
 *
 * `draw` is the same for a graph already laid out, and `iconNames` with
 * `RenderOptions.icons` is for who would rather supply the icons.
 */
export { render, type RenderResult, type RenderCodeOptions } from "./fromCode";
export { draw, type RenderProblem } from "./draw";
export { registerIconPacks, type IconPack } from "../iconRegistry";
export { iconNames } from "./iconNames";
export { UnsupportedFamilyError, canRender, type RenderOptions } from "./renderSvg";
