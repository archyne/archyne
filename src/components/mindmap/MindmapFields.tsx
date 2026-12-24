import { useGraphStore } from "../../store";
import { useT, type MessageKey } from "../../i18n";
import { MINDMAP_SHAPES, type MindmapNode, type MindmapShape } from "../../model/types";
import { FormattedLabelField } from "../FormattedLabelField";

/**
 * The inspector for a mindmap idea: its words (bold and italic included),
 * its outline, the icon and classes Mermaid can carry, and the four moves a
 * tree needs — each with the key that does it on the canvas, shown, so the
 * keyboard is learned from the buttons.
 */
export function MindmapFields({ node }: { node: MindmapNode }) {
  const t = useT();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const addMindmapNode = useGraphStore((s) => s.addMindmapNode);
  const moveMindmapNode = useGraphStore((s) => s.moveMindmapNode);
  const d = node.data;
  const isRoot = d.depth === 0;

  return (
    <>
      <FormattedLabelField
        label={d.label}
        markdown={Boolean(d.markdown)}
        multiline
        onChange={(patch) => updateNodeData(node.id, patch)}
      />
      <label>
        {t("insp.shape")}
        <select
          value={d.shape}
          onChange={(e) => updateNodeData(node.id, { shape: e.target.value as MindmapShape })}
        >
          {MINDMAP_SHAPES.map((s) => (
            <option key={s} value={s}>
              {t(`mm.shape.${s}` as MessageKey)}
            </option>
          ))}
        </select>
      </label>
      <label title={t("mm.iconHint")}>
        {t("mm.icon")}
        <input
          key={`icon-${node.id}-${d.icon ?? ""}`}
          defaultValue={d.icon ?? ""}
          placeholder="fa fa-book"
          onBlur={(e) => {
            const icon = e.target.value.trim();
            if (icon !== (d.icon ?? "")) updateNodeData(node.id, { icon: icon || undefined });
          }}
        />
      </label>
      <label>
        {t("mm.classes")}
        <input
          key={`cls-${node.id}-${(d.classes ?? []).join(" ")}`}
          defaultValue={(d.classes ?? []).join(" ")}
          onBlur={(e) => {
            const classes = e.target.value.split(/\s+/).filter(Boolean);
            if (classes.join(" ") !== (d.classes ?? []).join(" ")) {
              updateNodeData(node.id, { classes: classes.length ? classes : undefined });
            }
          }}
        />
      </label>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => addMindmapNode({ parentId: node.id })}
        >
          {t("mm.addChild")} <kbd>Tab</kbd>
        </button>
        {!isRoot && (
          <button
            type="button"
            className="mini"
            onClick={() => addMindmapNode({ afterId: node.id })}
          >
            {t("mm.addSibling")} <kbd>Enter</kbd>
          </button>
        )}
        {!isRoot && (
          <>
            <button type="button" className="mini" onClick={() => moveMindmapNode(node.id, -1)}>
              {t("mm.moveUp")} <kbd>Alt+↑</kbd>
            </button>
            <button type="button" className="mini" onClick={() => moveMindmapNode(node.id, 1)}>
              {t("mm.moveDown")} <kbd>Alt+↓</kbd>
            </button>
          </>
        )}
      </div>
    </>
  );
}
