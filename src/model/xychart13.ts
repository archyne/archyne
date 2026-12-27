/**
 * Where an XY chart's parts go, worked out from what Mermaid 13 reads.
 *
 * As with the quadrant chart (quadrant13.ts), the store Mermaid 12 filled
 * answered with the drawing's elements and 13's model does not. Laid out here
 * by the same rules and to the same places: half the chart is the plot's, the
 * title, the axes and the legend take what they need of the rest, and the plot
 * gets back what is left.
 */
import type { MermaidRead } from "./fromMermaid";
import type { xyLaid } from "../render/xychart";

type Drawable = Parameters<typeof xyLaid>[0][number];

interface Axis {
  kind: "band" | "linear";
  title: string;
  categories?: readonly string[];
  min?: number;
  max?: number;
}
interface Plot {
  kind: "bar" | "line";
  name: string;
  data: ReadonlyArray<{ x: string; y?: number }>;
  pointLabels?: readonly string[];
}
interface Model {
  orientation?: string;
  title?: string;
  xAxis: Axis;
  yAxis: Axis;
  plots: readonly Plot[];
}

const AXIS = {
  showLabel: true,
  labelFontSize: 14,
  labelPadding: 5,
  labelRotation: 0,
  showTitle: true,
  titleFontSize: 16,
  titlePadding: 5,
  showTick: true,
  tickLength: 5,
  tickWidth: 2,
  showAxisLine: true,
  axisLineWidth: 2,
};
type AxisConfig = typeof AXIS;
const CHART = {
  width: 700,
  height: 500,
  titleFontSize: 20,
  titlePadding: 10,
  showTitle: true,
  showLegend: true,
  legendFontSize: 14,
  legendPadding: 10,
  chartOrientation: "vertical",
  plotReservedSpacePercent: 50,
};

/** Text by its count of characters: the same with and without a page to draw on. */
const textWidth = (texts: readonly string[], size: number) =>
  texts.reduce((most, t) => Math.max(most, t.length), 0) * size;

/** Round numbers from one end to the other, about ten of them. */
function ticks(from: number, to: number): number[] {
  if (from === to) return [from];
  const [lo, hi] = from < to ? [from, to] : [to, from];
  const rough = (hi - lo) / 10;
  const power = Math.floor(Math.log10(rough));
  const error = rough / 10 ** power;
  const factor =
    error >= Math.sqrt(50) ? 10 : error >= Math.sqrt(10) ? 5 : error >= Math.sqrt(2) ? 2 : 1;
  // Below one, divided by a whole number: 3 / 10 is 0.3, 3 * 0.1 is not.
  const over = power < 0 ? 10 ** -power / factor : 0;
  const step = factor * 10 ** power;
  const at = (i: number) => (over ? i / over : i * step);
  const count = (v: number) => (over ? v * over : v / step);
  const out: number[] = [];
  let first = Math.round(count(lo));
  let last = Math.round(count(hi));
  if (at(first) < lo) first++;
  if (at(last) > hi) last--;
  for (let i = first; i <= last; i++) out.push(at(i));
  return from < to ? out : out.reverse();
}

/** An axis along the bottom, the left or the top. */
class Side {
  private range: [number, number] = [0, 10];
  outer = 0;
  private titleH = 0;
  private x = 0;
  private y = 0;
  width = 0;
  height = 0;
  private shown = { line: false, label: false, tick: false, title: false };
  private readonly turn: number;

  constructor(
    private readonly axis: Axis,
    private readonly c: AxisConfig,
    private readonly at: "left" | "bottom" | "top",
  ) {
    this.turn = Math.abs(c.labelRotation) <= 90 ? (c.labelRotation * Math.PI) / 180 : 0;
  }

  /** Where the first and the last value go, clear of the ends. */
  private ends(): [number, number] {
    return [this.range[0] + this.outer, this.range[1] - this.outer];
  }

  ticks(): Array<string | number> {
    if (this.axis.kind === "band") return [...(this.axis.categories ?? [])];
    const all = ticks(this.axis.min ?? 0, this.axis.max ?? 0);
    return this.at === "left" ? all.reverse() : all;
  }

