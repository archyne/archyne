import { textMetrics } from "../textMetrics";
import { FONTS } from "./boxModel";
import { UC, actorFigure } from "./usecase";
import { esc, n } from "./svgText";

/**
 * A use case's box: an ellipse, or a rectangle when it was written with
 * brackets. `paint` is the node's own colours, as the renderer's other
 * shapes take them; the name is drawn by the caller, as a shape's is.
 */
export function ucCaseBody(
  shape: "ellipse" | "rect",
  w: number,
  h: number,
  paint: string,
): string {
  return shape === "rect"
    ? `<rect class="sf" x="1" y="1" width="${n(w - 2)}" height="${n(h - 2)}" rx="4"${paint}/>`
    : `<ellipse class="sf" cx="${n(w / 2)}" cy="${n(h / 2)}" rx="${n(w / 2 - 1)}" ry="${n(h / 2 - 1)}"${paint}/>`;
}

/**
 * An actor: its figure in the theme's line colour (`.sl`) or its own, a
 * solid one (`awesome`) with its head filled; its name under it in the
 * theme's text colour (`.t`) or its own.
 */
export function ucActorMarkup(
  label: string,
  actorType: string,
  w: number,
  stroke?: string,
  color?: string,
): string {
  const fig = actorFigure(w);
  const line = `stroke-width:2;stroke-linecap:round${stroke ? `;stroke:${stroke}` : ""}`;
  const head =
    actorType === "awesome"
      ? `class="sl" style="${esc(`${line};fill:${stroke ?? "currentColor"}`)}"`
      : `class="sl" style="${esc(line)}"`;
  const metrics = textMetrics();
  const names = label.split("\n").map((text, i) => {
    const m = metrics.measure(text || " ", FONTS.label);
    const mid = UC.figureH + UC.nameGap + i * UC.nameLineH + UC.nameLineH / 2;
    return (
      `<text class="t" x="${n(w / 2)}" y="${n(mid - m.height / 2 + m.ascent)}" text-anchor="middle"` +
      ` font-size="${FONTS.label.size}" font-family="${esc(FONTS.label.family)}"` +
      `${color ? ` style="${esc(`fill:${color}`)}"` : ""}>${esc(text)}</text>`
    );
  });
  return (
    `<circle cx="${fig.head.cx}" cy="${fig.head.cy}" r="${fig.head.r}" ${head}/>` +
    `<path d="${fig.body}" class="sl" style="${esc(line)}"/>` +
    names.join("")
  );
}
