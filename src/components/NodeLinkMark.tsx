import type { NodeLink } from "../model/types";
import { openableHref } from "../render/nodeLink";
import { useT } from "../i18n";

/**
 * The mark on a node that opens something, which is also what opens it: the
 * node itself is there to be picked and dragged. An address that is not a
 * page's or a mail's is shown and not followed.
 */
export function NodeLinkMark({ link }: { link: NodeLink | undefined }) {
  const t = useT();
  if (!link) return null;
  return (
    <a
      className="node-link nodrag nopan"
      href={openableHref(link.href)}
      target="_blank"
      rel="noopener noreferrer"
      title={link.tip ? `${link.tip}\n${link.href}` : link.href}
      aria-label={t("link.open", { href: link.href })}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      ↗
    </a>
  );
}
