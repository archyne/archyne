/**
 * A formula, drawn as shapes and text.
 *
 * KaTeX can write a formula two ways, and neither is a drawing: HTML that wants
 * its stylesheet and a dozen fonts, or MathML that wants a browser. Put into an
 * SVG either one needs a `<foreignObject>`, whose content is not painted
 * anywhere but on a web page — the hole `renderSvg` explains above its own
 * text. So KaTeX is asked for MathML, which says what a formula *is*, and this
 * sets it: one drawing, the same on the canvas, in an SVG, a PNG and a PDF.
 *
 * It is not TeX. It knows the handful of rules that make a formula read as one
 * — scripts smaller and shifted, a fraction on its line, brackets as tall as
 * what they hold, room round `+` and `=` — and takes the sizes of letters from
 * the same measuring every label uses. Pure: MathML in, `MathBox` out.
 */
import { MATH_EM as EM, type MathBox } from "../render/mathBox";
import { esc, n } from "../render/svgText";
import { textMetrics, type TextMetrics } from "../textMetrics";

const LETTERS = `Cambria, "STIX Two Text", "Times New Roman", serif`;
const SIGNS = `"Cambria Math", "STIX Two Math", "Latin Modern Math", Cambria, serif`;

/** The height of a minus: what fractions and tall brackets are centred on. */
const AXIS = 0.26;
/** The thickness of a fraction's line, and of anything else ruled. */
const RULE = 0.05;
/** A script's size, and that of a script's script. */
const SCALES = [1, 0.7, 0.55];

/** Something with a place on a line: all in ems, `draw` in units. */
interface Box {
  w: number;
  /** Above the baseline, and below it. */
  a: number;
  d: number;
  draw(x: number, y: number): string;
  /** What it is to its neighbours, which decides the room between them. */
  as?: "bin" | "rel" | "open" | "close" | "punct" | "func";
  /** Room it asks for itself, in place of what its kind would get. */
  room?: [number, number];
  /** A sign whose limits go above and below it. */
  large?: boolean;
}

interface Style {
  level: number;
  display: boolean;
}

const EMPTY: Box = { w: 0, a: 0, d: 0, draw: () => "" };

const RELATIONS = new Set("=<>≤≥≠≈≡∼≃≅∝≺≻⪯⪰≪≫∈∉∋⊂⊃⊆⊇⊊⊋⊢⊣⊨⊥∥→←↔⇒⇐⇔↦⟶⟵⟷⟹⟸⟺↪↩⇌↑↓≐≜≔:∣∤");
const BINARY = new Set("+−-±∓×÷·⋅∗*∘∙⊕⊖⊗⊙∪∩∧∨∖⊎⊔⊓†‡⋆");
const LARGE = new Set("∑∏∐⋃⋂⋁⋀⨁⨂⨀⨄⨆");
const INTEGRALS = new Set("∫∬∭∮∯∰");
const OPEN = new Set("([{⟨⌈⌊⟦");
const CLOSE = new Set(")]}⟩⌉⌋⟧");
const APPLY = "\u2061";

/** Where Unicode keeps the letters of a face, and the few it has elsewhere. */
const FACES: Record<string, { upper: number; lower: number; digit?: number; odd: string }> = {
  "double-struck": { upper: 0x1d538, lower: 0x1d552, digit: 0x1d7d8, odd: "CℂHℍNℕPℙQℚRℝZℤ" },
  script: { upper: 0x1d49c, lower: 0x1d4b6, odd: "BℬEℰFℱHℋIℐLℒMℳRℛeℯgℊoℴ" },
  fraktur: { upper: 0x1d504, lower: 0x1d51e, odd: "CℭHℌIℑRℜZℨ" },
};

function inFace(text: string, variant: string): string {
  const face = FACES[variant];
  if (!face) return text;
  return [...text]
    .map((ch) => {
      const at = face.odd.indexOf(ch);
      if (at >= 0) return face.odd[at + 1];
      if (/[A-Z]/.test(ch)) return String.fromCodePoint(face.upper + ch.charCodeAt(0) - 65);
      if (/[a-z]/.test(ch)) return String.fromCodePoint(face.lower + ch.charCodeAt(0) - 97);
      if (/\d/.test(ch) && face.digit) return String.fromCodePoint(face.digit + Number(ch));
      return ch;
    })
    .join("");
}

