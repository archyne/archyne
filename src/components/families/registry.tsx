import type { AnyNode, FlowEdge } from "../../model/types";
import { FAMILY_FIELDS } from "./catalogue";
import "./families.css";

/** The inspector's fields for what is picked in one of the families in `model/families.ts`. */
export function FamilyFields({ node, edge }: { node?: AnyNode; edge?: FlowEdge }) {
  const Fields = FAMILY_FIELDS[(node ?? edge)?.type ?? ""];
  return Fields ? <Fields node={node} edge={edge} /> : null;
}
