import type { NodeProps } from "@xyflow/react";
import type {
  TimelinePeriodNode,
  TimelineSectionNode,
  TimelineTitleNode,
} from "../../model/types";
import { useRename } from "../useRename";
import { useCanvasTheme } from "../useDrawing";
import { periodParts, sectionColours, TL, TL_FONTS } from "../../render/timeline";
import { ByHand } from "../ByHand";
import { HandFrame } from "../HandFrame";
import "./timeline.css";

/**
 * A timeline on the canvas: adapters over `render/timeline.ts`, which the SVG
 * export draws with too — every size and colour comes from there.
 */
export function TimelinePeriodView({
  id,
  data,
  selected,
  width,
}: NodeProps<TimelinePeriodNode>) {
  const theme = useCanvasTheme();
  const rename = useRename(id, data.label);
  const w = width ?? TL.minWidth;
  const parts = periodParts(w, data.events.length, data.direction, data.headerW ?? TL.minWidth);
  const colour = sectionColours(data.sectionIndex, theme, data.own);
  const [ax1, ay1, ax2, ay2] = parts.axis;
  return (
    <div
      // Not draggable (the order is the layout), so `nopan` keeps the canvas's
      // zoom from taking the double-click that renames — see the mindmap's.
      className={`tl-period nopan${selected ? " selected" : ""}`}
      style={{ "--tl": colour.line, "--tl-fill": colour.fill } as React.CSSProperties}
    >
      <svg className="tl-lines" aria-hidden="true">
        <ByHand id={id}>
          <line className="tl-axis" x1={ax1} y1={ay1} x2={ax2} y2={ay2} />
          {parts.connector && (
            <line
              className="tl-connector"
              x1={parts.connector[0]}
              y1={parts.connector[1]}
              x2={parts.connector[2]}
              y2={parts.connector[3]}
            />
          )}
          <circle className="tl-dot" cx={parts.dot[0]} cy={parts.dot[1]} r={5} />
        </ByHand>
      </svg>
      <div
        className="tl-header"
        style={{
          left: parts.header.x,
          top: parts.header.y,
          width: parts.header.w,
          height: parts.header.h,
          fontSize: TL_FONTS.period.size,
          fontWeight: TL_FONTS.period.weight,
        }}
        onDoubleClick={rename.begin}
      >
        <HandFrame
          id={id}
          w={parts.header.w}
          h={parts.header.h}
          border={2}
          colour={colour.line}
        />
        {rename.editing ? rename.field : data.label}
      </div>
      {parts.events.map((box, i) => (
        <div
          key={i}
          className="tl-event"
          style={{
            left: box.x,
            top: box.y,
            width: box.w,
            height: box.h,
            fontSize: TL_FONTS.event.size,
          }}
        >
          <HandFrame id={`${id}.${i}`} w={box.w} h={box.h} border={1} colour={colour.line} />
          {data.events[i]}
        </div>
      ))}
    </div>
  );
}

export function TimelineSectionView({
  id,
  data,
  selected,
  width,
}: NodeProps<TimelineSectionNode>) {
  const theme = useCanvasTheme();
  const rename = useRename(id, data.label);
  const colour = sectionColours(data.sectionIndex, theme, data.own);
  return (
    <div
      className={`tl-section nopan${selected ? " selected" : ""}`}
      style={
        {
          width: width ?? TL.minWidth,
          height: TL.sectionH,
          fontSize: TL_FONTS.section.size,
          fontWeight: TL_FONTS.section.weight,
          "--tl": colour.line,
          "--tl-fill": colour.rootFill,
        } as React.CSSProperties
      }
      onDoubleClick={rename.begin}
    >
      <HandFrame id={id} colour={colour.line} line={(w, h) => `M3 ${h - 1.5}H${w - 3}`} />
      {rename.editing ? rename.field : data.label}
    </div>
  );
}

export function TimelineTitleView({ data, width }: NodeProps<TimelineTitleNode>) {
  return (
    <div
      className="tl-title"
      style={{
        width: width ?? TL.minWidth,
        height: TL.titleH,
        fontSize: TL_FONTS.title.size,
        fontWeight: TL_FONTS.title.weight,
      }}
    >
      {data.label}
    </div>
  );
}