/** A line through `points`, `t` thick, as a shape to fill: nothing here is stroked. */
function ruled(points: [number, number][], t = RULE): string {
  let d = "";
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i - 1];
    const [x2, y2] = points[i];
    const len = Math.hypot(x2 - x1, y2 - y1) || 1;
    const ux = ((x2 - x1) / len) * (t / 2);
    const uy = ((y2 - y1) / len) * (t / 2);
    // Run on by half its thickness, so two that meet leave no notch.
    const at = (x: number, y: number) => `${n(x * EM)},${n(y * EM)}`;
    d +=
      `M${at(x1 - ux - uy, y1 - uy + ux)}L${at(x2 + ux - uy, y2 + uy + ux)}` +
      `L${at(x2 + ux + uy, y2 + uy - ux)}L${at(x1 - ux + uy, y1 - uy - ux)}Z`;
  }
  return `<path d="${d}"/>`;
}

const dot = (x: number, y: number): string =>
  `<circle cx="${n(x * EM)}" cy="${n(y * EM)}" r="${n(0.05 * EM)}"/>`;

/** A length an attribute gives, in ems. */
function ems(value: string | null | undefined): number {
  const v = Number.parseFloat(value ?? "");
  if (!Number.isFinite(v)) return 0;
  return /pt$/.test(value!) ? v / 10 : /px$/.test(value!) ? v / 16 : v;
}

