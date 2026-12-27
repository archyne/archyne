/**
 * The shapes Mermaid only has as `@{ shape: … }`, with no brackets of their own.
 *
 * Each body is one polygon, curves sampled into it, and never a path: what a
 * connection meets is worked out from the body's points (`outlineDepth`), so a
 * link reaches a document's wave or a cloud's bump and not the box round it.
 * One body also for what looks like a stack of sheets — the silhouette, with
 * the edges between the sheets drawn over it — so that a colour paints it once.
 */
import type { NamedShape, Shape } from "../model/types";
import type { Paint, Primitive } from "./shapes";

type Point = [number, number];

const poly = (points: Point[], paint: Paint = "fill"): Primitive => ({
  kind: "polygon",
  paint,
  // Sampled curves: two decimals are more than a screen shows.
  points: points.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]),
});
const line = (d: string): Primitive => ({ kind: "path", paint: "line", d });
const oval = (cx: number, cy: number, rx: number, ry: number, paint: Paint): Primitive => ({
  kind: "ellipse",
  paint,
  cx,
  cy,
  rx,
  ry,
});

/** `steps + 1` values from `a` to `b`. */
const along = (a: number, b: number, steps: number): number[] =>
  Array.from({ length: steps + 1 }, (_, i) => a + ((b - a) * i) / steps);

/** Part of an ellipse, in degrees: 0 is right, 90 down. */
const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number) =>
  along(from, to, Math.max(4, Math.ceil(Math.abs(to - from) / 12))).map((deg): Point => {
    const t = (deg * Math.PI) / 180;
    return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
  });

/** An ellipse whose radius swells and shrinks: a cloud, a bang. */
const bumpy = (w: number, h: number, bumps: number, radius: (bump: number) => number) =>
  along(0, 360, bumps * 8).map((deg): Point => {
    const t = (deg * Math.PI) / 180;
    const r = radius(Math.abs(Math.sin((bumps * t) / 2)));
    return [w / 2 + (w / 2 - 1) * r * Math.cos(t), h / 2 + (h / 2 - 1) * r * Math.sin(t)];
  });

/** How deep a document's wave is, up and down. */
const swell = (h: number) => Math.min(h / 9, 8);

/** The bottom of a sheet that ends in a wave: its height at `x`. */
const waveAt = (x: number, right: number, bottom: number, a: number) =>
  bottom - a + a * Math.sin(1.7 * Math.PI * ((x - 1) / Math.max(1, right - 1)));

/** That bottom, from right to left. */
const wave = (right: number, bottom: number, a: number): Point[] =>
  along(right, 1, 24).map((x) => [x, waveAt(x, right, bottom, a)]);

/** The bar along the top of a window. */
const BAR = 16;
const windowFrame = (w: number, h: number): Primitive[] => [
  { kind: "rect", paint: "fill", x: 1, y: 1, width: w - 2, height: h - 2, rx: 8 },
  line(`M1 ${BAR} H${w - 1}`),
];

const sheet = (w: number, h: number): Primitive =>
  poly([[1, 1], [w - 1, 1], ...wave(w - 1, h - 1, swell(h))]);

const box = (w: number, h: number): Extract<Primitive, { kind: "rect" }> => ({
  kind: "rect",
  paint: "fill",
  x: 1,
  y: 1,
  width: Math.max(0, w - 2),
  height: Math.max(0, h - 2),
});

/** Sheets behind the front one, each this much up and to the right. */
const STEP = 5;
/** The silhouette of three sheets, given the front one's bottom edge. */
function stack(w: number, bottom: (right: number) => Point[]): Primitive[] {
  const [s, r] = [STEP, w - 1];
  const front = bottom(r - 2 * s);
  const end = front[0][1];
  return [
    poly([
      [1, 1 + 2 * s],
      [1 + s, 1 + 2 * s],
      [1 + s, 1 + s],
      [1 + 2 * s, 1 + s],
      [1 + 2 * s, 1],
      [r, 1],
      [r, end - 2 * s],
      [r - s, end - 2 * s],
      [r - s, end - s],
      [r - 2 * s, end - s],
      ...front,
    ]),
    line(`M${1 + s} ${1 + 2 * s} H${r - 2 * s} V${end - s}`),
    line(`M${1 + 2 * s} ${1 + s} H${r - s} V${end - 2 * s}`),
  ];
}

