import { describe, expect, it } from "vitest";
import { parseDiagram, serializeDiagram } from "./diagram";

/**
 * The families written into their own text — git graphs and use case
 * diagrams (a block diagram takes no acc lines) — keep what the file said,
 * `accTitle` and `accDescr` included, and the writer adds the store's afresh
 * after the header. Once each, not once more at every edit.
 */
describe("acc lines in the families written into their own text", () => {
  const cases: Array<[string, string]> = [
    ["gitgraph", 'gitGraph\n  accTitle: History\n  accDescr: The work\n  commit id: "a"\n'],
    ["usecase", "usecase-beta\n  accTitle: History\n  accDescr: The work\n  actor A\n"],
  ];
  for (const [kind, code] of cases) {
    it(`writes ${kind}'s once, however often it is written`, async () => {
      const parsed = await parseDiagram(code);
      expect(parsed.kind).toBe(kind);
      let out = code;
      for (let i = 0; i < 3; i++) {
        const again = await parseDiagram(out);
        out = serializeDiagram({
          kind: again.kind,
          direction: again.direction,
          nodes: again.nodes,
          edges: again.edges,
          accTitle: again.accTitle ?? "",
          accDescr: again.accDescr ?? "",
        } as Parameters<typeof serializeDiagram>[0]);
      }
      expect(out.match(/accTitle/g)).toHaveLength(1);
      expect(out.match(/accDescr/g)).toHaveLength(1);
      expect(out).toContain("accTitle: History");
    });
  }
});