  place(value: string | number): number {
    const [a, b] = this.ends();
    if (this.axis.kind === "band") {
      const names = [...new Set(this.axis.categories)];
      const i = names.indexOf(String(value));
      if (i < 0) return a;
      return names.length === 1 ? (a + b) / 2 : a + ((b - a) / (names.length - 1)) * i;
    }
    const [min, max] = [this.axis.min ?? 0, this.axis.max ?? 0];
    const part = max === min ? 0.5 : (Number(value) - min) / (max - min);
    // Up the left side, the largest is at the top.
    return this.at === "left" ? b + (a - b) * part : a + (b - a) * part;
  }

  /** How much of the space this axis takes; what does not fit is not shown. */
  measure(space: { width: number; height: number }): void {
    const { c } = this;
    const across = this.at !== "left";
    const all = across ? space.height : space.width;
    let left = all;
    if (c.showAxisLine && left > c.axisLineWidth) {
      left -= c.axisLineWidth;
      this.shown.line = true;
    }
    if (c.showLabel) {
      const label = this.labelSize();
      this.outer = across
        ? Math.min(label.width / 2, 0.2 * space.width)
        : Math.min(label.height / 2, 0.2 * space.height);
      const turned =
        Math.abs(Math.sin(this.turn) * label.width) +
        Math.abs(Math.cos(this.turn) * label.height);
      const deep = across
        ? this.at === "bottom" && this.turn
          ? Math.max(label.height, turned)
          : label.height
        : label.width;
      const needs = deep + c.labelPadding * 2;
      if (needs <= left) {
        left -= needs;
        this.shown.label = true;
      }
    }
    if (c.showTick && left >= c.tickLength) {
      left -= c.tickLength;
      this.shown.tick = true;
    }
    if (c.showTitle && this.axis.title) {
      this.titleH = c.titleFontSize;
      const needs = c.titleFontSize + c.titlePadding * 2;
      if (needs <= left) {
        left -= needs;
        this.shown.title = true;
      }
    }
    this.width = across ? space.width : all - left;
    this.height = across ? all - left : space.height;
  }

  private labelSize() {
    const size = this.c.labelFontSize;
    return { width: textWidth(this.ticks().map(String), size), height: size };
  }

  put(x: number, y: number, range: [number, number]): void {
    [this.x, this.y, this.range] = [x, y, range];
    if (this.at === "left") this.height = range[1] - range[0];
    else this.width = range[1] - range[0];
  }

  tickDistance(): number {
    const [a, b] = this.ends();
    return Math.abs(a - b) / this.ticks().length;
  }

  /** Room at the ends for half a bar. */
  roomForBars(): void {
    const wide = 0.7 * this.tickDistance();
    if (wide > this.outer * 2) this.outer = Math.floor(wide / 2);
  }

  draw(): Drawable[] {
    const { c, x, y, width, height, shown, at } = this;
    const name = `${at}-axis`;
    const line = shown.line ? c.axisLineWidth : 0;
    const tick = shown.tick ? c.tickLength : 0;
    const values = this.ticks();
    const out: Drawable[] = [];
    // The edge that touches the plot, and the way from it to the labels.
    const edge = at === "left" ? x + width : at === "bottom" ? y : y + height;
    const away = at === "bottom" ? 1 : -1;
    if (shown.line) {
      const mid = edge + (away * c.axisLineWidth) / 2;
      const path =
        at === "left"
          ? `M ${mid},${y} L ${mid},${y + height} `
          : `M ${x},${mid} L ${x + width},${mid}`;
      out.push({
        type: "path",
        groupTexts: [name, "axis-line"],
        data: [{ path, strokeWidth: c.axisLineWidth }],
      });
    }
    if (shown.label) {
      const size = this.labelSize();
      const lean = (of: "width" | "height") => (Math.sin(this.turn) * size[of]) / 2;
      out.push({
        type: "text",
        groupTexts: [name, "label"],
        data: values.map((v) => ({
          text: String(v),
          fontSize: c.labelFontSize,
          ...(at === "left"
            ? {
                x: edge - c.labelPadding - tick - line,
                y: this.place(v),
                rotation: 0,
                verticalPos: "middle",
                horizontalPos: "right",
              }
            : at === "bottom"
              ? {
                  x: this.place(v) + lean("height"),
                  y: y + c.labelPadding + tick + line + Math.abs(lean("width")),
                  rotation: (this.turn * 180) / Math.PI,
                  verticalPos: "top",
                  horizontalPos: "center",
                }
              : {
                  x: this.place(v),
                  y: y + (shown.title ? this.titleH + c.titlePadding * 2 : 0) + c.labelPadding,
                  rotation: 0,
                  verticalPos: "top",
                  horizontalPos: "center",
                }),
        })),
      });
    }
    if (shown.tick) {
      const from = edge + away * line;
      const to = from + away * c.tickLength;
      out.push({
        type: "path",
        groupTexts: [name, "ticks"],
        data: values.map((v) => {
          const p = this.place(v);
          return {
            path: at === "left" ? `M ${from},${p} L ${to},${p}` : `M ${p},${from} L ${p},${to}`,
            strokeWidth: c.tickWidth,
          };
        }),
      });
    }
    if (shown.title) {
      const place =
        at === "left"
          ? { x: x + c.titlePadding, y: y + height / 2, rotation: 270 }
          : at === "bottom"
            ? {
                x: (this.range[0] + this.range[1]) / 2,
                y: y + height - c.titlePadding - this.titleH,
                rotation: 0,
              }
            : { x: x + width / 2, y: y + c.titlePadding, rotation: 0 };
      out.push({
        type: "text",
        groupTexts: [name, "title"],
        data: [
          {
            text: this.axis.title,
            fontSize: c.titleFontSize,
            verticalPos: "top",
            horizontalPos: "center",
            ...place,
          },
        ],
      });
    }
    return out;
  }
}

