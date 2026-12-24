import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import {
  addFlow,
  cycles,
  flows,
  moveFlow,
  nodes,
  parseRows,
  readSankey,
  removeLine,
  renameNode,
  replaceFlows,
  withFlow,
  writeSankey,
} from "./sankey";

const SANKEY = `sankey-beta

%% source,target,value
Solar,Grid,40
"Wind, offshore",Grid,25.5
Grid,"Homes ""and"" shops",50
Grid,Industry,15.5
`;

const parses = (code: string) => expect(mermaid.parse(code)).resolves.toBeTruthy();

describe("reading and writing", () => {
  it("reads the flows, quoted fields and doubled quotes included", () => {
    expect(
      flows(readSankey(SANKEY)).map(({ flow }) => [flow.source, flow.target, flow.value]),
    ).toEqual([
      ["Solar", "Grid", "40"],
      ["Wind, offshore", "Grid", "25.5"],
      ["Grid", 'Homes "and" shops', "50"],
      ["Grid", "Industry", "15.5"],
    ]);
  });

  it("writes back the same text when nothing changed", () => {
    expect(writeSankey(readSankey(SANKEY))).toBe(SANKEY);
  });

  it("rewrites only the flow that changed, quoting what CSV needs", async () => {
    const lines = readSankey(SANKEY);
    const out = writeSankey(
      withFlow(lines, flows(lines)[0].index, { source: 'Solar "PV", roof', value: "42,5" }),
    );
    expect(out).toBe(SANKEY.replace("Solar,Grid,40", '"Solar ""PV"", roof",Grid,42.5'));
    await parses(out);
  });
});

describe("nodes", () => {
  it("lists every node once, with what flows in and out", () => {
    expect(nodes(readSankey(SANKEY))).toEqual([
      { name: "Solar", in: 0, out: 40 },
      { name: "Grid", in: 65.5, out: 65.5 },
      { name: "Wind, offshore", in: 0, out: 25.5 },
      { name: 'Homes "and" shops', in: 50, out: 0 },
      { name: "Industry", in: 15.5, out: 0 },
    ]);
  });

  it("renames one in every flow that names it, and nowhere else", async () => {
    const out = writeSankey(renameNode(readSankey(SANKEY), "Grid", "National grid"));
    expect(out).toBe(SANKEY.replace(/\bGrid\b/g, "National grid"));
    await parses(out);
  });
});

describe("loops", () => {
  it("finds the flows that come back round, and only those", () => {
    const lines = readSankey(`sankey-beta\nA,B,1\nB,C,1\nC,A,1\nC,D,1\nD,D,1\n`);
    const at = flows(lines).map((f) => f.index);
    expect([...cycles(lines)].sort()).toEqual([at[0], at[1], at[2], at[4]].sort());
    expect(cycles(readSankey(SANKEY)).size).toBe(0);
  });
});

describe("the list", () => {
  it("adds after the last flow, moves and removes", () => {
    let lines = addFlow(readSankey(SANKEY), "Industry", "Exports", "5");
    expect(writeSankey(lines).endsWith("Grid,Industry,15.5\nIndustry,Exports,5\n")).toBe(true);
    const last = flows(lines).at(-1)!.index;
    lines = moveFlow(lines, last, -1);
    expect(flows(lines).map((f) => f.flow.target)).toEqual([
      "Grid",
      "Grid",
      'Homes "and" shops',
      "Exports",
      "Industry",
    ]);
    lines = removeLine(lines, flows(lines)[0].index);
    expect(flows(lines)).toHaveLength(4);
    expect(writeSankey(lines)).toContain("%% source,target,value");
  });

  it("reads pasted rows, a heading row left out", () => {
    expect(parseRows("From\tTo\tAmount\nA\tB\t3\nB\tC\t2,5\n")).toEqual([
      { source: "A", target: "B", value: "3" },
      { source: "B", target: "C", value: "2.5" },
    ]);
    expect(parseRows('"A, Inc",B,4\nA;C;1')).toEqual([
      { source: "A, Inc", target: "B", value: "4" },
      { source: "A", target: "C", value: "1" },
    ]);
  });

  it("replaces every flow with pasted rows, where the flows were", async () => {
    const out = writeSankey(
      replaceFlows(readSankey(SANKEY), [{ source: "X", target: "Y", value: "1" }]),
    );
    expect(out).toBe("sankey-beta\n\n%% source,target,value\nX,Y,1\n");
    await parses(out);
  });
});
