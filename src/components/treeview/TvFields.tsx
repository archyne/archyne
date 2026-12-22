import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { add, inside, move, withNode } from "../../model/kinds/treeview";
import type { TvNodeNode } from "../../model/types";

/**
 * A node of a tree view in the inspector: its name, whether it is a folder,
 * its description, and what can happen next from it — a file inside, one
 * after — or to it: moved past its sibling, deleted with what is under it.
 */
export function TvNodeFields({ node }: { node: TvNodeNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const docApply = useGraphStore((s) => s.docApply);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const d = node.data;
  if (!d.editable) return <p className="fam-hint">{t("treeview.readOnly")}</p>;
  const apply = (edit: { code: string; select: string | null } | null) =>
    edit && docApply(edit);
  const back = move(code, node, -1);
  const on = move(code, node, 1);
  return (
    <>
      <label>
        {t("treeview.name")}
        <input
          key={`n-${d.label}`}
          defaultValue={d.label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim().replace(/\/$/, "");
            if (v && v !== d.label) updateNodeData(node.id, { label: v });
          }}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={d.dir}
          onChange={(e) => apply(withNode(code, d.line, { dir: e.target.checked }))}
        />
        {t("treeview.isFolder")}
      </label>
      <label>
        {t("treeview.desc")}
        <input
          key={`d-${d.desc}`}
          defaultValue={d.desc}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v !== d.desc) apply(withNode(code, d.line, { desc: v }));
          }}
        />
      </label>
      <div className="mm-actions">
        <button type="button" className="mini" onClick={() => apply(inside(code, node))}>
          {t("tm.addInside")}
        </button>
        <button type="button" className="mini" onClick={() => apply(add(code, node, "next"))}>
          {t("tm.addAfter")}
        </button>
      </div>
      <div className="mm-actions">
        <button type="button" className="mini" disabled={!back} onClick={() => apply(back)}>
          {t("tm.earlier")}
        </button>
        <button type="button" className="mini" disabled={!on} onClick={() => apply(on)}>
          {t("tm.later")}
        </button>
        <button
          type="button"
          className="mini"
          onClick={() => onNodesChange([{ type: "remove", id: node.id }])}
        >
          {t("tm.delete")}
        </button>
      </div>
    </>
  );
}