export function xychartStore(m: Model, config: Record<string, unknown>): MermaidRead["db"] {
  const own = (config.xyChart ?? {}) as Partial<typeof CHART> &
    Partial<Record<"xAxis" | "yAxis", Partial<AxisConfig>>>;
  const c = { ...CHART, ...own };
  const orientation =
    (m.orientation ?? c.chartOrientation) === "horizontal" ? "horizontal" : "vertical";
  const level = orientation === "horizontal";
  // A colour to tell the plots apart by; what they are painted with is ours.
  const plots: Array<{
    type: "bar" | "line";
    title: string;
    data: Array<[string | number, number]>;
    fill?: string;
    strokeFill?: string;
  }> = m.plots.map((p, k) => ({
    type: p.kind,
    title: p.name,
    data: p.data.map((d): [string | number, number] => [
      m.xAxis.kind === "linear" ? Number(d.x) : d.x,
      d.y ?? Number.NaN,
    ]),
    ...(p.kind === "bar" ? { fill: `plot-${k}` } : { strokeFill: `plot-${k}` }),
  }));

  const xAxis = new Side(m.xAxis, { ...AXIS, ...own.xAxis }, level ? "left" : "bottom");
  const yAxis = new Side(m.yAxis, { ...AXIS, ...own.yAxis }, level ? "top" : "left");
  let plotW = Math.floor((c.width * c.plotReservedSpacePercent) / 100);
  let plotH = Math.floor((c.height * c.plotReservedSpacePercent) / 100);
  let spareW = c.width - plotW;
  let spareH = c.height - plotH;

  const titleNeeds = c.titleFontSize + 2 * c.titlePadding;
  const titled = Boolean(c.showTitle && m.title && titleNeeds <= spareH);
  const titleH = titled ? titleNeeds : 0;
  spareH -= titleH;
  // The axis beside the categories first: the other has what it leaves.
  xAxis.measure({ width: spareW, height: spareH });
  if (level) spareW -= xAxis.width;
  else spareH -= xAxis.height;
  yAxis.measure({ width: spareW, height: spareH });
  if (level) spareH -= yAxis.height;
  else spareW -= yAxis.width;
  const plotX = level ? xAxis.width : yAxis.width;
  const plotY = titleH + (level ? yAxis.height : 0);

  const font = c.legendFontSize;
  const [mark, gap, between] = [font * 0.75, font * 0.35, font * 0.5];
  let listed = c.showLegend ? plots.filter((p) => p.title) : [];
  let legendW = 0;
  let legendH = 0;
  if (listed.length) {
    const names = listed.map((p) => p.title);
    legendW = c.legendPadding * 2 + mark + gap + textWidth(names, font);
    legendH = c.legendPadding * 2 + listed.length * font + (listed.length - 1) * between;
    if (legendW > spareW || legendH > plotH) {
      listed = [];
      legendW = legendH = 0;
    }
  }
  plotW += Math.max(0, spareW - legendW);
  plotH += Math.max(0, spareH);

  const along: [number, number] = [plotX, plotX + plotW];
  const down: [number, number] = [plotY, plotY + plotH];
  if (level) {
    yAxis.put(plotX, titleH, along);
    xAxis.put(0, plotY, down);
  } else {
    xAxis.put(plotX, plotY + plotH, along);
    yAxis.put(0, plotY, down);
  }
  if (plots.some((p) => p.type === "bar")) xAxis.roomForBars();

  const elements: Drawable[] = [];
  plots.forEach((p, k) => {
    const at = p.data.map(([x, y]) => [xAxis.place(x), yAxis.place(y)] as const);
    if (p.type === "bar") {
      const wide = Math.min(xAxis.outer * 2, xAxis.tickDistance()) * 0.95;
      elements.push({
        type: "rect",
        groupTexts: ["plot", `bar-plot-${k}`],
        data: at.map(([a, v]) =>
          level
            ? { x: plotX, y: a - wide / 2, width: v - plotX, height: wide }
            : { x: a - wide / 2, y: v, width: wide, height: plotY + plotH - v },
        ),
      });
      return;
    }
    if (!at.length) return;
    const points = at.map(([a, v]) => (level ? [v, a] : [a, v]));
    const lone = points.length === 1 ? "Z" : "";
    elements.push({
      type: "path",
      groupTexts: ["plot", `line-plot-${k}`],
      data: [{ path: `M${points.map((pt) => pt.join(",")).join("L")}${lone}`, strokeWidth: 2 }],
    });
    const labels = m.plots[k].pointLabels ?? [];
    const data = points.flatMap(([x, y], i) =>
      labels[i]
        ? [
            {
              text: labels[i],
              x: level ? x + 10 : x,
              y: level ? y : y - 10,
              fontSize: 12,
              rotation: 0,
              verticalPos: "middle",
              horizontalPos: level ? "left" : "center",
            },
          ]
        : [],
    );
    if (data.length)
      elements.push({ type: "text", groupTexts: ["plot", `line-plot-${k}`, "labels"], data });
  });

  if (titled) {
    // Over the plot, and moved to stay on the chart if it is wider.
    const half = Math.min(textWidth([m.title!], c.titleFontSize), c.width) / 2;
    const middle = Math.min(Math.max(plotX + plotW / 2, half), c.width - half);
    elements.unshift({
      type: "text",
      groupTexts: ["chart-title"],
      data: [
        {
          text: m.title,
          x: middle,
          y: titleH / 2,
          fontSize: c.titleFontSize,
          rotation: 0,
          verticalPos: "middle",
          horizontalPos: "center",
        },
      ],
    });
  }

  if (listed.length) {
    const x = plotX + plotW + c.legendPadding;
    const y = plotY + Math.max((plotH - legendH) / 2, 0) + c.legendPadding;
    const row = (i: number) => y + i * (font + between);
    const rects = listed.flatMap((p, i) =>
      p.type === "bar" ? [{ x, y: row(i), width: mark, height: mark, fill: p.fill }] : [],
    );
    const paths = listed.flatMap((p, i) => {
      const mid = row(i) + mark / 2;
      return p.type === "line"
        ? [
            {
              path: `M ${x},${mid} L ${x + mark},${mid}`,
              strokeFill: p.strokeFill,
              strokeWidth: 2,
            },
          ]
        : [];
    });
    elements.push(
      { type: "rect", groupTexts: ["legend", "markers"], data: rects },
      { type: "path", groupTexts: ["legend", "markers"], data: paths },
      {
        type: "text",
        groupTexts: ["legend", "label"],
        data: listed.map((p, i) => ({
          text: p.title,
          x: x + mark + gap,
          y: row(i) + mark / 2,
          fontSize: font,
          rotation: 0,
          verticalPos: "middle",
          horizontalPos: "left",
        })),
      },
    );
  }
  elements.push(...xAxis.draw(), ...yAxis.draw());

  return {
    getDrawableElem: () => elements,
    getXYChartData: () => ({ plots }),
    getChartConfig: () => ({ width: c.width, height: c.height, chartOrientation: orientation }),
  };
}
