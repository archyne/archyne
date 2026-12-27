import { useMemo } from "react";
import { ViewportPortal } from "@xyflow/react";
import { absoluteBoxes } from "../boxes";
import { headingOf } from "../model/heading";
import { HEADING } from "../render/boxModel";
import { allRoutes } from "../routes";
import { useGraphStore } from "../store";
import "./heading.css";

/** The diagram's title, over the drawing, where the exports have it. */
export function Heading() {
  const kind = useGraphStore((s) => s.kind);
  const code = useGraphStore((s) => s.code);
  const text = useMemo(() => headingOf(kind, code), [kind, code]);
  return text ? <Over text={text} /> : null;
}

function Over({ text }: { text: string }) {
  const { nodes, edges, kind } = useGraphStore();
  if (nodes.length === 0) return null;
  const boxes = [...absoluteBoxes(nodes).values()];
  // A family with a drawing of its own is not routed, a sequence least of all.
  const lines =
    kind === "sequence" || nodes.some((n) => n.type === "gtcommit")
      ? []
      : [...allRoutes(nodes, edges, kind).values()].flat();
  const xs = [...boxes.flatMap((b) => [b.x, b.x + b.w]), ...lines.map((p) => p.x)];
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const y = Math.min(...boxes.map((b) => b.y), ...lines.map((p) => p.y));
  return (
    <ViewportPortal>
      <div
        className="diagram-heading"
        style={{
          transform: `translate(-50%, -100%) translate(${x}px, ${y - HEADING.gap}px)`,
          font: `${HEADING.font.weight} ${HEADING.font.size}px ${HEADING.font.family}`,
        }}
      >
        {text}
      </div>
    </ViewportPortal>
  );
}
