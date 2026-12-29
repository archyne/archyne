/**
 * What each of Mermaid's themes paints with, read off what Mermaid 13 draws.
 * Fetched with the first diagram that has one: see `loadDrawing`.
 */
import { mix } from "../render/mindmap";
import type { DrawingColours, Theme } from "./drawingTheme";

const colours = (
  bg: string,
  text: string,
  node: [fill: string, stroke: string],
  group: [fill: string, stroke: string],
  edge: string,
  plate: string,
): DrawingColours => ({
  bg,
  text,
  textDim: text,
  nodeFill: node[0],
  nodeStroke: node[1],
  edge,
  edgeLabel: text,
  edgeLabelBg: plate,
  markerHollow: bg,
  groupFill: group[0],
  groupStroke: group[1],
  panel: bg,
  panel2: node[0],
  border: edge,
  // Words are written in it, and a border can be too faint for them.
  accent: edge,
});

const list = (hexes: string) => hexes.split(" ").map((h) => `#${h}`);
/** Mermaid lets the page through its slices. */
const over = (hexes: string, bg: string, by = 0.7) => list(hexes).map((h) => mix(h, bg, by));

const BRIGHT = "e879f9 2dd4bf fb923c c084fc 4ade80 a78bfa f87171 facc15 818cf8 a3e635";
const BRANCHES = list("2dd4bf fb923c 22d3ee 4ade80 a78bfa f87171 facc15 818cf8 a3e635 e879f9");
const SERIES = "fb923c 22d3ee 4ade80 a78bfa f87171 facc15";
const FOREST = "8cb42f 6aff19 33b52e 70d990 d99070 98cde4 1a6330";
const CRIT: [string, string] = ["#ff0000", "#ff8888"];

