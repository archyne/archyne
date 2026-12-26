import type { DiagramKind } from "./types";
import {
  FAMILIES,
  indentOf,
  matchUp,
  read,
  reindent,
  split,
  squeeze,
  type Item,
  type Scope,
} from "./statements";

/**
 * What a file says that the canvas does not hold, kept when the canvas
 * writes the diagram again.
 *
 * Thirteen families are written from the canvas's nodes and edges. The writer
 * knows what the model knows, so everything else in the file used to go with
 * the first edit: every `%%` comment below the header, a flowchart's `click`,
 * a state diagram's notes, a C4 diagram's `UpdateRelStyle`. Renaming one box
 * cost the person their notes on all of them.
 *
 * What sits *inside* a statement the model does hold — a link's id, a
 * participant's symbol — is in the model, in fields of its own. What is a
 * line of its own, and nothing here can edit, is carried over as text: this
 * module reads the old file and the new one into statements, and puts back
 * each line the new one lacks beside the statement it stood beside.
 *
 * Nothing is kept on a guess. A line that no reader below recognises is
 * taken to be something the writer has already written its own way; only the
 * statements listed are carried, so a file that Mermaid could read is still
 * one it can.
 */

/**
 * Lines that go back together: comments, and the statements under them. A
 * comment that follows a statement starts the next piece, so that each can
 * go where what it is about has gone.
 */
interface Piece {
  items: Item[];
  scope: Scope;
  /** Where it was: the old file's items from here on come after it. */
  next: number;
  blankBefore: boolean;
  blankAfter: boolean;
}

function pieces(old: Item[], comments: boolean): Piece[] {
  const out: Piece[] = [];
  let piece: Piece | null = null;
  let blank = false;
  old.forEach((it, i) => {
    if (it.type === "blank") {
      blank = true;
      return;
    }
    const wanted = it.type === "comment" ? comments : Boolean(it.keep);
    if (!wanted) {
      if (piece) piece.blankAfter = blank;
      piece = null;
      blank = false;
      return;
    }
    const last = piece?.items.at(-1);
    const fits =
      piece &&
      last &&
      piece.scope === it.scope &&
      (last.type === "comment" ||
        (it.type === "statement" && Boolean(last.local) === Boolean(it.local)));
    if (piece && fits) {
      if (blank) piece.items.push({ ...it, type: "blank", text: [""], keep: undefined });
      piece.items.push(it);
      piece.next = i + 1;
    } else {
      if (piece) piece.blankAfter = blank;
      piece = {
        items: [it],
        scope: it.scope,
        next: i + 1,
        blankBefore: blank,
        blankAfter: false,
      };
      out.push(piece);
    }
    blank = false;
  });
  return out;
}

/**
 * `next`, the diagram as the canvas has just written it, with what `previous`
 * said that the canvas does not hold put back beside what it stood beside.
 *
 * `comments: false` leaves the comments out, for a part of a diagram copied
 * out of it, which takes along what is about the nodes in it and nothing else.
 */
