import { describe, expect, it } from "vitest";
import mermaid from "mermaid";
import icons from "@mermaid-js/plugin-icons";
import { withIcons, withMarks } from "./mermaidIcons";

const PACK = {
  prefix: "t",
  width: 18,
  height: 20,
  icons: {
    plain: { body: '<path fill="#123456" d="M1 1h4v4z"/>' },
    shaded: {
      body: '<defs><linearGradient id="g"><stop stop-color="#abcdef"/></linearGradient></defs><path fill="url(#g)" d="M2 2h9v9z"/>',
    },
  },
};

const draw = async (code: string) => {
  mermaid.initialize({ startOnLoad: false });
  await mermaid.registerPlugins([icons]);
  mermaid.registerIconPacks([{ name: "t", icons: withMarks(PACK) }]);
  const { svg, warnings } = await mermaid.render("x", code);
  return { svg: withIcons(svg), codes: warnings.map((w) => w.code) };
};

describe("the icons in Mermaid's own drawing", () => {
  it("are whole where Mermaid would drop their gradients", async () => {
    const { svg, codes } = await draw(
      "architecture-beta\n  service a(t:shaded)[A]\n  service b(t:plain)[B]\n",
    );
    expect(codes).not.toContain("ICON_SIMPLIFIED");
    const href = /<image x="0" y="0" width="18" height="20" href="([^"]+)"/.exec(svg)?.[1];
    expect(decodeURIComponent(href!)).toContain('viewBox="0 0 18 20"');
    expect(decodeURIComponent(href!)).toContain("#abcdef");
    // One made of plain shapes is Mermaid's to draw.
    expect(svg.match(/<image /g)).toHaveLength(1);
    expect(svg).toContain("#123456");
  });

  it("are whole in a flowchart's icon shapes too", async () => {
    const { svg } = await draw('flowchart LR\n  a@{ icon: "t:shaded", label: "A" }\n');
    expect(svg.match(/<image /g)).toHaveLength(1);
  });

  it("marks a pack once, and leaves it as it was", () => {
    expect(withMarks(PACK)).toBe(withMarks(PACK));
    expect(PACK.icons.shaded.body).toContain("url(#g)");
  });
});
