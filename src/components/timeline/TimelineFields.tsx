import { useMemo } from "react";
import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import type {
  TimelinePeriodNode,
  TimelineSectionNode,
  TimelineTitleNode,
} from "../../model/types";
import { PLACES } from "../../model/partColours";
import { sectionColours } from "../../render/timeline";
import { PartColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";

/** A section's colour, or a period's in a timeline with no sections. */
function Colour({ node }: { node: TimelinePeriodNode | TimelineSectionNode }) {
  const theme = useCanvasTheme();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const { sectionIndex, own } = node.data;
  // Mermaid has colours for so many, and starts over.
  if (sectionIndex < 0 || sectionIndex >= PLACES) return null;
  return (
    <PartColour
      own={own}
      drawn={sectionColours(sectionIndex, theme).line}
      onPick={(own, gesture) => updateNodeData(node.id, { own }, gesture)}
    />
  );
}

/**
 * The inspector for a timeline: a period's name, its events one per line and
 * its section, with the moves the canvas keys make; a section's name.
 */
export function TimelineFields({
  node,
}: {
  node: TimelinePeriodNode | TimelineSectionNode | TimelineTitleNode;
}) {
  const t = useT();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const addTimelinePeriod = useGraphStore((s) => s.addTimelinePeriod);
  const addTimelineEvent = useGraphStore((s) => s.addTimelineEvent);
  const moveTimelinePeriod = useGraphStore((s) => s.moveTimelinePeriod);
  // The node list, then filtered: a selector that filtered would hand back a
  // new array on every read, which the store takes for a change, forever.
  const nodes = useGraphStore((s) => s.nodes);
  const sections = useMemo(
    () => nodes.filter((n): n is TimelineSectionNode => n.type === "tlsection"),
    [nodes],
  );

  if (node.type !== "tlperiod") {
    if (node.type === "tltitle") return null;
    return (
      <>
        <label>
          {t("tl.section")}
          <input
            key={`s-${node.id}-${node.data.label}`}
            defaultValue={node.data.label}
            onBlur={(e) => {
              const label = e.target.value.trim();
              if (label && label !== node.data.label) updateNodeData(node.id, { label });
            }}
          />
        </label>
        <Colour node={node} />
      </>
    );
  }

  const d = node.data;
  return (
    <>
      <label>
        {t("tl.period")}
        <input
          id="inspector-label"
          key={`p-${node.id}-${d.label}`}
          defaultValue={d.label}
          onBlur={(e) => {
            const label = e.target.value.trim();
            if (label && label !== d.label) updateNodeData(node.id, { label });
          }}
        />
      </label>
      <label>
        {t("tl.events")}
        <textarea
          key={`e-${node.id}-${d.events.join("\n")}`}
          className="label-field"
          rows={Math.max(2, d.events.length + 1)}
          defaultValue={d.events.join("\n")}
          onBlur={(e) => {
            const events = e.target.value
              .split("\n")
              .map((line) => line.trim())
              .filter(Boolean);
            if (events.join("\n") !== d.events.join("\n")) updateNodeData(node.id, { events });
          }}
        />
      </label>
      <label>
        {t("tl.section")}
        <select
          value={d.section ?? ""}
          onChange={(e) => {
            const section = e.target.value || null;
            // To the end of its new section, which is where a moved period
            // is looked for first.
            updateNodeData(node.id, {
              section,
              sectionIndex: section ? sections.findIndex((s) => s.id === section) : -1,
            });
          }}
        >
          <option value="">{t("tl.noSection")}</option>
          {sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.data.label}
            </option>
          ))}
        </select>
      </label>
      {!d.section && <Colour node={node} />}
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => addTimelinePeriod({ afterId: node.id })}
        >
          {t("tl.addPeriod")} <kbd>Enter</kbd>
        </button>
        <button type="button" className="mini" onClick={() => addTimelineEvent(node.id)}>
          {t("tl.addEvent")} <kbd>Tab</kbd>
        </button>
        <button type="button" className="mini" onClick={() => moveTimelinePeriod(node.id, -1)}>
          {t("tl.earlier")} <kbd>Alt+←</kbd>
        </button>
        <button type="button" className="mini" onClick={() => moveTimelinePeriod(node.id, 1)}>
          {t("tl.later")} <kbd>Alt+→</kbd>
        </button>
      </div>
    </>
  );
}
