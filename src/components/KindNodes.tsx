import { type NodeProps } from "@xyflow/react";
import { Label } from "./Label";
import type { ClassNode, EntityNode, RequirementNode, StateNode } from "../model/types";
import { requirementRows } from "../model/types";
import { commentWidth } from "../measureNode";
import { NodeResize } from "./NodeResize";
import { useSized } from "./useSized";

import { NodeLinkMark } from "./NodeLinkMark";
import { SideHandles } from "./SideHandles";
import { useGraphView } from "./useGraphView";
import { useRename } from "./useRename";
import { boxStyleOf, labelStyleOf, readableLabel, styleProps } from "../model/nodeStyle";
import { edgeColors } from "../theme";
import { HandFrame } from "./HandFrame";
import { useCanvasTheme } from "./useDrawing";
import { useGraphStore } from "../store";
import { markerDefs } from "../render/markers";

export function StateNodeView({ id, data, selected }: NodeProps<StateNode>) {
  if (data.stateType === "choice") {
    return (
      <div className={`choice-state${selected ? " selected" : ""}`}>
        <HandFrame id={id} />
        <SideHandles />
      </div>
    );
  }
  if (data.stateType === "fork" || data.stateType === "join") {
    return (
      <div className={`forkjoin-state${selected ? " selected" : ""}`}>
        <SideHandles />
      </div>
    );
  }
  if (data.stateType !== "normal") {
    return (
      <div className={`pseudo-state ${data.stateType}${selected ? " selected" : ""}`}>
        {data.stateType === "end" && <div className="pseudo-inner" />}
        <SideHandles />
      </div>
    );
  }
  // Only ordinary states resize. A choice diamond, a fork bar and the start
  // and end markers are notation with a fixed meaning, not boxes.
  return <NormalState id={id} data={data} selected={selected} />;
}

/** An ordinary state: a box with a name, and the name can be typed into. */
function NormalState({
  id,
  data,
  selected,
}: {
  id: string;
  data: StateNode["data"];
  selected: boolean;
}) {
  const rename = useRename(id, data.label, {
    multiline: true,
    style: labelStyleOf(readableLabel(styleProps(data.styles ?? []))),
  });
  return (
    <SizedBox
      id={id}
      className="state-node"
      selected={selected}
      styles={data.styles}
      classes={data.classes}
      onDoubleClick={rename.begin}
    >
      {rename.editing ? rename.field : <Label text={data.label} />}
      <NodeLinkMark link={data.link} />
      <SideHandles />
    </SizedBox>
  );
}

/**
 * A node that fills the size it was given, and offers handles for changing
 * it. Without `sized` these boxes are as big as their content, between a
 * floor and (for some) a ceiling that would otherwise refuse the resize.
 */
function SizedBox({
  id,
  className,
  selected,
  children,
  onDoubleClick,
  styles,
  classes,
}: {
  id: string;
  className: string;
  selected: boolean;
  children: React.ReactNode;
  onDoubleClick?: (e: React.MouseEvent) => void;
  /** The node's own `style` declarations, as far as they can be drawn. */
  styles?: string[];
  /** The `classDef`s it was given, whose declarations come before its own. */
  classes?: string[];
}) {
  const sized = useSized(id);
  const classDefs = useGraphStore((s) => s.classDefs);
  const declared = [...(classes ?? []).flatMap((c) => classDefs[c] ?? []), ...(styles ?? [])];
  return (
    <div
      className={`${className}${selected ? " selected" : ""}${sized ? " sized" : ""}`}
      style={boxStyleOf(readableLabel(styleProps(declared)))}
      onDoubleClick={onDoubleClick}
    >
      <HandFrame id={id} />
      <NodeResize id={id} visible={selected} />
      {children}
    </div>
  );
}