export function keepSource(
  previous: string,
  next: string,
  kind: DiagramKind,
  { comments = true }: { comments?: boolean } = {},
): string {
  const family = FAMILIES[kind];
  const before = family && split(previous, family);
  const after = family && split(next, family);
  if (!before || !after) return next;
  const { items: old } = read(before.lines, family);
  const kept = pieces(old, comments);
  if (!kept.length) return next;
  const { lines } = after;
  const { items: now, blocks } = read(lines, family);
  const match = matchUp(old, now, Boolean(family.ordered));

  const byKey = new Map<string, Item>();
  const written = new Set<string>();
  for (const it of now) {
    if (it.type !== "statement") continue;
    for (const key of it.keys ?? []) if (!byKey.has(key)) byKey.set(key, it);
    written.add(squeeze(it.text.join(" ")));
  }
  const end = Math.max(-1, ...now.map((it) => (it.type === "blank" ? -1 : it.to))) + 1;

  /** The new file's block for one of the old file's, if it still has one. */
  const same = (scope: Scope): Scope | undefined => blocks.get(scope.name);
  interface Place {
    at: number;
    indent: string;
    /** The block it is in; null at the top. */
    scope: Scope | null;
  }
  const beforeItem = (it: Item): Place => ({
    at: it.from,
    indent: indentOf(lines[it.from]),
    scope: it.scope.parent ? it.scope : null,
  });
  const afterItem = (it: Item): Place => ({ ...beforeItem(it), at: it.to + 1 });
  const atEnd = (scope: Scope | undefined): Place =>
    scope?.closer && scope.block
      ? { at: scope.closer.from, indent: `${indentOf(lines[scope.block.from])}  `, scope }
      : { at: end, indent: indentOf(lines[end - 1] ?? "  "), scope: null };

  /** Beside the statement it stood beside, wherever that is now. */
  const beside = (piece: Piece): Place => {
    let { scope } = piece;
    let at = piece.next;
    for (;;) {
      const siblings = (from: Item[]) => from.filter((it) => it.scope === scope);
      const following = siblings(old.slice(at)).filter((it) => it !== scope.closer);
      const found = following.map((it) => match.get(it)).find(Boolean);
      if (found) return beforeItem(found);
      // What came next has gone: after what came before.
      if (following.some((it) => it.type === "statement" && !it.keep)) {
        const earlier = siblings(old.slice(0, at)).reverse();
        const last = earlier.map((it) => match.get(it)).find(Boolean);
        if (last) return afterItem(last);
      }
      if (!scope.parent || same(scope)) return atEnd(same(scope));
      // Its block has gone: on from where that ended.
      const closer = scope.closer;
      at = closer ? old.indexOf(closer) + 1 : old.length;
      scope = scope.parent;
    }
  };

  const inserted = new Map<number, string[]>();
  for (const piece of kept) {
    // Only what is still about something, and has not been written already.
    const items: Item[] = [];
    for (const it of piece.items) {
      if (!it.keep) items.push(it);
      else if (/^align\s/.test(it.text[0].trim())) {
        const left = it.keep.filter((key) => byKey.has(key));
        const start = it.text[0].trim().split(/\s+/, 2).join(" ");
        const text = [[start, ...left.map((key) => key.slice(1))].join(" ")];
        if (left.length > 1) items.push({ ...it, text, keep: left });
      } else if (
        it.keep.every((key) => byKey.has(key)) &&
        !(it.scope.parent === null && it.keys?.some((key) => byKey.has(key))) &&
        (it.local || !written.has(squeeze(it.text.join(" "))))
      ) {
        items.push(it);
      }
    }
    while (items.at(-1)?.type === "blank") items.pop();
    while (items[0]?.type === "blank") items.shift();
    if (!items.length) continue;

    let place = beside(piece);
    const statement = items.find((it) => it.keep);
    if (statement?.local) {
      if (statement.keep!.length) {
        // A note goes in the block of the state it is on, below it.
        const target = byKey.get(statement.keep![0])!;
        if (place.at <= target.from || (place.scope?.name ?? "") !== target.scope.name) {
          place = afterItem(target);
        }
      } else {
        // A direction is its block's, and goes when that does.
        const own = same(piece.scope);
        if (!own && piece.scope.parent) {
          const rest = items.filter((it) => !it.keep);
          if (!rest.some((it) => it.type === "comment")) continue;
          items.splice(0, items.length, ...rest);
        } else if (own && place.scope !== own) {
          place = {
            at: (own.opener ?? own.block)!.from + 1,
            indent: `${indentOf(lines[own.block!.from])}  `,
            scope: own,
          };
        }
      }
    } else if (statement) {
      // Below everything it names, which Mermaid needs to have read by then;
      // and never into a block it was not written in.
      const needs = items.flatMap((it) => it.keep ?? []).map((key) => byKey.get(key)!);
      const outermost = (it: Item): Item =>
        it.scope.block && it.scope.parent ? outermost(it.scope.block) : it;
      const moved = place.scope && place.scope.name !== piece.scope.name;
      if (moved || needs.some((it) => it.from >= place.at)) {
        const last = needs.map(outermost).sort((x, y) => y.to - x.to)[0];
        place = last ? afterItem(last) : atEnd(undefined);
      }
    }

    const there = inserted.get(place.at) ?? [];
    const above = there.length ? there.at(-1) : lines[place.at - 1];
    if (piece.blankBefore && above !== undefined && above.trim()) there.push("");
    for (const it of items) there.push(...reindent(it.text, place.indent));
    if (piece.blankAfter) there.push("");
    inserted.set(place.at, there);
  }

  const out: string[] = [];
  for (let i = 0; i <= lines.length; i++) {
    const extra = inserted.get(i);
    if (extra) {
      // One blank line between things, never two.
      while (extra.at(-1) === "" && (lines[i] ?? "").trim() === "") extra.pop();
      out.push(...extra);
    }
    if (i < lines.length) out.push(lines[i]);
  }
  return `${after.head}\n${out.join("\n")}`;
}
