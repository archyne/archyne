import { useId } from "react";
import type { AnyNode, NodeLink } from "../model/types";
import { canLink, takesLinks } from "../model/clicks";
import { isSafeHref } from "../render/nodeLink";
import { useGraphStore } from "../store";
import { useT } from "../i18n";

/** What a node opens, as `click a href "…" "tip" _blank` says it. */
export function LinkFields({ node }: { node: AnyNode }) {
  const t = useT();
  const kind = useGraphStore((s) => s.kind);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const hint = useId();
  const link = node.data.link as NodeLink | undefined;
  // Written when the field is left, not at each letter: half an address is
  // not one. The key gives the fields the text as undo or the code leaves it.
  const key = `${node.id} ${link?.href} ${link?.tip}`;
  const save = (patch: Partial<NodeLink>) => {
    const next = { ...link, ...patch } as NodeLink;
    updateNodeData(node.id, { link: next.href ? next : undefined });
  };
  if (!takesLinks(kind) || !canLink(node)) return null;

  const blocked = Boolean(link && !isSafeHref(link.href));
  // Unsaid, a class's opens in a new tab and a flowchart's does not.
  const inNew = kind === "class" ? link?.target !== "_self" : link?.target === "_blank";

  return (
    <>
      <label>
        {t("link.address")}
        <input
          key={`href ${key}`}
          type="text"
          inputMode="url"
          spellCheck={false}
          defaultValue={link?.href ?? ""}
          placeholder="https://"
          aria-invalid={blocked}
          aria-describedby={blocked ? hint : undefined}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          onBlur={(e) => {
            const href = e.target.value.trim().replace(/^www\./i, "https://$&");
            if (href !== (link?.href ?? "")) save({ href });
          }}
        />
      </label>
      {blocked && (
        <p className="label-problem" id={hint} role="status">
          {t("link.blocked")}
        </p>
      )}
      {link && (
        <>
          <label>
            {t("link.tip")}
            <input
              key={`tip ${key}`}
              defaultValue={link.tip ?? ""}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              onBlur={(e) => {
                const tip = e.target.value.trim() || undefined;
                if (tip !== link.tip) save({ tip });
              }}
            />
          </label>
          {/* A state's link has no place to say where it opens. */}
          {kind !== "state" && (
            <label className="check">
              <input
                type="checkbox"
                checked={inNew}
                onChange={(e) =>
                  save({
                    target:
                      e.target.checked === (kind === "class")
                        ? undefined
                        : e.target.checked
                          ? "_blank"
                          : "_self",
                  })
                }
              />
              {t("link.newTab")}
            </label>
          )}
        </>
      )}
    </>
  );
}