/** A curly brace against the left edge, or the right one. */
const brace = (w: number, h: number, right: boolean): Primitive => {
  const x = (v: number) => (right ? w - v : v);
  const c = Math.min(8, h / 5);
  return line(
    `M${x(12)} 1 Q${x(6.5)} 1 ${x(6.5)} ${1 + c} V${h / 2 - c} Q${x(6.5)} ${h / 2} ${x(1)} ${h / 2}` +
      ` Q${x(6.5)} ${h / 2} ${x(6.5)} ${h / 2 + c} V${h - 1 - c} Q${x(6.5)} ${h - 1} ${x(12)} ${h - 1}`,
  );
};

/** A barrel standing up, its lid `ry` deep. */
const barrel = (w: number, h: number, ry: number, foot = 1): Primitive => {
  const rx = (w - 2) / 2;
  return poly([
    ...arc(w / 2, 1 + ry, rx, ry, 180, 360),
    ...arc(w / 2, h - 1 - ry, rx * foot, ry, 0, 180),
  ]);
};
const rim = (w: number, y: number, ry: number) =>
  line(`M1 ${y} A${(w - 2) / 2} ${ry} 0 0 0 ${w - 1} ${y}`);

/** What a person's head and shoulders measure in a box. */
const headOf = (w: number, h: number) => Math.min(w * 0.18, h * 0.24);