/** By the name Mermaid knows each by. */
export const THEMES: Record<string, Theme> = {
  default: {
    dark: false,
    weight: 2,
    colours: colours(
      "#ffffff",
      "#1f2240",
      ["#f0f1fe", "#6a6fdc"],
      ["#fdf4ff", "#e879f9"],
      "#1f2240",
      "#ffffff",
    ),
    lines: BRANCHES,
    wash: 0.1,
    plots: list(BRIGHT),
    series: list(`8a8ff5 ${SERIES}`),
    slices: over(BRIGHT, "#ffffff", 0.5),
    tasks: {
      plain: ["#cccccc", "#6a6fdc"],
      done: ["#d3d3d3", "#808080"],
      active: ["#ffffff", "#6a6fdc"],
      crit: CRIT,
      band: "#b4b7ee",
    },
  },
  dark: {
    dark: true,
    weight: 2,
    colours: colours(
      "#13141f",
      "#e8e9f7",
      ["#23254a", "#8a8ff5"],
      ["#1e1a2e", "#e879f9"],
      "#e8e9f7",
      "#13141f",
    ),
    lines: BRANCHES,
    wash: 0.16,
    plots: list(BRIGHT),
    series: list(`7175cf ${SERIES}`),
    slices: over(BRIGHT, "#13141f", 0.42),
    tasks: {
      plain: ["#1f2020", "#8a8ff5"],
      done: ["#3d4181", "#808080"],
      active: ["#595c5c", "#8a8ff5"],
      crit: CRIT,
      band: "#7276ca",
    },
  },
  neutral: {
    dark: false,
    weight: 1,
    colours: colours(
      "#ffffff",
      "#000000",
      ["#eeeeee", "#999999"],
      ["#fcfcfc", "#707070"],
      "#666666",
      "#ffffff",
    ),
    lines: list("555555 999999 777777 bbbbbb"),
    wash: 0.4,
    plots: list("555555 bbbbbb 777777 999999 dddddd"),
    series: list("bbbbbb 555555 999999 333333 dddddd"),
    slices: over("f4f4f4 555555 bbbbbb 777777 999999 dddddd ffffff", "#ffffff"),
    rim: "#000000",
    tasks: {
      plain: ["#eeeeee", "#d4d4d4"],
      done: ["#d3d3d3", "#808080"],
      active: ["#ffffff", "#d4d4d4"],
      crit: CRIT,
      band: "#aeaeae",
    },
  },
  forest: {
    dark: false,
    weight: 1,
    colours: colours(
      "#ffffff",
      "#000000",
      ["#cde498", "#13540c"],
      ["#cdffb2", "#6eaa49"],
      "#000000",
      "#ffffff",
    ),
    lines: list("9bc834 7aff32 70d990 b0d45b 70d9c5 70b9d9 7084d9"),
    wash: 0.55,
    plots: list(FOREST),
    series: list("b9d970 1a6330 70d990 33b52e 98cde4 d99070"),
    slices: over(`cde498 cdffb2 e1efc0 ${FOREST}`, "#ffffff"),
    rim: "#000000",
    tasks: {
      plain: ["#cde498", "#abb594"],
      done: ["#d3d3d3", "#808080"],
      active: ["#fafcf5", "#abb594"],
      crit: CRIT,
      band: "#98b25c",
    },
  },
  base: {
    dark: false,
    weight: 1,
    colours: colours(
      "#ffffff",
      "#333333",
      ["#fff4dd", "#d9cfbc"],
      ["#f7f9ff", "#d2d4d9"],
      "#0b0b0b",
      "#f4f4f4",
    ),
    lines: list("cb5dff 77a3ff e3ff5d 92ff5d 5dff7a 5dffcb 5de3ff ffcb5d"),
    wash: 0.5,
    plots: list("ffc244 cb5dff 77a3ff 92ff5d 5dffcb 5de3ff e3ff5d"),
    slices: over(
      "fff4dd f4ddff f7f9ff ffe4aa e4aaff c4d7ff c6ffaa ffaac6 ddfff4 a3ff77",
      "#ffffff",
    ),
    rim: "#000000",
    tasks: {
      plain: ["#fff4dd", "#d9cfbc"],
      done: ["#d3d3d3", "#808080"],
      active: ["#ffffff", "#d9cfbc"],
      crit: CRIT,
      band: "#d1bb8b",
    },
  },
  // Mermaid gives every curve and set of these two the one grey; here they
  // are steps of it, since a chart of one colour cannot be read.
  redux: {
    dark: false,
    weight: 2,
    colours: colours(
      "#ffffff",
      "#28253d",
      ["#ffffff", "#28253d"],
      ["#f9f9fb", "#bdbccc"],
      "#000000",
      "#ffffff",
    ),
    lines: list("28253d"),
    wash: 0,
    plots: list("8a88a0 bdbccc 6b6883 a3a1b5 d8d7e3"),
    series: list("bdbccc 28253d 8a88a0 6b6883 d8d7e3"),
    slices: over("ececfe e9e9f1 bcbcfb cacadd fcfccf fbbcfb bcfbfb feecec f98bf9", "#ffffff"),
    rim: "#28253d",
    tasks: {
      plain: ["#cccccc", "#28253d"],
      done: ["#d3d3d3", "#808080"],
      active: ["#ffffff", "#28253d"],
      crit: CRIT,
      band: "#bfbfbf",
    },
  },
  "redux-dark": {
    dark: true,
    weight: 2,
    colours: colours(
      "#1b1b1f",
      "#e0dfdf",
      ["#111113", "#ffffff"],
      ["#1e1a2e", "#bdbccc"],
      "#cccccc",
      "#333333",
    ),
    lines: list("ffffff"),
    wash: 0,
    plots: list("8a8a92 5c5c64 a8a8b0 74747c 46464d"),
    series: list("5c5c64 e0dfdf 8a8a92 a8a8b0 46464d"),
    slices: list("2a2a2e 474949 38383d 1f2020 55555c"),
    rim: "#cccccc",
    tasks: {
      plain: ["#1f2020", "#cccccc"],
      done: ["#38383e", "#808080"],
      active: ["#595c5c", "#cccccc"],
      crit: CRIT,
      band: "#000000",
    },
  },
};
