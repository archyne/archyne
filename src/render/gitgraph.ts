/**
 * A git graph's picture, as data, for both drawings — the canvas adapts it,
 * `renderSvg` writes it — so they cannot disagree: the spacing, each kind of
 * commit's mark, how a link turns between lanes, and the lanes' colours.
 *
 * Drawn as Mermaid draws one: a lane per branch, commits along it in the
 * order made, a branch turning off its parent's lane near where it starts
 * and a merge turning into its lane near where it lands.
 */
import { paletteOf, themeOf, type Paint } from "./paint";
import { branchColours } from "./mindmap";

export const GT = {
  /** From one commit to the next, along the history. */
  step: 64,
  /** From one lane to the next. */
  lane: 72,
  /** A commit's radius. */
  r: 10,
  /** How tight a link turns between lanes. */
  turn: 18,
  /** A branch label's height, and the room between it and the first commit. */
  labelH: 24,
  labelGap: 24,
  /** Past the last commit, how far the lanes run on. */
  tail: 32,
} as const;

const FAMILY = '"Segoe UI", system-ui, sans-serif';
export const GT_FONTS = {
  id: { family: FAMILY, size: 11, weight: 400 },
  tag: { family: FAMILY, size: 11, weight: 600 },
  branch: { family: FAMILY, size: 12, weight: 600 },
} as const;

export type GitOrient = "LR" | "TB" | "BT";

/** A lane's colour: the canvas's categorical set, `main` first — in a theme, the links' own. */
export function laneColour(lane: number, theme: Paint): string {
  return branchColours(themeOf(theme) ? lane - 1 : lane, theme).line;
}

/** A primitive of a commit's mark, drawn either as SVG markup or as JSX. */
export type Part =
  | { tag: "circle"; cx: number; cy: number; r: number; fill: string; stroke?: string }
  | { tag: "rect"; x: number; y: number; w: number; h: number; fill: string; stroke?: string }
  | { tag: "path"; d: string; stroke: string };

/**
 * A commit's mark, centred on (0, 0), as Mermaid marks each kind: a disc; a
 * ring round a disc for a merge; a square for a highlight; a crossed disc
 * for a reverse; and for a cherry-pick, a disc with two small cherries.
 */
export function commitParts(
  kind: "commit" | "merge" | "pick",
  type: string,
  colour: string,
  theme: Paint,
): Part[] {
  const bg = paletteOf(theme).bg;
  const r = GT.r;
  if (type === "HIGHLIGHT") {
    return [
      { tag: "rect", x: -r, y: -r, w: r * 2, h: r * 2, fill: colour },
      { tag: "rect", x: -r / 2, y: -r / 2, w: r, h: r, fill: bg },
    ];
  }
  if (kind === "merge") {
    return [
      { tag: "circle", cx: 0, cy: 0, r, fill: bg, stroke: colour },
      { tag: "circle", cx: 0, cy: 0, r: r - 4, fill: colour },
    ];
  }
  if (kind === "pick") {
    return [
      { tag: "circle", cx: 0, cy: 0, r, fill: colour },
      { tag: "circle", cx: -3, cy: 2, r: 2.75, fill: bg },
      { tag: "circle", cx: 3, cy: 2, r: 2.75, fill: bg },
      { tag: "path", d: "M-3,2 L0,-5 L3,2", stroke: bg },
    ];
  }
  if (type === "REVERSE") {
    const k = r * 0.5;
    return [
      { tag: "circle", cx: 0, cy: 0, r, fill: colour },
      { tag: "path", d: `M${-k},${-k} L${k},${k} M${k},${-k} L${-k},${k}`, stroke: bg },
    ];
  }
  return [{ tag: "circle", cx: 0, cy: 0, r, fill: colour }];
}

type P = { x: number; y: number };

/**
 * A link from commit `a` to commit `b`. Along one lane, straight. Between
 * two, it crosses at one of them — `cross`, which the layout chose (see
 * `crossing`) — and runs along the other's lane.
 * `vertical` is a history read top to bottom or bottom to top.
 */
export function linkPath(a: P, b: P, cross: "source" | "target", vertical: boolean): string {
  const r = (v: number) => Math.round(v * 100) / 100;
  // In history order (`along`) and across lanes (`across`), whichever way round.
  const along = (p: P) => (vertical ? p.y : p.x);
  const across = (p: P) => (vertical ? p.x : p.y);
  const at = (u: number, v: number) => (vertical ? `${r(v)},${r(u)}` : `${r(u)},${r(v)}`);
  const [u0, v0, u1, v1] = [along(a), across(a), along(b), across(b)];
  if (Math.abs(v1 - v0) < 0.5) return `M${at(u0, v0)} L${at(u1, v1)}`;
  const du = Math.sign(u1 - u0) || 1;
  const dv = Math.sign(v1 - v0);
  const t = Math.min(GT.turn, Math.abs(u1 - u0) / 2, Math.abs(v1 - v0) / 2);
  if (cross === "source") {
    // Across at `a` first, then along `b`'s lane.
    return `M${at(u0, v0)} L${at(u0, v1 - dv * t)} Q${at(u0, v1)} ${at(u0 + du * t, v1)} L${at(u1, v1)}`;
  }
  // Along `a`'s lane first, then across at `b`.
  return `M${at(u0, v0)} L${at(u1 - du * t, v0)} Q${at(u1, v0)} ${at(u1, v0 + dv * t)} L${at(u1, v1)}`;
}

/** The tag a commit shows: its own, or for a cherry-pick without one, what Mermaid writes. */
export function shownTag(d: { tag: string; kind: string; picked?: string }): string {
  return d.tag || (d.kind === "pick" && d.picked ? `cherry-pick:${d.picked}` : "");
}

/**
 * Where a link between two lanes crosses: at the commit it leaves (and then
 * along the lane it reaches) or at the one it reaches (along the lane it
 * leaves first). Never along a lane with a commit in between — the line
 * would run through it — and, given the choice, not through an id: ids are
 * written further across (below, or right when the history runs down), so a
 * crossing that leaves a commit that way, or reaches one from that way, would
 * cross its id. One commit is made at a time, so at the crossing's own place
 * in the history the other lane is empty.
 */
export function crossing(
  from: { seq: number; across: number },
  to: { seq: number; across: number },
  busy: (across: number, after: number, before: number) => boolean,
): "source" | "target" {
  const [lo, hi] = from.seq < to.seq ? [from.seq, to.seq] : [to.seq, from.seq];
  const options = [
    // At the target: along the source's lane, then into the target from its side.
    {
      at: "target" as const,
      blocked: busy(from.across, lo, hi),
      onId: from.across > to.across,
    },
    // At the source: out of it toward the target's lane, then along that.
    { at: "source" as const, blocked: busy(to.across, lo, hi), onId: to.across > from.across },
  ];
  const free = options.filter((o) => !o.blocked);
  return (free.find((o) => !o.onId) ?? free[0] ?? options[0]).at;
}

/**
 * The ink for a branch name on its lane's colour: near-black on a light
 * colour, white on a dark one — whichever reads (WCAG's luminance, 0.179
 * the point where the two contrast the same).
 */
export function inkOn(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#ffffff";
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(m[1].slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? "#111111" : "#ffffff";
}