const DRAW: Record<NamedShape, (w: number, h: number) => Primitive[]> = {
  doc: (w, h) => [sheet(w, h)],
  docs: (w, h) => stack(w, (right) => wave(right, h - 1, swell(h))),
  "lin-doc": (w, h) => [
    sheet(w, h),
    line(`M9 1 V${waveAt(9, w - 1, h - 1, swell(h)).toFixed(1)}`),
  ],
  "tag-doc": (w, h) => {
    const at = (x: number) => waveAt(x, w - 1, h - 1, swell(h)).toFixed(1);
    return [
      sheet(w, h),
      line(`M${w - 15} ${at(w - 15)} Q${w - 13} ${+at(w - 1) - 9} ${w - 1} ${+at(w - 1) - 12}`),
    ];
  },
  "notch-rect": (w, h) => {
    const c = Math.min(12, w / 4, h / 2);
    return [
      poly([
        [1 + c, 1],
        [w - 1, 1],
        [w - 1, h - 1],
        [1, h - 1],
        [1, 1 + c],
      ]),
    ];
  },
  "lin-rect": (w, h) => [box(w, h), line(`M9 1 V${h - 1}`)],
  "div-rect": (w, h) => [box(w, h), line(`M1 ${h * 0.2} H${w - 1}`)],
  "win-pane": (w, h) => [box(w, h), line(`M9 1 V${h - 1} M1 9 H${w - 1}`)],
  "st-rect": (w, h) =>
    stack(w, (right) => [
      [right, h - 1],
      [1, h - 1],
    ]),
  "tag-rect": (w, h) => [box(w, h), line(`M${w - 13} ${h - 1} L${w - 1} ${h - 13}`)],
  "sl-rect": (w, h) => [
    poly([
      [1, h * 0.3],
      [w - 1, 1],
      [w - 1, h - 1],
      [1, h - 1],
    ]),
  ],
  "bow-rect": (w, h) => {
    const r = Math.min(12, w * 0.1);
    return [
      poly([
        ...arc(1 + r, h / 2, r, h / 2 - 1, 90, 270),
        ...arc(w - 1, h / 2, r, h / 2 - 1, 270, 90),
      ]),
    ];
  },
  delay: (w, h) => {
    const r = Math.min(h / 2, w / 2) - 1;
    return [poly([[1, h - 1], [1, 1], ...arc(w - 1 - r, h / 2, r, h / 2 - 1, -90, 90)])];
  },
  "curv-trap": (w, h) => {
    const c = Math.min(h / 2, w * 0.18);
    const r = Math.min(h / 2, w * 0.14);
    return [
      poly([[c, h - 1], [1, h / 2], [c, 1], ...arc(w - 1 - r, h / 2, r, h / 2 - 1, -90, 90)]),
    ];
  },
  "notch-pent": (w, h) => [
    poly([
      [w * 0.1, 1],
      [w * 0.9, 1],
      [w - 1, h * 0.22],
      [w - 1, h - 1],
      [1, h - 1],
      [1, h * 0.22],
    ]),
  ],
  flag: (w, h) => {
    const a = swell(h);
    const edge = (y: number): Point[] =>
      along(1, w - 1, 28).map((x) => [
        x,
        y + a * Math.sin((2 * Math.PI * (x - 1)) / Math.max(1, w - 2)),
      ]);
    return [poly([...edge(1 + a), ...edge(h - 1 - a).reverse()])];
  },
  tri: (w, h) => [
    poly([
      [w / 2, 1],
      [w - 1, h - 1],
      [1, h - 1],
    ]),
  ],
  "flip-tri": (w, h) => [
    poly([
      [1, 1],
      [w - 1, 1],
      [w / 2, h - 1],
    ]),
  ],
  "h-cyl": (w, h) => {
    const [rx, ry] = [8, h / 2 - 1];
    return [
      poly([
        ...arc(1 + rx, h / 2, rx, ry, 90, 270),
        ...arc(w - 1 - rx, h / 2, rx, ry, -90, 90),
      ]),
      line(`M${w - 1 - rx} 1 A${rx} ${ry} 0 0 0 ${w - 1 - rx} ${h - 1}`),
    ];
  },
  "lin-cyl": (w, h) => [barrel(w, h, 8), rim(w, 9, 8), rim(w, 15, 8)],
  // Open at the sides: a body with no border, a line above and one below.
  datastore: (w, h) => [
    { ...box(w, h), edgeless: true },
    line(`M1 1 H${w - 1} M1 ${h - 1} H${w - 1}`),
  ],
  bucket: (w, h) => {
    const ry = Math.max(4, Math.min(w * 0.08, 10));
    return [barrel(w, h, ry, 0.72), rim(w, 1 + ry, ry)];
  },
  folder: (w, h) => {
    const tab = Math.max(6, Math.min(h * 0.16, 14));
    return [
      poly([
        [1, 1],
        [w * 0.38, 1],
        [w * 0.38, 1 + tab],
        [w - 1, 1 + tab],
        [w - 1, h - 1],
        [1, h - 1],
      ]),
    ];
  },
  console: (w, h) => [...windowFrame(w, h), line("M8 5 l4 3.5 l-4 3.5 M15 12 h6")],
  browser: (w, h) => [
    ...windowFrame(w, h),
    ...[10, 18, 26].map((x) => oval(x, 8.5, 2, 2, "line")),
    line(`M34 5 H${w - 9} V12 H34 Z`),
  ],
  person: (w, h) => {
    const r = headOf(w, h);
    const top = 1 + 1.73 * r;
    const c = Math.min(w * 0.17, (h - top) * 0.45);
    // Down to where the head meets the shoulders, 47° below its middle.
    return [
      poly([
        ...arc(w / 2, 1 + r, r, r, 133, 407),
        ...arc(w - 1 - c, top + c, c, c, -90, 0),
        ...arc(w - 1 - c, h - 1 - c, c, c, 0, 90),
        ...arc(1 + c, h - 1 - c, c, c, 90, 180),
        ...arc(1 + c, top + c, c, c, 180, 270),
      ]),
      // The rest of the head, over the shoulders.
      line(
        `M${w / 2 - 0.68 * r} ${1 + 1.73 * r} A${r} ${r} 0 0 0 ${w / 2 + 0.68 * r} ${1 + 1.73 * r}`,
      ),
    ];
  },
  cloud: (w, h) => [poly(bumpy(w, h, 9, (b) => 0.84 + 0.16 * b))],
  bang: (w, h) => [poly(bumpy(w, h, 14, (b) => 1 - 0.17 * b))],
  text: (w, h) => [{ ...box(w, h), paint: "ghost" }],
  brace: (w, h) => [brace(w, h, false)],
  "brace-r": (w, h) => [brace(w, h, true)],
  braces: (w, h) => [brace(w, h, false), brace(w, h, true)],
  "sm-circ": (w, h) => [oval(w / 2, h / 2, w / 2 - 1, h / 2 - 1, "fill")],
  "f-circ": (w, h) => [oval(w / 2, h / 2, w / 2 - 1, h / 2 - 1, "solid")],
  "fr-circ": (w, h) => [
    oval(w / 2, h / 2, w / 2 - 1, h / 2 - 1, "fill"),
    oval(w / 2, h / 2, w / 4, h / 4, "solid"),
  ],
  "cross-circ": (w, h) => {
    const [x, y] = [(w / 2 - 1) * Math.SQRT1_2, (h / 2 - 1) * Math.SQRT1_2];
    return [
      oval(w / 2, h / 2, w / 2 - 1, h / 2 - 1, "fill"),
      line(`M${w / 2 - x} ${h / 2 - y} l${2 * x} ${2 * y} m0 ${-2 * y} l${-2 * x} ${2 * y}`),
    ];
  },
  fork: (w, h) => [box(w, h)],
  hourglass: (w, h) => [
    poly([
      [1, 1],
      [w - 1, 1],
      [1, h - 1],
      [w - 1, h - 1],
    ]),
  ],
  bolt: (w, h) => [
    poly([
      [w - 1, 1],
      [1, h * 0.55],
      [w * 0.6, h * 0.55],
      [1, h - 1],
      [w - 1, h * 0.45],
      [w * 0.4, h * 0.45],
    ]),
  ],
};

