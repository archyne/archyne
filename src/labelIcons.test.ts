import { describe, expect, it } from "vitest";
import {
  iconsLike,
  isNoIcon,
  labelIconHtml,
  labelIconPacks,
  searchLabelIcons,
} from "./labelIcons";
import { parseDiagram } from "./model/diagram";
import { renderSvgWithIcons } from "./render/withIcons";

describe("a Font Awesome icon in a label", () => {
  it("is found under the name it has now and those it had", async () => {
    const house = await labelIconHtml("fa:house");
    expect(house).toMatch(/^<svg /);
    expect(await labelIconHtml("fa:home")).toBe(house);
    expect(await labelIconHtml("fas:home")).toBe(house);
    // Version 4's outlines, and a brand asked for as anything else is.
    expect(await labelIconHtml("fa:envelope-o")).toBe(await labelIconHtml("far:envelope"));
    expect(await labelIconHtml("fa:envelope-o")).not.toBe(await labelIconHtml("fa:envelope"));
    expect(await labelIconHtml("fa:github")).toBe(await labelIconHtml("fab:github"));
  });

  it("is nothing when there is none by that name", async () => {
    expect(await labelIconHtml("fa:no-such-icon")).toBe("");
    expect(await labelIconHtml("fa:constructor")).toBe("");
  });

  it("is handed to Mermaid under the name the diagram uses", async () => {
    const packs = await labelIconPacks("flowchart LR\n a[fa:fa-home fab:fa-github fa:fa-nope]");
    expect(packs.map((p) => [p.name, Object.keys(p.icons.icons)])).toEqual([
      ["fa", ["home"]],
      ["fab", ["github"]],
    ]);
  });
});

describe("choosing an icon for a label", () => {
  const refs = async (query: string) => (await searchLabelIcons(query)).map((i) => i.ref);

  it("offers the common ones first, every one of them drawn", async () => {
    const common = await searchLabelIcons("");
    expect(common.length).toBeGreaterThan(60);
    expect(common[0].ref).toBe("fa:user");
    for (const { ref, html } of common) expect(html, ref).toMatch(/^<svg /);
  });

  it("finds by any word, by an old name, and in every set", async () => {
    expect((await refs("user"))[0]).toBe("fa:user");
    expect(await refs("user")).toContain("far:user");
    expect(await refs("tie user")).toContain("fa:user-tie");
    expect(await refs("home")).toContain("fa:house");
    expect((await refs("github"))[0]).toBe("fab:github");
    expect(await refs("zzzz")).toEqual([]);
  });

  it("knows a name there is not, and what it is near", async () => {
    await Promise.all([labelIconHtml("fa:usr"), labelIconHtml("fa:user")]);
    expect([isNoIcon("fa:usr"), isNoIcon("fa:user")]).toEqual([true, false]);
    expect((await iconsLike("fa:usr"))[0]).toBe("fa:user");
    expect((await iconsLike("fa:githb"))[0]).toBe("fab:github");
  });
});

describe("a label's markup in an exported picture", () => {
  const draw = async (code: string) => {
    const g = await parseDiagram(code);
    return renderSvgWithIcons(g.nodes, g.edges, g.kind, {
      ...(g.items ? { seqItems: g.items } : {}),
    });
  };

  it("draws the icon, the formula and the look of the words, as SVG", async () => {
    const svg = await draw(
      `flowchart LR\n a["fa:fa-user <b>Me</b> H<sub>2</sub>O"] -->|"$$x^2$$"| b["<span style='color:#f00'>r</span> <mark>m</mark>"]`,
    );
    expect(svg).toMatch(/<g class="t"><g><svg[^>]*viewBox/);
    expect(svg).toMatch(/font-weight="700"[^>]*>Me</);
    expect(svg).toMatch(/font-size="9"[^>]*>2</);
    expect(svg).toContain('style="fill:#f00"');
    expect(svg).toMatch(/scale\(0\.1100\)/);
    expect(svg).not.toMatch(/foreignObject|fa:|&lt;b|\$\$|\uFFFC|currentColor/);
    expect(
      new DOMParser().parseFromString(svg, "image/svg+xml").querySelector("parsererror"),
    ).toBe(null);
  });

  it("does so for a state, a class, an entity, an idea and a group", async () => {
    for (const code of [
      "stateDiagram-v2\n s1: <b>Bold</b> fa:fa-user",
      'classDiagram\n class A["<b>Bold</b> fa:fa-user"]',
      'erDiagram\n A["<b>Bold</b> fa:fa-user"] {\n int id\n }',
      'mindmap\n root["<b>Bold</b> fa:fa-user"]',
      'flowchart TD\n subgraph g["<b>Bold</b> fa:fa-user"]\n x\n end',
    ]) {
      const svg = await draw(code);
      expect(svg, code).toMatch(/font-weight="700"[^>]*>Bold</);
      expect(svg, code).toContain('<svg xmlns="http://www.w3.org/2000/svg" viewBox');
    }
  });

  it("keeps a class's members and a message's tags as the characters they are", async () => {
    expect(await draw("classDiagram\n class A {\n  +see fa:fa-user\n }")).toContain(
      "see fa:fa-user",
    );
    const svg = await draw("sequenceDiagram\n A->>B: <b>q</b> $$x^2$$\n Note over A: $$y$$");
    expect(svg).toContain("&lt;b&gt;q&lt;/b&gt;");
    expect(svg.match(/scale\([\d.]+\)/g)).toEqual(["scale(0.1200)", "scale(0.1100)"]);
  });
});
