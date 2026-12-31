import { useState } from "react";
import { useT } from "../i18n";
import type { AnyNode } from "../model/types";
import { useGraphStore } from "../store";
import { NameField } from "./NameField";

/**
 * A node's two names: the one its relationships go by in the file, and the
 * one it is shown under, its alias. An entity's, a class's, a participant's,
 * an actor's or a use case's.
 */
export function NodeNames({ node }: { node: AnyNode }) {
  const t = useT();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  // What is typed, while it is: an alias spelled like the name, if only for a
  // letter, is no alias, and the field would be emptied under the person's hands.
  const [typed, setTyped] = useState<string | null>(null);
  const label = String(node.data.label ?? "");

  const rename = async (to: string) => {
    const { code } = useGraphStore.getState();
    const { renameNode } = await import("../model/renameNode");
    const done = await renameNode(code, node.id, to);
    if ("problem" in done) return done.problem;
    const now = useGraphStore.getState();
    // Something else was written meanwhile: this is no longer that file.
    if (now.code !== code) return false;
    // Whatever is picked by now stays picked, this node under its new name.
    const picked = now.nodes.filter((n) => n.selected).map((n) => n.id);
    await now.applyCode(done.code, {
      record: true,
      picked: new Set(picked.map((id) => (id === node.id ? to : id))),
    });
    return null;
  };

  return (
    <>
      <NameField
        of={node.id}
        id="node-name"
        label={t("insp.name")}
        value={node.id}
        give={rename}
      />
      <label>
        {t("name.alias")}
        <input
          id="inspector-label"
          value={typed ?? (label === node.id ? "" : label)}
          placeholder={node.id}
          onChange={(e) => {
            setTyped(e.target.value);
            updateNodeData(node.id, { label: e.target.value || node.id });
          }}
          onBlur={() => setTyped(null)}
        />
      </label>
    </>
  );
}