export function EntityNodeView({ id, data, selected }: NodeProps<EntityNode>) {
  // The title only: the rows below it are attributes with a syntax of their
  // own, and the inspector is where those are edited.
  const rename = useRename(id, data.label, { multiline: true });
  const comment = commentWidth(data.attributes);
  return (
    <SizedBox
      id={id}
      className="table-node"
      selected={selected}
      styles={data.styles}
      classes={data.classes}
    >
      <div className="table-title" onDoubleClick={rename.begin}>
        {rename.editing ? rename.field : <Label text={data.label} />}
      </div>
      {data.attributes.length > 0 && (
        <div className="table-rows">
          {data.attributes.map((a, i) => (
            <div key={i} className="table-row">
              <span className="dim">{a.type}</span>
              <span>{a.name}</span>
              <span className="keys">{a.keys.join(",")}</span>
              {comment > 0 && (
                <span className="comment" style={{ width: comment }}>
                  {a.comment}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      <SideHandles />
    </SizedBox>
  );
}

export function ClassNodeView({ id, data, selected }: NodeProps<ClassNode>) {
  // The class name, not the members and methods beneath it — those have a
  // syntax the inspector's textarea already takes.
  const rename = useRename(id, data.label, { multiline: true });
  return (
    <SizedBox
      id={id}
      className="table-node"
      selected={selected}
      styles={data.styles}
      classes={data.classes}
    >
      <div className="table-title" onDoubleClick={rename.begin}>
        {(data.annotations ?? []).map((a) => (
          <div key={a} className="class-annotation">
            «{a}»
          </div>
        ))}
        {rename.editing ? rename.field : <Label text={data.label} />}
        {data.generic ? `<${data.generic}>` : ""}
      </div>
      {data.members.length > 0 && (
        <div className="table-rows">
          {data.members.map((m, i) => (
            <div key={i} className="table-row mono">
              {m}
            </div>
          ))}
        </div>
      )}
      <NodeLinkMark link={data.link} />
      {data.methods.length > 0 && (
        <div className="table-rows">
          {data.methods.map((m, i) => (
            <div key={i} className="table-row mono">
              {m}
            </div>
          ))}
        </div>
      )}
      <SideHandles />
    </SizedBox>
  );
}

/**
 * A SysML requirement or element, drawn as SysML draws it: the kind in
 * guillemets over the name, and the fields beneath as `Label: value` rows.
 *
 * The labels stay in English on purpose. They are SysML's own vocabulary —
 * `Id`, `Text`, `Risk` — as mermaid draws them in every rendering of the
 * same file, and an export that changed its words with the editor's locale
 * would disagree with the diagram everyone else sees.
 */
export function RequirementNodeView({ id, data, selected }: NodeProps<RequirementNode>) {
  // The name only: renaming one renames it everywhere it is referred to,
  // which the store does when the edit is committed.
  const rename = useRename(id, data.label, { multiline: false });
  const rows = requirementRows(data);
  return (
    <SizedBox
      id={id}
      className="table-node"
      selected={selected}
      styles={data.styles}
      classes={data.classes}
    >
      <div className="table-title" onDoubleClick={rename.begin}>
        <div className="class-annotation">«{data.reqType}»</div>
        {rename.editing ? rename.field : <Label text={data.label} />}
      </div>
      {rows.length > 0 && (
        <div className="table-rows">
          {rows.map(([k, v]) => (
            <div key={k} className="table-row">
              {/* One flex child, not two: a second would add the row's gap
                  and the line would no longer be the width measured for it. */}
              <span>
                <span className="req-key">{k}:</span> {v}
              </span>
            </div>
          ))}
        </div>
      )}
      <SideHandles />
    </SizedBox>
  );
}

/**
 * SVG marker definitions for UML and crow's-foot arrowheads, referenced by
 * edges via `url(#id)`. Rendered once inside the canvas.
 */
export function MarkerDefs() {
  // Subscribed rather than read once: the markers are painted with literal
  // colours, so they have to be redrawn when the theme flips.
  useCanvasTheme();
  const { stroke, hollowFill } = edgeColors();
  // The heads in a colour or at a size of their own, by name.
  const { edges } = useGraphView();
  const used = [...new Set(edges.flatMap((e) => [e.markerStart, e.markerEnd]))].filter(
    (m): m is string => typeof m === "string" && m.includes("__"),
  );
  // The canvas adapter over `render/markers.ts`. The eleven definitions live
  // there so the SVG renderer emits the same crow's foot this draws; all that
  // is left here is handing them the theme's two colours and letting React
  // insert the result. `dangerouslySetInnerHTML` is the only way to put an
  // already-serialised SVG subtree into the tree, and what goes in is built
  // from a table in this repository; the one thing a document has a say in, the
  // colour of a link's head, is escaped there.
  return (
    <svg style={{ position: "absolute", width: 0, height: 0 }}>
      <defs dangerouslySetInnerHTML={{ __html: markerDefs(stroke, hollowFill, used) }} />
    </svg>
  );
}
