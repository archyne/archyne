import type { AnyNode, DiagramKind, FlowEdge, SeqItem } from "../model/types";
import { SEQ_SPACING, SEQ_TOP } from "../seqMetrics";
import { orderOf } from "./stages";

/**
 * A drawing that moves: built up a step at a time, or with its links running.
 *
 * It starts from the still SVG of the exports, and each thing that comes later
 * is put in a group that says when. The animated SVG plays those with CSS; the
 * frames of a GIF or a video are the same SVG held still at a moment.
 */

export interface Motion {
  /** Built up along its links, or all there with the links running. */
  what: "build" | "flow";
  /** How long each step is looked at, in ms. */
  step: number;
}

export interface Film {
  /** The SVG up to its style, the marked drawing, and what closes it. */
  svg: string;
  width: number;
  height: number;
  motion: Motion;
  /** How many times something is added to what is there from the start. */
  count: number;
  /** Something runs along a line at every moment. */
  running: boolean;
  /** A sequence is uncovered from the top: how far down, at each step. */
  cuts?: number[];
}

/** How long a thing takes to appear, at the most, and the whole is looked at after. */
const FADE = 400;
const REST = 1500;
/** The dashes of a running link, and how far they go in one round of `ROUND` ms. */
const DASH = "9 5";
const PERIOD = 14;
export const ROUND = 840;

/** Whether a drawing has lines that can run. */
export const canRun = (svg: string): boolean => /<path class="e[ "]/.test(svg);

export function makeFilm(
  still: string,
  graph: { nodes: AnyNode[]; edges: FlowEdge[]; kind: DiagramKind; seqItems: SeqItem[] },
  motion: Motion,
): Film {
  const doc = new DOMParser().parseFromString(still, "image/svg+xml");
  const svg = doc.documentElement;
  const width = Number(svg.getAttribute("width"));
  const height = Number(svg.getAttribute("height"));
  const film: Film = { svg: "", width, height, motion, count: 0, running: false };
  const wrap = (el: Element, name: string, value: string) => {
    const g = doc.createElementNS(SVG, "g");
    g.setAttribute(name, value);
    el.replaceWith(g);
    g.append(el);
  };

  if (motion.what === "flow") {
    for (const line of svg.querySelectorAll("path.e")) line.classList.add("film-run");
  } else if (graph.kind === "sequence") {
    const body = svg.lastElementChild!;
    const down = Number(/translate\([^,]+,([^)]+)\)/.exec(body.getAttribute("transform")!)![1]);
    film.cuts = rowsShown(graph.seqItems, graph.edges.length).map((y) =>
      Math.min(height, y + down),
    );
    film.cuts[film.cuts.length - 1] = height;
    film.count = film.cuts.length - 1;
    const clip = doc.createElementNS(SVG, "clipPath");
    clip.id = "film-clip";
    const rect = doc.createElementNS(SVG, "rect");
    rect.setAttribute("class", "film-cut");
    rect.setAttribute("width", String(width));
    rect.setAttribute("height", String(height));
    clip.append(rect);
    svg.querySelector("defs")!.append(clip);
    wrap(body, "clip-path", "url(#film-clip)");
  } else {
    const { nodes, edges } = orderOf(graph.nodes, graph.edges);
    const drawn = [...svg.querySelectorAll("[data-id],[data-for]")].map((el) => {
      const id = el.getAttribute("data-id");
      const link = el.getAttribute("data-for") ?? (el.localName === "path" ? id : null);
      const comes = (link === null ? undefined : edges.get(link)) ?? nodes.get(id ?? "") ?? 0;
      return { el, comes };
    });
    // A thing with nothing drawn of it is no step: nothing would happen at it.
    const steps = [...new Set(drawn.map((d) => d.comes))].sort((a, b) => a - b);
    film.count = Math.max(0, steps.length - 1);
    for (const { el, comes } of drawn) {
      const step = steps.indexOf(comes);
      if (step > 0) wrap(el, "class", `film-${step}`);
    }
  }
  film.running = svg.querySelector(".film-run,.flow-slow,.flow-fast") !== null;
  // Last, over the drawing's own: `styled` puts what is said of a moment here.
  const style = doc.createElementNS(SVG, "style");
  style.textContent = SLOT;
  svg.append(style);
  film.svg = new XMLSerializer().serializeToString(svg);
  return film;
}

const SVG = "http://www.w3.org/2000/svg";
const SLOT = "/*film*/";
const RUN = `.film-run{stroke-dasharray:${DASH}!important;stroke-linecap:round}`;

/**
 * How far down a sequence is seen at each step: the heads, then a message or a
 * note at a time, each with the frame that opens before it.
 */
