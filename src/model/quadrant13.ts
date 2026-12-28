/**
 * Where a quadrant chart's parts go, worked out from what Mermaid 13 reads.
 *
 * Up to Mermaid 12 the parser's store answered with the picture's places
 * already measured. Mermaid 13 keeps them to its own drawing, so they are
 * worked out here, from the same settings and to the same places — a file
 * looks as it did, whichever Mermaid read it.
 */
import type { MermaidRead } from "./fromMermaid";

interface Styles {
  radius?: number;
  color?: string;
}
interface Model {
  title?: string;
  quadrants: ReadonlyArray<{ text: string } | undefined>;
  xAxis?: { start?: { text: string }; end?: { text: string } };
  yAxis?: { start?: { text: string }; end?: { text: string } };
  points: ReadonlyArray<{
    label: { text: string };
    className?: string;
    x: string;
    y: string;
    styles: Styles;
  }>;
  classes: ReadonlyMap<string, { styles: Styles }>;
}

const DEFAULTS = {
  chartWidth: 500,
  chartHeight: 500,
  titlePadding: 10,
  titleFontSize: 20,
  quadrantPadding: 5,
  xAxisLabelPadding: 5,
  yAxisLabelPadding: 5,
  xAxisLabelFontSize: 16,
  yAxisLabelFontSize: 16,
  quadrantLabelFontSize: 16,
  quadrantTextTopPadding: 5,
  pointLabelFontSize: 12,
  pointTextPadding: 5,
  pointRadius: 5,
  xAxisPosition: "top",
  yAxisPosition: "left",
  quadrantInternalBorderStrokeWidth: 1,
  quadrantExternalBorderStrokeWidth: 2,
};

const between = (a: number, b: number, t: number) => a * (1 - t) + b * t;

export function quadrantStore(m: Model, config: Record<string, unknown>): MermaidRead["db"] {
  const c = { ...DEFAULTS, ...(config.quadrantChart as Partial<typeof DEFAULTS>) };
  const said = (axis: Model["xAxis"]) => [axis?.start?.text ?? "", axis?.end?.text ?? ""];
  const [left, right] = said(m.xAxis);
  const [bottom, top] = said(m.yAxis);
  // Points sit on the bottom axis, so its labels do too once there are any.
  const below = m.points.length > 0 || c.xAxisPosition === "bottom";
  const onLeft = c.yAxisPosition === "left";

  const titleH = m.title ? c.titleFontSize + c.titlePadding * 2 : 0;
  const xAxisH = left || right ? c.xAxisLabelPadding * 2 + c.xAxisLabelFontSize : 0;
  const yAxisW = bottom || top ? c.yAxisLabelPadding * 2 + c.yAxisLabelFontSize : 0;
  const x = c.quadrantPadding + (onLeft ? yAxisW : 0);
  const y = c.quadrantPadding + titleH + (below ? 0 : xAxisH);
  const w = c.chartWidth - c.quadrantPadding * 2 - yAxisW;
  const h = c.chartHeight - c.quadrantPadding * 2 - xAxisH - titleH;
  const [halfW, halfH] = [w / 2, h / 2];

  const quadrant = (k: number, qx: number, qy: number) => ({
    x: qx,
    y: qy,
    width: halfW,
    height: halfH,
    text: {
      text: m.quadrants[k]?.text ?? "",
      x: qx + halfW / 2,
      y: m.points.length ? qy + c.quadrantTextTopPadding : qy + halfH / 2,
      fontSize: c.quadrantLabelFontSize,
      rotation: 0,
    },
  });

  const axisLabels: unknown[] = [];
  // One label starts its half; two are each in the middle of theirs.
  const labelX = (text: string, half: number) => {
    if (!text) return;
    axisLabels.push({
      text,
      x: x + halfW * half + (right ? halfW / 2 : 0),
      y: c.xAxisLabelPadding + (below ? y + h + c.quadrantPadding : titleH),
      fontSize: c.xAxisLabelFontSize,
      rotation: 0,
    });
  };
  const labelY = (text: string, half: number) => {
    if (!text) return;
    axisLabels.push({
      text,
      x: c.yAxisLabelPadding + (onLeft ? 0 : x + w + c.quadrantPadding),
      y: y + h - halfH * half - (top ? halfH / 2 : 0),
      fontSize: c.yAxisLabelFontSize,
      rotation: -90,
    });
  };
  labelX(left, 0);
  labelX(right, 1);
  labelY(bottom, 0);
  labelY(top, 1);

  const outer = c.quadrantExternalBorderStrokeWidth;
  const inner = c.quadrantInternalBorderStrokeWidth;
  const e = outer / 2;
  const line = (strokeWidth: number, x1: number, y1: number, x2: number, y2: number) => ({
    strokeWidth,
    x1,
    y1,
    x2,
    y2,
  });

  const data = {
    // Last first, as they always came.
    points: m.points
      .map((p) => {
        const styles = { ...m.classes.get(p.className ?? "")?.styles, ...p.styles };
        return {
          x: between(x, x + w, Number(p.x)),
          y: between(y + h, y, Number(p.y)),
          fill: styles.color ?? "",
          radius: styles.radius ?? c.pointRadius,
          text: { text: p.label.text },
        };
      })
      .reverse(),
    quadrants: [
      quadrant(0, x + halfW, y),
      quadrant(1, x, y),
      quadrant(2, x, y + halfH),
      quadrant(3, x + halfW, y + halfH),
    ],
    axisLabels,
    borderLines: [
      line(outer, x - e, y, x + w + e, y),
      line(outer, x + w, y + e, x + w, y + h - e),
      line(outer, x - e, y + h, x + w + e, y + h),
      line(outer, x, y + e, x, y + h - e),
      line(inner, x + halfW, y + e, x + halfW, y + h - e),
      line(inner, x + e, y + halfH, x + w - e, y + halfH),
    ],
    ...(m.title
      ? {
          title: {
            text: m.title,
            x: c.chartWidth / 2,
            y: c.titlePadding,
            fontSize: c.titleFontSize,
            rotation: 0,
          },
        }
      : {}),
  };
  return { getQuadrantData: () => data };
}
