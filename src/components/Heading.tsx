import { useEffect, useMemo, useRef, useState } from "react";
import { useReactFlow, ViewportPortal } from "@xyflow/react";
import { absoluteBoxes } from "../boxes";
import { useT } from "../i18n";
import { headingFor, type Heading as Title } from "../model/heading";
import { HEADING_GAP, headingFont } from "../render/boxModel";
import { allRoutes } from "../routes";
import { useGraphStore } from "../store";
import "./heading.css";

interface Place {
  x: number;
  y: number;
}

/** Nearer than this to the middle, and it is in the middle. */
const CATCH = 6;
/** What a hand moves without meaning to, in px of the screen. */
const STILL = 3;

/** The diagram's title, over the drawing, where the exports have it. */
export function Heading() {
  const kind = useGraphStore((s) => s.kind);
  const code = useGraphStore((s) => s.code);
  const title = useMemo(() => headingFor(kind, code), [kind, code]);
  return title ? <Over title={title} /> : null;
}

function Over({ title }: { title: Title }) {
  const t = useT();
  const { nodes, edges, kind, titleSelected, selectTitle, setTitle, setTitleStyle } =
    useGraphStore();
  const { screenToFlowPosition } = useReactFlow();
  const box = useRef<HTMLDivElement>(null);
  /** Where the press was, and how far the title already was from its place. */
  const held = useRef<{ x: number; y: number; from: Place; at: Place } | null>(null);
  /** Where a drag has it, until it is let go and written down. */
  const [dragged, setDragged] = useState<Place | null>(null);

  // One thing is picked at a time: a node picked by any means puts this down.
  const other = nodes.some((n) => n.selected) || edges.some((e) => e.selected);
  useEffect(() => {
    if (other) selectTitle(false);
  }, [other, selectTitle]);
  // And so does a press on the canvas beside it, though not one in a panel.
  useEffect(() => {
    if (!titleSelected) return;
    const onPress = (e: PointerEvent) => {
      const on = e.target as Element;
      if (on.closest?.(".react-flow") && !box.current?.contains(on)) selectTitle(false);
    };
    window.addEventListener("pointerdown", onPress, true);
    return () => window.removeEventListener("pointerdown", onPress, true);
  }, [titleSelected, selectTitle]);
  useEffect(() => () => selectTitle(false), [selectTitle]);

  const middle = useMemo(() => {
    const boxes = [...absoluteBoxes(nodes).values()];
    // A family with a drawing of its own is not routed, a sequence least of all.
    const lines =
      kind === "sequence" || nodes.some((n) => n.type === "gtcommit")
        ? []
        : [...allRoutes(nodes, edges, kind).values()].flat();
    const xs = [...boxes.flatMap((b) => [b.x, b.x + b.w]), ...lines.map((p) => p.x)];
    return {
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      y: Math.min(...boxes.map((b) => b.y), ...lines.map((p) => p.y)) - HEADING_GAP,
    };
  }, [nodes, edges, kind]);
  if (nodes.length === 0) return null;

  const at = dragged ?? title.at ?? { x: 0, y: 0 };
  const font = headingFont(title);

  const letGo = (keep: boolean) => {
    held.current = null;
    if (dragged && keep) setTitleStyle({ at: dragged });
    setDragged(null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 12 : 1;
    const by: Record<string, [number, number]> = {
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
    };
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter" || e.key === " ") selectTitle(true);
    else if (e.key === "Escape" && titleSelected) selectTitle(false);
    else if (/^(Delete|Backspace)$/.test(e.key) && titleSelected) void setTitle("");
    else if (by[e.key] && titleSelected) {
      const [x, y] = by[e.key];
      setTitleStyle({ at: { x: at.x + x, y: at.y + y } }, { burst: "nudge" });
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <ViewportPortal>
      <div
        ref={box}
        className={`diagram-heading nodrag nopan${titleSelected ? " selected" : ""}`}
        role="button"
        tabIndex={0}
        aria-pressed={titleSelected}
        aria-label={t("heading.named", { title: title.text })}
        title={t("heading.move")}
        style={{
          transform: `translate(-50%, -100%) translate(${middle.x + at.x}px, ${middle.y + at.y}px)`,
          fontSize: font.size,
          fontWeight: font.weight,
          fontStyle: font.style,
          // The diagram's own, unless it has one to itself.
          fontFamily: title.font && font.family,
          color: title.color,
        }}
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.stopPropagation();
          selectTitle(true);
          const from = screenToFlowPosition(
            { x: e.clientX, y: e.clientY },
            { snapToGrid: false },
          );
          held.current = { x: e.clientX, y: e.clientY, from, at };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const h = held.current;
          if (!h) return;
          if (!dragged && Math.hypot(e.clientX - h.x, e.clientY - h.y) < STILL) return;
          const now = screenToFlowPosition(
            { x: e.clientX, y: e.clientY },
            { snapToGrid: false },
          );
          const x = h.at.x + now.x - h.from.x;
          setDragged({ x: Math.abs(x) < CATCH ? 0 : x, y: h.at.y + now.y - h.from.y });
        }}
        onPointerUp={() => letGo(true)}
        onPointerCancel={() => letGo(false)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          setTitleStyle({ at: { x: 0, y: 0 } });
        }}
      >
        {title.text}
      </div>
    </ViewportPortal>
  );
}