/** The primitives of a shape with no brackets, or null for one that has them. */
export function namedGeometry(shape: Shape, w: number, h: number): Primitive[] | null {
  return Object.hasOwn(DRAW, shape) ? DRAW[shape as NamedShape](w, h) : null;
}

const WORDLESS: ReadonlySet<Shape> = new Set<Shape>([
  "sm-circ",
  "f-circ",
  "fr-circ",
  "cross-circ",
  "fork",
  "hourglass",
  "bolt",
]);
/** A shape Mermaid draws without its label, whatever the file gives it. */
export function isWordless(shape: Shape): boolean {
  return WORDLESS.has(shape);
}

const OPEN: ReadonlySet<Shape> = new Set<Shape>(["text", "brace", "brace-r", "braces"]);
/** A shape with no body: its words stand on the ground behind it. */
export function isOpen(shape: Shape): boolean {
  return OPEN.has(shape);
}

/**
 * How far down from the middle of its box a shape's words go: out of a
 * window's bar, a document's wave, the narrow end of a triangle.
 */
export function labelDrop(shape: Shape, w: number, h: number): number {
  switch (shape) {
    case "doc":
    case "lin-doc":
    case "tag-doc":
      return -swell(h) / 2;
    case "docs":
      return STEP - swell(h) / 2;
    case "st-rect":
      return STEP;
    case "div-rect":
      return h * 0.1;
    case "win-pane":
      return 4;
    case "sl-rect":
      return h * 0.1;
    case "tri":
      return h / 5;
    case "flip-tri":
      return -h / 5;
    case "lin-cyl":
      return 9;
    case "cylinder":
      return 0;
    case "bucket":
      return 6;
    case "folder":
      return Math.max(6, Math.min(h * 0.16, 14)) / 2;
    case "console":
    case "browser":
      return BAR / 2;
    case "person":
      return 0.86 * headOf(w, h);
    default:
      return 0;
  }
}
