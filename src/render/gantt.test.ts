import { afterEach, describe, expect, it } from "vitest";
import { render } from "./fromCode";
import { canRender } from "./renderSvg";
import { ganttChart, strftime, taskColours } from "./gantt";

const DOC = `gantt
  title Fit out
  dateFormat YYYY-MM-DD
  section Strip
    Strip out :done, s1, 2026-03-02, 3d
  section Fit
    Plumbing :crit, p1, after s1, 2d
    Handover :milestone, after p1, 0d
`;

describe("a gantt chart, drawn by the renderer", () => {
  it("is a family the renderer draws", () => {
    expect(canRender("gantt")).toBe(true);
  });

  it("draws the title, sections, bars in Mermaid's colours and a milestone's diamond", async () => {
    const { svg } = await render(DOC);
    expect(svg).toContain(">Fit out</text>");
    for (const s of ["Strip", "Fit", "Strip out", "Plumbing", "Handover"]) {
      expect(svg).toContain(`>${s}</text>`);
    }
    expect(svg).toContain(`fill:${taskColours({ done: true }, "dark").fill}`);
    expect(svg).toContain(`fill:${taskColours({ crit: true }, "dark").fill}`);
    expect(svg).toContain("rotate(45");
    expect(svg).not.toContain("foreignObject");
  });
});

describe("the geometry", () => {
  const day = 864e5;
  const t0 = new Date(2026, 2, 2).getTime();
  const { chart, boxes } = ganttChart(
    [
      { id: "a", start: t0, end: t0 + 3 * day, section: 0, milestone: false, vert: false },
      {
        id: "b",
        start: t0 + 3 * day,
        end: t0 + 5 * day,
        section: 1,
        milestone: false,
        vert: false,
      },
    ],
    {
      sections: ["S", "T"],
      title: "",
      axisFormat: "%Y-%m-%d",
      excluded: (d) => d.getDay() === 5,
    },
  );

  it("puts a bar from its start to its end, a row per task", () => {
    const a = boxes.get("a")!;
    const b = boxes.get("b")!;
    expect(b.x).toBeCloseTo(a.x + a.w);
    expect(b.w / a.w).toBeCloseTo(2 / 3);
    expect(b.y - a.y).toBe(24);
    expect(chart.sections.map((s) => s.label)).toEqual(["S", "T"]);
  });

  it("ticks on days, labelled by the axis format, and shades what is excluded", () => {
    expect(chart.ticks[0].label).toBe("2026-03-02");
    expect(chart.excluded).toHaveLength(1);
  });

  it("formats dates as d3 does", () => {
    expect(strftime("%b %e, %a", new Date(2026, 2, 2))).toBe("Mar  2, Mon");
  });
});

describe("a chart over the night the clocks go back", () => {
  const zone = process.env.TZ;
  afterEach(() => {
    if (zone === undefined) delete process.env.TZ;
    else process.env.TZ = zone;
  });

  // That day is 25 hours long: a day's worth of hours from its midnight is
  // still that day, and the axis went over it for ever, and the page with it.
  it.each(["Europe/Rome", "America/New_York", "UTC"])("has an axis that ends, in %s", (tz) => {
    process.env.TZ = tz;
    const day = (m: number, d: number) => new Date(2026, m - 1, d).getTime();
    const { chart } = ganttChart(
      [
        {
          id: "a",
          start: day(1, 1),
          end: day(12, 31),
          section: 0,
          milestone: false,
          vert: false,
        },
      ],
      { sections: ["s"], title: "", axisFormat: "%m-%d", excluded: () => false },
    );
    expect(chart.ticks.map((t) => t.label)).toEqual(
      ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12"].map(
        (m) => `${m}-01`,
      ),
    );
  });
});
