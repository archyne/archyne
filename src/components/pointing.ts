import { StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view";
import type { ReactFlowInstance } from "@xyflow/react";
import { absoluteBoxes } from "../boxes";
import { placeAt, placesOf, type Place } from "../model/places";
import type { AnyNode, FlowEdge } from "../model/types";
import { useGraphStore } from "../store";

/**
 * The code and the canvas pointing at each other: the lines of what is picked
 * on the canvas are marked, and the caret put on a line picks what it says.
 */

const setMarked = StateEffect.define<Array<[number, number]>>();
const line = Decoration.line({ class: "cm-picked" });

const marked = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(deco, tr) {
    let next = deco.map(tr.changes);
    for (const effect of tr.effects) {
      if (!effect.is(setMarked)) continue;
      const numbers = new Set<number>();
      for (const [from, to] of effect.value) {
        for (let n = from; n <= to && n < tr.state.doc.lines; n++) numbers.add(n + 1);
      }
      next = Decoration.set(
        [...numbers].sort((a, b) => a - b).map((n) => line.range(tr.state.doc.line(n).from)),
      );
    }
    return next;
  },
  provide: (field) => EditorView.decorations.from(field),
});

let last: { code: string; nodes: AnyNode[]; edges: FlowEdge[]; places: Place[] } | null = null;
/** Read again only for another file, or another drawing of it. */
function placesNow(code: string): Place[] {
  const { nodes, edges, kind, unsupported } = useGraphStore.getState();
  if (unsupported) return [];
  if (last?.code !== code || last.nodes !== nodes || last.edges !== edges) {
    last = { code, nodes, edges, places: placesOf(code, { kind, nodes, edges }) };
  }
  return last.places;
}

/** What is picked on the canvas, as one word that changes when it does. */
export const pickedKey = ({ nodes, edges }: { nodes: AnyNode[]; edges: FlowEdge[] }): string =>
  [...nodes, ...edges]
    .filter((it) => it.selected)
    .map((it) => it.id)
    .join("\n");

/** Mark the lines of what is picked; `scroll` brings the first of them into sight. */
export function markPicked(view: EditorView, scroll: boolean): void {
  const picked = new Set(pickedKey(useGraphStore.getState()).split("\n").filter(Boolean));
  const spots = picked.size
    ? placesNow(view.state.doc.toString()).filter((p) => picked.has(p.id))
    : [];
  if (!spots.length && !view.state.field(marked).size) return;
  const first = Math.min(...spots.map((p) => p.from));
  view.dispatch({
    effects: [
      setMarked.of(spots.map((p) => [p.from, p.to])),
      ...(scroll && first < view.state.doc.lines
        ? [
            EditorView.scrollIntoView(view.state.doc.line(first + 1).from, {
              y: "nearest",
              yMargin: 48,
            }),
          ]
        : []),
    ],
  });
}

/** Pick on the canvas what the caret is on, and bring it into view. */
function pickAtCaret(view: EditorView, flow: ReactFlowInstance<AnyNode, FlowEdge>): void {
  const { state } = view;
  const at = state.selection.main;
  if (!at.empty) return;
  const row = state.doc.lineAt(at.head);
  const code = state.doc.toString();
  const place = placeAt(code, placesNow(code), row.number - 1, at.head - row.from);
  const s = useGraphStore.getState();
  if (!place || pickedKey(s) === place.id) return;
  s.selectOnly(place.id, place.what);
  const edge = place.what === "edge" ? s.edges.find((e) => e.id === place.id) : undefined;
  const boxes = absoluteBoxes(s.nodes);
  const ends = (edge ? [edge.source, edge.target] : [place.id]).flatMap(
    (id) => boxes.get(id) ?? [],
  );
  const pane = document.querySelector(".react-flow")?.getBoundingClientRect();
  if (!ends.length || !pane) return;
  const { x, y, zoom } = flow.getViewport();
  const inSight = ends.some((b) => {
    const [cx, cy] = [(b.x + b.w / 2) * zoom + x, (b.y + b.h / 2) * zoom + y];
    return cx > 0 && cy > 0 && cx < pane.width && cy < pane.height;
  });
  if (inSight) return;
  void flow.setCenter(ends[0].x + ends[0].w / 2, ends[0].y + ends[0].h / 2, {
    zoom,
    duration: 200,
  });
}

export function pointing(flow: ReactFlowInstance<AnyNode, FlowEdge>): Extension {
  return [
    marked,
    EditorView.theme({
      ".cm-picked": {
        backgroundColor: "color-mix(in srgb, var(--accent) 14%, transparent)",
        boxShadow: "inset 2px 0 var(--accent)",
      },
    }),
    EditorView.updateListener.of((update) => {
      // A click or the arrows, not typing: the drawing is behind the words then.
      if (!update.selectionSet || update.docChanged) return;
      if (!update.transactions.some((tr) => tr.isUserEvent("select"))) return;
      pickAtCaret(update.view, flow);
    }),
  ];
}
