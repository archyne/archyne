/**
 * A diagram as a slide or a draw.io page, for an agent to hand on: what it
 * keeps is for a person to go on editing, without this server or the editor.
 */
import { basename, extname } from "node:path";
import { draw } from "../src/render/draw.ts";
import { carriedIcons, prepare } from "../src/render/fromCode.ts";
import { pageOf } from "../src/office/plan.ts";
import { toDrawio } from "../src/office/drawio.ts";
import { toPptx } from "../src/office/pptx.ts";
import { toPng } from "./picture.ts";

export async function officeFile(
  format: "pptx" | "drawio",
  code: string,
  theme: "light" | "dark",
  file = "Diagram",
): Promise<string | Uint8Array> {
  const { nodes, edges, kind, classDefs, seqItems, heading, fontFamily } = await prepare(code);
  const { svg } = await draw(nodes, edges, kind, {
    classDefs,
    seqItems,
    heading,
    fontFamily,
    theme,
    background: theme === "dark",
    icons: carriedIcons(code),
  });
  const page = pageOf(basename(file, extname(file)), svg, nodes, edges);
  if (format === "drawio") return toDrawio([page]);
  return toPptx([page], async (icon, width, height) => {
    return (await toPng(icon, { width, height })).png;
  });
}