export function layoutMath(math: Element, metrics: TextMetrics = textMetrics()): MathBox {
  const box = row([...math.children], { level: 0, display: true });
  return { markup: box.draw(0, 0), width: box.w, ascent: box.a, descent: box.d };

  /* ---------- letters and signs ---------- */

  function glyphs(
    text: string,
    size: number,
    opts: { italic?: boolean; bold?: boolean; sign?: boolean; mono?: boolean } = {},
  ): Box {
    const family = opts.mono ? "Consolas, monospace" : opts.sign ? SIGNS : LETTERS;
    const font = {
      family,
      size: EM,
      ...(opts.bold ? { weight: 600 } : {}),
      ...(opts.italic ? { style: "italic" as const } : {}),
    };
    const w = (metrics.measure(text, font).width / EM) * size;
    const low = /[gjpqyQ,;()[\]{}|/∣⟨⟩⌈⌉⌊⌋βγζημξρφχψς]/.test(text);
    const short = /^[acegmnopqrsuvwxyzαγεηικμνοπρστυχω.,·]+$/.test(text);
    return {
      w,
      a: (short ? 0.48 : 0.7) * size,
      d: (low ? 0.22 : 0.02) * size,
      draw: (x, y) =>
        `<text x="${n(x * EM)}" y="${n(y * EM)}" font-size="${n(size * EM)}" font-family="${esc(family)}"` +
        `${opts.italic ? ` font-style="italic"` : ""}${opts.bold ? ` font-weight="600"` : ""}>${esc(text)}</text>`,
    };
  }

  function letters(el: Element, st: Style): Box {
    // `esc` does not see a no-break space, and SVG would drop a plain one.
    const text = (el.textContent ?? "").replace(/\s/g, "\u00a0");
    const variant = el.getAttribute("mathvariant") ?? "";
    const single = el.localName === "mi" && [...text].length === 1;
    const box = glyphs(inFace(text, variant), SCALES[st.level], {
      italic: variant.includes("italic") || (single && !variant),
      bold: variant.includes("bold"),
      mono: variant === "monospace",
      sign: variant in FACES || /[^\p{L}\p{N}\p{P}\s]/u.test(text),
    });
    return el.localName === "mi" && !single && !variant ? { ...box, as: "func" } : box;
  }

  /** A bracket, `reach` ems up and down from the axis: stretched when that is tall. */
  function bracket(text: string, size: number, reach = 0): Box {
    const box = glyphs(text, size, { sign: true });
    const tall = (reach * 2) / (0.95 * size);
    if (tall <= 1.15) return { ...box, a: 0.75 * size, d: 0.22 * size };
    // The glyph spans 0.75 above to 0.20 below, about a middle at 0.275.
    const middle = 0.275 * size * tall;
    return {
      w: box.w,
      a: AXIS + reach,
      d: reach - AXIS,
      draw: (x, y) =>
        `<g transform="translate(${n(x * EM)},${n((y - AXIS + middle) * EM)}) scale(1,${n(tall)})">${box.draw(0, 0)}</g>`,
    };
  }

  function sign(el: Element, st: Style): Box {
    const text = (el.textContent ?? "").trim();
    const size = SCALES[st.level];
    if (!text || text === APPLY || /^[\u2062-\u2064]$/.test(text)) return EMPTY;
    const asked: Pick<Box, "room"> = el.hasAttribute("lspace")
      ? { room: [ems(el.getAttribute("lspace")), ems(el.getAttribute("rspace"))] }
      : {};
    if (LARGE.has(text) || INTEGRALS.has(text)) {
      const by = st.display && st.level === 0 ? (LARGE.has(text) ? 1.45 : 1.8) : 1.1;
      const box = glyphs(text, size * by, { sign: true });
      const half = 0.5 * size * by;
      const middle = 0.27 * size * by;
      return {
        w: box.w,
        a: AXIS + half,
        d: half - AXIS,
        draw: (x, y) => box.draw(x, y - AXIS + middle),
        large: LARGE.has(text),
        room: [0, 0.12],
        ...asked,
      };
    }
    if (OPEN.has(text) || CLOSE.has(text) || text === "|" || text === "‖") {
      const first = el.previousElementSibling === null;
      const as = OPEN.has(text) || (!CLOSE.has(text) && first) ? "open" : "close";
      return { ...bracket(text, size), as };
    }
    const named = text.length > 1 && /^\p{L}+$/u.test(text);
    const box = glyphs(text, size, { sign: !named });
    if (named) return { ...box, as: "func", ...asked };
    if (RELATIONS.has(text)) return { ...box, as: "rel", ...asked };
    if (BINARY.has(text)) return { ...box, as: "bin", ...asked };
    if (/^[,;]$/.test(text)) return { ...box, as: "punct", ...asked };
    return { ...box, ...asked };
  }

  /* ---------- a line of them ---------- */

  function row(els: Element[], st: Style): Box {
    const parts: { box: Box; at: number }[] = [];
    let x = 0;
    let a = 0;
    let d = 0;
    let before: Box["as"] | "start" | undefined = "start";
    const items = els.map((el) => {
      const text = (el.textContent ?? "").trim();
      const fence = el.localName === "mo" && el.getAttribute("fence") === "true";
      return { el, text, fence, box: fence ? EMPTY : inner(el, st) };
    });
    for (const { box } of items) {
      a = Math.max(a, box.a);
      d = Math.max(d, box.d);
    }
    // Brackets that stretch take the height of the rest of their line.
    const reach = Math.max(a - AXIS, d + AXIS) + 0.02;
    for (const [i, it] of items.entries()) {
      if (!it.fence) continue;
      if (it.text === "" || it.text === ".") continue;
      const opens = OPEN.has(it.text) || (!CLOSE.has(it.text) && i === 0);
      it.box = { ...bracket(it.text, SCALES[st.level], reach), as: opens ? "open" : "close" };
      a = Math.max(a, it.box.a);
      d = Math.max(d, it.box.d);
    }
    for (const [i, { box, text, el }] of items.entries()) {
      const next = items[i + 1];
      let left = 0;
      let right = 0;
      let as = box.as;
      if (text === APPLY && el.localName === "mo") {
        // Between a function's name and what it is of, unless that is bracketed.
        if (next && next.box.as !== "open") x += 0.167;
        before = undefined;
        continue;
      }
      if (
        as === "bin" &&
        (before === "start" || (before && before !== "close" && before !== "func"))
      ) {
        // A sign, and not a sum: `-x`, `= -1`.
        as = undefined;
      }
      if (as === "bin" && !next) as = undefined;
      if (st.level === 0) {
        if (as === "bin") left = right = 0.2;
        if (as === "rel") left = right = 0.26;
      }
      if (as === "punct") right = 0.167;
      if (as === "func" && (before === undefined || before === "close")) left = 0.167;
      // A function whose name has something under it — `\lim` — and what it is of.
      if (!as && before === "func") left = 0.167;
      if (box.room) [left, right] = box.room;
      if (before === "start") left = 0;
      if (!next) right = 0;
      x += left;
      parts.push({ box, at: x });
      x += box.w + right;
      if (box.w !== 0 || as) before = as;
    }
    const only = parts.length === 1 ? parts[0].box : undefined;
    return {
      w: Math.max(0, x),
      a,
      d,
      draw: (x0, y) => parts.map((p) => p.box.draw(x0 + p.at, y)).join(""),
      ...(only?.as ? { as: only.as } : {}),
      ...(only?.large ? { large: true } : {}),
    };
  }

  /* ---------- the constructions ---------- */

  function script(el: Element | undefined, st: Style): Box {
    return el ? inner(el, { level: Math.min(2, st.level + 1), display: false }) : EMPTY;
  }

  function scripts(el: Element, st: Style): Box {
    const [baseEl, one, two] = [...el.children];
    const base = inner(baseEl, st);
    const down = el.localName === "msup" ? EMPTY : script(one, st);
    const up = el.localName === "msup" ? script(one, st) : script(two, st);
    const size = SCALES[st.level];
    const tall = base.a > 0.9 * size;
    let raise = tall ? base.a - 0.3 * size : 0.38 * size;
    let lower = tall ? base.d + 0.08 * size : 0.17 * size;
    raise = Math.max(raise, up.d + 0.25 * size);
    lower = Math.max(lower, down.a - 0.42 * size);
    if (up.w && down.w) {
      const gap = raise - up.d - (down.a - lower);
      if (gap < 0.08 * size) lower += 0.08 * size - gap;
    }
    const lean = INTEGRALS.has((baseEl.textContent ?? "").trim()) ? 0.12 : 0;
    const w = base.w + Math.max(up.w && up.w + 0.04, down.w && down.w - lean + 0.02);
    return {
      w,
      a: Math.max(base.a, up.w ? raise + up.a : 0),
      d: Math.max(base.d, down.w ? lower + down.d : 0),
      draw: (x, y) =>
        base.draw(x, y) +
        up.draw(x + base.w + 0.04, y - raise) +
        down.draw(x + base.w - lean + 0.02, y + lower),
      ...(base.as ? { as: base.as } : {}),
      ...(lean ? { room: [0, 0.12] as [number, number] } : {}),
    };
  }

  /** A sign as wide as what it stands over or under; its own top at y = 0. */
  function stretched(
    text: string,
    w: number,
  ): { h: number; draw(x: number, y: number): string } | null {
    const at = (points: [number, number][]) => (x: number, y: number) =>
      ruled(points.map(([px, py]) => [x + px, y + py]));
    switch (text) {
      case "‾":
      case "¯":
      case "_":
      case "―":
        return {
          h: RULE,
          draw: at([
            [0, RULE / 2],
            [w, RULE / 2],
          ]),
        };
      case "⃗":
      case "→":
        return {
          h: 0.2,
          draw: (x, y) =>
            at([
              [0, 0.1],
              [w, 0.1],
            ])(x, y) +
            at([
              [w - 0.12, 0.01],
              [w, 0.1],
              [w - 0.12, 0.19],
            ])(x, y),
        };
      case "←":
        return {
          h: 0.2,
          draw: (x, y) =>
            at([
              [0, 0.1],
              [w, 0.1],
            ])(x, y) +
            at([
              [0.12, 0.01],
              [0, 0.1],
              [0.12, 0.19],
            ])(x, y),
        };
      case "~":
      case "˜":
        return {
          h: 0.15,
          draw: at([
            [0, 0.13],
            [w * 0.3, 0.03],
            [w * 0.7, 0.12],
            [w, 0.02],
          ]),
        };
      case "ˇ":
      case "˘":
        return {
          h: 0.16,
          draw: at([
            [0, 0.02],
            [w / 2, 0.14],
            [w, 0.02],
          ]),
        };
      case "`":
      case "ˋ":
        return {
          h: 0.18,
          draw: at([
            [w * 0.3, 0.02],
            [w * 0.7, 0.16],
          ]),
        };
      case "´":
      case "ˊ":
        return {
          h: 0.18,
          draw: at([
            [w * 0.3, 0.16],
            [w * 0.7, 0.02],
          ]),
        };
      case "˙":
        return { h: 0.13, draw: (x, y) => dot(x + w / 2, y + 0.06) };
      case "¨":
        return {
          h: 0.13,
          draw: (x, y) => dot(x + w / 2 - 0.1, y + 0.06) + dot(x + w / 2 + 0.1, y + 0.06),
        };
      case "^":
      case "ˆ":
        return {
          h: 0.16,
          draw: at([
            [0, 0.14],
            [w / 2, 0.02],
            [w, 0.14],
          ]),
        };
      case "⏞":
        return {
          h: 0.24,
          draw: at([
            [0, 0.23],
            [0.08, 0.12],
            [w / 2 - 0.08, 0.12],
            [w / 2, 0.01],
            [w / 2 + 0.08, 0.12],
            [w - 0.08, 0.12],
            [w, 0.23],
          ]),
        };
      case "⏟":
        return {
          h: 0.24,
          draw: at([
            [0, 0.01],
            [0.08, 0.12],
            [w / 2 - 0.08, 0.12],
            [w / 2, 0.23],
            [w / 2 + 0.08, 0.12],
            [w - 0.08, 0.12],
            [w, 0.01],
          ]),
        };
      default:
        return null;
    }
  }

  function stacked(el: Element, st: Style): Box {
    const [baseEl, one, two] = [...el.children];
    const underEl = el.localName === "mover" ? undefined : one;
    const overEl = el.localName === "mover" ? one : two;
    const size = SCALES[st.level];
    const baseText = (baseEl.textContent ?? "").trim();
    const accent = el.getAttribute("accent") === "true";
    const isSign = (e?: Element) =>
      e?.localName === "mo" && (accent || e.getAttribute("stretchy") === "true");
    const limit = (e?: Element) => (e && !isSign(e) ? script(e, st) : EMPTY);
    const over = limit(overEl);
    const under = limit(underEl);

    let base = inner(baseEl, st);
    // An arrow with words on it is as long as the words.
    if (baseEl.localName === "mo" && baseEl.getAttribute("stretchy") === "true") {
      const w = Math.max(1.2 * size, over.w + 0.5, under.w + 0.5);
      const arrow = stretched(baseText, w);
      if (arrow) {
        const top = AXIS + arrow.h / 2;
        base = { w, a: top, d: 0, draw: (x, y) => arrow.draw(x, y - top), as: "rel" };
      }
    }

    const parts: { box: { draw(x: number, y: number): string }; w: number; y: number }[] = [];
    let { a, d } = base;
    const gap = 0.1 * size;
    if (isSign(overEl)) {
      const text = (overEl!.textContent ?? "").trim();
      // An arrow and a bar are as wide as what is under them; the marks on a
      // letter are not, unless they are asked to be (`\widehat`).
      const wide =
        overEl!.getAttribute("stretchy") === "true" || ["‾", "ˉ", "¯", "\u20d7"].includes(text);
      const most = wide ? Infinity : 0.4 * size;
      const w = Math.max(Math.min(base.w, most), 0.32 * size);
      const mark = stretched(text === "ˉ" ? "¯" : text, w);
      if (mark) {
        parts.push({ box: mark, w, y: -(a + 0.06 * size + mark.h) });
        a += 0.06 * size + mark.h;
      }
    } else if (over.w) {
      parts.push({ box: over, w: over.w, y: -(a + gap + over.d) });
      a += gap + over.d + over.a;
    }
    if (isSign(underEl)) {
      const mark = stretched((underEl!.textContent ?? "").trim(), base.w);
      if (mark) {
        parts.push({ box: mark, w: base.w, y: d + 0.06 * size });
        d += 0.06 * size + mark.h;
      }
    } else if (under.w) {
      parts.push({ box: under, w: under.w, y: d + gap + under.a });
      d += gap + under.a + under.d;
    }
    // Two marks side by side would run into one another.
    const w = Math.max(base.w, ...parts.map((p) => p.w + (accent ? 0.06 : 0)));
    return {
      w,
      a,
      d,
      draw: (x, y) =>
        base.draw(x + (w - base.w) / 2, y) +
        parts.map((p) => p.box.draw(x + (w - p.w) / 2, y + p.y)).join(""),
      ...(base.as ? { as: base.as } : {}),
      ...(base.large ? { room: [0, 0.14] as [number, number] } : {}),
    };
  }

  function fraction(el: Element, st: Style): Box {
    const [top, bottom] = [...el.children];
    // At its full size only where it stands alone; inside another, as a script.
    const own: Style = st.display
      ? { level: st.level, display: false }
      : { level: Math.min(2, st.level + 1), display: false };
    const num = inner(top, own);
    const den = inner(bottom, own);
    const line = el.getAttribute("linethickness") !== "0px";
    const gap = line ? 0.15 : 0.1;
    const w = Math.max(num.w, den.w) + 0.16;
    const up = AXIS + gap + num.d;
    const down = -AXIS + gap + den.a;
    return {
      w: w + 0.1,
      a: up + num.a,
      d: down + den.d,
      draw: (x, y) =>
        num.draw(x + 0.05 + (w - num.w) / 2, y - up) +
        den.draw(x + 0.05 + (w - den.w) / 2, y + down) +
        (line
          ? ruled([
              [x + 0.05, y - AXIS],
              [x + 0.05 + w, y - AXIS],
            ])
          : ""),
    };
  }

  function root(el: Element, st: Style): Box {
    const cube = el.localName === "mroot";
    const kids = [...el.children];
    const body = cube ? inner(kids[0], st) : row(kids, st);
    const index = cube ? inner(kids[1], { level: 2, display: false }) : EMPTY;
    const size = SCALES[st.level];
    const a = Math.max(body.a, 0.6 * size) + 0.12;
    const d = Math.max(body.d, 0.06);
    const lead = Math.max(0, index.w - 0.22 * size);
    const hook = 0.55 * size;
    return {
      w: lead + hook + body.w + 0.08,
      a: Math.max(a + RULE, index.w ? a * 0.45 + 0.12 + index.a : 0),
      d,
      draw: (x, y) => {
        const x0 = x + lead;
        return (
          index.draw(x, y - a * 0.45 - 0.08) +
          ruled([
            [x0, y - (a * 0.45 - d * 0.5)],
            [x0 + 0.12 * size, y - (a * 0.5 - d * 0.5)],
          ]) +
          ruled(
            [
              [x0 + 0.12 * size, y - (a * 0.5 - d * 0.5)],
              [x0 + 0.27 * size, y + d],
            ],
            RULE * 1.7,
          ) +
          ruled([
            [x0 + 0.27 * size, y + d],
            [x0 + hook - 0.05, y - a],
            [x0 + hook + body.w + 0.08, y - a],
          ]) +
          body.draw(x0 + hook, y)
        );
      },
    };
  }

  function table(el: Element, st: Style): Box {
    const size = SCALES[st.level];
    const rows = [...el.children]
      .filter((r) => r.localName === "mtr")
      .map((r) => [...r.children].map((c) => row([...c.children], { ...st, display: false })));
    const columns = Math.max(0, ...rows.map((r) => r.length));
    const per = (name: string, i: number, otherwise: string) => {
      const all = (el.getAttribute(name) ?? otherwise).trim().split(/\s+/);
      return all[Math.min(i, all.length - 1)];
    };
    const widths = Array.from({ length: columns }, (_, i) =>
      Math.max(0, ...rows.map((r) => r[i]?.w ?? 0)),
    );
    const lefts: number[] = [];
    let w = 0;
    for (const [i, cw] of widths.entries()) {
      lefts.push(w);
      w += cw + (i < columns - 1 ? ems(per("columnspacing", i, "1em")) * size : 0);
    }
    const baselines: number[] = [];
    let h = 0;
    for (const [i, r] of rows.entries()) {
      if (i > 0) h += 0.1 * size + ems(per("rowspacing", i - 1, "0.16em")) * size;
      const above = Math.max(0.72 * size, ...r.map((c) => c.a));
      baselines.push(h + above);
      h += above + Math.max(0.22 * size, ...r.map((c) => c.d));
    }
    const a = h / 2 + AXIS;
    return {
      w,
      a,
      d: h - a,
      draw: (x, y) => {
        const top = y - a;
        let out = "";
        for (const [i, r] of rows.entries()) {
          for (const [j, cell] of r.entries()) {
            const side = per("columnalign", j, "center");
            const spare = widths[j] - cell.w;
            const dx = side === "left" ? 0 : side === "right" ? spare : spare / 2;
            out += cell.draw(x + lefts[j] + dx, top + baselines[i]);
          }
        }
        for (let j = 1; j < columns; j++) {
          if (per("columnlines", j - 1, "none") === "none") continue;
          const cx = x + (lefts[j - 1] + widths[j - 1] + lefts[j]) / 2;
          out += ruled([
            [cx, top],
            [cx, top + h],
          ]);
        }
        return out;
      },
    };
  }

  function enclosed(el: Element, st: Style): Box {
    const body = row([...el.children], st);
    const kinds = (el.getAttribute("notation") ?? "").split(/\s+/);
    const pad = kinds.includes("box") ? 0.2 : 0;
    const w = body.w + pad * 2;
    const a = body.a + pad;
    const d = body.d + pad;
    const lines: [number, number][][] = [];
    if (pad) {
      lines.push([
        [0, -a],
        [w, -a],
        [w, d],
        [0, d],
        [0, -a],
      ]);
    }
    const slash: [number, number][] = [
      [0, d],
      [w, -a],
    ];
    if (kinds.includes("updiagonalstrike")) lines.push(slash);
    if (kinds.includes("downdiagonalstrike")) {
      lines.push([
        [0, -a],
        [w, d],
      ]);
    }
    if (kinds.includes("horizontalstrike")) {
      lines.push([
        [0, -AXIS],
        [w, -AXIS],
      ]);
    }
    return {
      w,
      a,
      d,
      draw: (x, y) =>
        body.draw(x + pad, y) +
        lines.map((l) => ruled(l.map(([px, py]) => [x + px, y + py]))).join(""),
    };
  }

  /* ---------- which is which ---------- */

  function inner(el: Element, st: Style): Box {
    const kids = [...el.children];
    switch (el.localName) {
      case "mi":
      case "mn":
      case "mtext":
      case "ms":
        return letters(el, st);
      case "mo":
        return sign(el, st);
      case "msub":
      case "msup":
      case "msubsup":
        return scripts(el, st);
      case "munder":
      case "mover":
      case "munderover":
        return stacked(el, st);
      case "mfrac":
        return fraction(el, st);
      case "msqrt":
      case "mroot":
        return root(el, st);
      case "mtable":
        return table(el, st);
      case "menclose":
        return enclosed(el, st);
      case "mspace":
        return { ...EMPTY, w: ems(el.getAttribute("width")) };
      case "mphantom": {
        const box = row(kids, st);
        return { ...box, draw: () => "" };
      }
      case "mpadded": {
        const box = row(kids, st);
        const lead = ems(el.getAttribute("lspace"));
        const width = el.getAttribute("width") ?? "";
        const w = /^[+-]/.test(width) ? box.w + ems(width) : width ? ems(width) : box.w;
        return { ...box, w, draw: (x, y) => box.draw(x + lead, y) };
      }
      case "mstyle": {
        const level = el.getAttribute("scriptlevel");
        const shown = el.getAttribute("displaystyle");
        const box = row(kids, {
          level: level ? Math.min(2, Math.max(0, Number(level) || 0)) : st.level,
          display: shown ? shown === "true" : st.display,
        });
        const paint = el.getAttribute("mathcolor");
        if (!paint || !/^(#[0-9a-f]{3,8}|[a-z]+)$/i.test(paint)) return box;
        return {
          ...box,
          draw: (x, y) => `<g style="fill:${paint}">${box.draw(x, y)}</g>`,
        };
      }
      case "annotation":
      case "annotation-xml":
        return EMPTY;
      case "semantics":
        return kids[0] ? inner(kids[0], st) : EMPTY;
      default:
        return row(kids, st);
    }
  }
}