export function rowsShown(items: SeqItem[], messages: number): number[] {
  const rows: SeqItem[] = items.length
    ? items
    : Array.from({ length: messages }, () => ({ kind: "message", edgeId: "" }));
  const under = (i: number) => SEQ_TOP + i * SEQ_SPACING + SEQ_SPACING / 2;
  const out = [SEQ_TOP - SEQ_SPACING / 2 - 2];
  rows.forEach((item, i) => {
    if (item.kind === "message" || item.kind === "note") out.push(under(i));
    // What closes a frame closes it with the last thing in it.
    else if ((item.kind === "end" || item.kind === "active") && out.length > 1) {
      out[out.length - 1] = under(i);
    }
  });
  return out;
}

const styled = (film: Film, css: string) => film.svg.replace(SLOT, () => css);
const fadeOf = ({ motion }: Film) => Math.min(FADE, motion.step / 2);

/** How long it is, from its start to its start again. */
export const lengthOf = (film: Film): number =>
  film.motion.what === "flow" ? ROUND : (film.count + 1) * film.motion.step + REST;

/** The SVG that plays by itself, round and round; still for who asked for no motion. */
export function animatedSvg(film: Film): string {
  if (film.motion.what === "flow") {
    return styled(
      film,
      `${RUN}@keyframes film-run{to{stroke-dashoffset:${-2 * PERIOD}}}` +
        `.film-run{animation:film-run ${ROUND}ms linear infinite}` +
        `@media (prefers-reduced-motion:reduce){.film-run{animation:none}}`,
    );
  }
  const total = lengthOf(film);
  const part = (ms: number) => `${Math.round((ms / total) * 100000) / 1000}%`;
  const plays = (name: string) => `animation:${name} ${total}ms linear infinite`;
  const css: string[] = [];
  const fade = fadeOf(film);
  if (film.cuts) {
    const at = (i: number) => `{transform:scaleY(${film.cuts![i] / film.height})}`;
    const frames = [`0%${at(0)}`];
    for (let i = 1; i <= film.count; i++) {
      const from = i * film.motion.step;
      frames.push(`${part(from)}${at(i - 1)}`, `${part(from + fade)}${at(i)}`);
    }
    css.push(
      `@keyframes film-cut{${frames.join("")}100%${at(film.count)}}`,
      `.film-cut{${plays("film-cut")}}`,
    );
  } else {
    for (let i = 1; i <= film.count; i++) {
      const from = i * film.motion.step;
      css.push(
        `@keyframes film-${i}{0%,${part(from)}{opacity:0}${part(from + fade)},100%{opacity:1}}`,
        `.film-${i}{${plays(`film-${i}`)}}`,
      );
    }
  }
  css.push(`@media (prefers-reduced-motion:reduce){[class^="film-"]{animation:none}}`);
  return styled(film, css.join(""));
}

/** What is seen at a moment: a step, how much of it has appeared, and where the dashes are. */
export interface Moment {
  stage: number;
  shown: number;
  /** From 0 to 1, of one round of the dashes. */
  phase: number;
  ms: number;
}

/**
 * Its moments, `every` ms apart. With `merged`, one that lasts is one, for a
 * GIF, whose frames may each last as long as they like.
 */
export function momentsOf(film: Film, every: number, merged: boolean, rounds = 1): Moment[] {
  const total = lengthOf(film) * (film.motion.what === "flow" ? rounds : 1);
  const steps = Math.round(ROUND / every);
  const out: Moment[] = [];
  for (let i = 0; i * every < total - every / 2; i++) {
    const t = i * every;
    const stage =
      film.motion.what === "flow" ? 0 : Math.min(film.count, Math.floor(t / film.motion.step));
    const into = t - stage * film.motion.step + every;
    const shown = stage === 0 ? 1 : Math.min(1, into / fadeOf(film));
    const phase = film.running ? (i % steps) / steps : 0;
    const last = out.at(-1);
    if (
      merged &&
      last?.stage === stage &&
      last.shown === shown &&
      last.phase === phase &&
      last.ms + every < 60000
    )
      last.ms += every;
    else out.push({ stage, shown, phase, ms: every });
  }
  return out;
}

/** The SVG as it stands at a step, everything in it already there. */
export function stillAt(film: Film, stage: number, phase: number): string {
  const css = [film.motion.what === "flow" ? RUN : ""];
  if (film.cuts) {
    css.push(`.film-cut{transform:scaleY(${film.cuts[stage] / film.height})}`);
  } else {
    for (let i = stage + 1; i <= film.count; i++) css.push(`.film-${i}{display:none}`);
  }
  if (film.running) {
    const moved = (rounds: number) =>
      `{animation:none!important;stroke-dashoffset:${-phase * rounds * PERIOD}px}`;
    css.push(`.flow-slow${moved(1)}.film-run,.flow-fast${moved(2)}`);
  }
  return styled(film, css.join(""));
}
