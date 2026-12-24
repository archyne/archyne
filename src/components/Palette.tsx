import { FAMILY_PALETTE } from "./families/catalogue";
import { flowLike } from "../model/types";
import { useEffect, useState } from "react";
import { formFamily, useGraphStore } from "../store";
import { ACTOR_PATH } from "./ActorGlyph";
import { ImportIcon } from "./ImportIcon";
import { useIconPrefs } from "../iconPrefs";
import { REQ_TYPES, SHAPES, type NodeSeed, type Shape } from "../model/types";
import { BUILTIN_ICON_NAMES, ICON_COLLECTIONS, iconsByPrefix, searchIcons } from "../icons";
import { useAddNodeAtCenter } from "../placement";
import { COMMON_ICONS } from "../iconSuggestions";
import { useIconPack } from "../iconPack";
import { iconRole, plainName, VENDORS, VENDOR_LABELS } from "../model/iconRole";
import { useT, type MessageKey } from "../i18n";
import { IconView } from "./ArchView";
import { setCarriedIcons } from "../icons";

/** Draggable icon cell with a favorite toggle. */
function IconCell({
  name,
  onShow,
  onRemove,
}: {
  name: string;
  onShow?: (name: string | null) => void;
  /** Offered on an imported icon the diagram does not use: drop it from this browser. */
  onRemove?: () => void;
}) {
  const favorites = useIconPrefs((s) => s.favorites);
  const toggleFavorite = useIconPrefs((s) => s.toggleFavorite);
  const addAtCenter = useAddNodeAtCenter();
  const t = useT();
  const fav = favorites.includes(name);
  // A virtual network is a thing you put things inside; a function app is a
  // thing you put in one. Adding both as the same box made the containers
  // useless — you cannot draw a topology if the VNet cannot hold the subnet.
  // In a flowchart every icon is a picture, so none of them is a container.
  const flowchart = useGraphStore((s) => flowLike(s.kind));
  const container = !flowchart && iconRole(plainName(name)) === "group";
  const seed: NodeSeed = container
    ? { type: "group", icon: name }
    : { type: "service", icon: name };
  return (
    // The cell stays a plain container so the icon and the favourite toggle
    // can each be their own button — nesting them would be invalid.
    <div
      className="icon-cell"
      draggable
      onMouseEnter={() => onShow?.(name)}
      onMouseLeave={() => onShow?.(null)}
      onFocus={() => onShow?.(name)}
      onBlur={() => onShow?.(null)}
      onDragStart={(e) => {
        e.dataTransfer.setData("application/x-graph-node", JSON.stringify(seed));
      }}
    >
      <button
        type="button"
        className={`icon-add${container ? " container" : ""}`}
        title={container ? t("palette.addGroup", { name }) : t("palette.add", { name })}
        onClick={() => addAtCenter(seed)}
      >
        <IconView name={name} size={26} />
      </button>
      <button
        className={`star${fav ? " active" : ""}`}
        title={fav ? t("palette.removeFavorite") : t("palette.addFavorite")}
        aria-pressed={fav}
        onClick={(e) => {
          e.stopPropagation();
          toggleFavorite(name);
        }}
      >
        <span aria-hidden="true">{fav ? "★" : "☆"}</span>
      </button>
      {onRemove && (
        <button
          className="remove"
          title={t("palette.removeImported", { name })}
          aria-label={t("palette.removeImported", { name })}
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
        >
          <span aria-hidden="true">×</span>
        </button>
      )}
    </div>
  );
}

const GROUP_PREVIEW = "M4,3 h40 v18 h-40 Z M4,3 v4 M8,3 h6";

const GROUP_ITEM: Item = {
  labelKey: "shape.group",
  seed: { type: "group" },
  preview: GROUP_PREVIEW,
};

const SHAPE_PREVIEW: Record<Shape, string> = {
  square: "M2,2 h44 v20 h-44 Z",
  round: "M8,2 h32 a6,6 0 0 1 6,6 v8 a6,6 0 0 1 -6,6 h-32 a6,6 0 0 1 -6,-6 v-8 a6,6 0 0 1 6,-6",
  stadium: "M12,2 h24 a10,10 0 0 1 0,20 h-24 a10,10 0 0 1 0,-20",
  subroutine: "M2,2 h44 v20 h-44 Z M7,2 v20 M41,2 v20",
  cylinder: "M2,6 a22,4 0 0 1 44,0 v12 a22,4 0 0 1 -44,0 Z M2,6 a22,4 0 0 0 44,0",
  circle: "M24,2 a10,10 0 1 1 0,20 a10,10 0 1 1 0,-20",
  doublecircle:
    "M24,2 a10,10 0 1 1 0,20 a10,10 0 1 1 0,-20 M24,5 a7,7 0 1 1 0,14 a7,7 0 1 1 0,-14",
  diamond: "M24,1 L46,12 L24,23 L2,12 Z",
  hexagon: "M10,2 h28 l8,10 l-8,10 h-28 l-8,-10 Z",
  odd: "M2,12 L10,2 h36 v20 h-36 Z",
  trapezoid: "M10,2 h28 l8,20 h-44 Z",
  inv_trapezoid: "M2,2 h44 l-8,20 h-28 Z",
  lean_right: "M9,2 h37 l-7,20 h-37 Z",
  lean_left: "M2,2 h37 l7,20 h-37 Z",
};

interface Item {
  /** Catalogue key, resolved at render so the palette follows the locale. */
  labelKey: MessageKey;
  seed: NodeSeed;
  preview: string;
}

const STATE_ITEMS: Item[] = [
  {
    labelKey: "item.state",
    seed: { type: "state", stateType: "normal" },
    preview: SHAPE_PREVIEW.round,
  },
  {
    labelKey: "item.start",
    seed: { type: "state", stateType: "start" },
    preview: "M24,4 a8,8 0 1 1 0,16 a8,8 0 1 1 0,-16 Z",
  },
  {
    labelKey: "item.end",
    seed: { type: "state", stateType: "end" },
    preview:
      "M24,2 a10,10 0 1 1 0,20 a10,10 0 1 1 0,-20 M24,7 a5,5 0 1 1 0,10 a5,5 0 1 1 0,-10 Z",
  },
  {
    labelKey: "item.choice",
    seed: { type: "state", stateType: "choice" },
    preview: "M24,1 L46,12 L24,23 L2,12 Z",
  },
  {
    labelKey: "item.forkJoin",
    seed: { type: "state", stateType: "fork" },
    preview: "M6,9 h36 v6 h-36 Z",
  },
];
const ER_ITEMS: Item[] = [
  {
    labelKey: "item.entity",
    seed: { type: "entity" },
    preview: "M2,2 h44 v20 h-44 Z M2,10 h44",
  },
];
const CLASS_ITEMS: Item[] = [
  {
    labelKey: "item.class",
    seed: { type: "class" },
    preview: "M2,2 h44 v20 h-44 Z M2,9 h44 M2,16 h44",
  },
  {
    labelKey: "item.note",
    seed: { type: "note" },
    preview: "M4,2 h32 l8,8 v12 h-40 Z M36,2 v8 h8",
  },
];
const C4_ITEMS: Item[] = [
  {
    labelKey: "item.person",
    seed: { type: "c4", c4Shape: "person" },
    preview: "M24,3 a4,4 0 1 1 0,8 a4,4 0 1 1 0,-8 M14,22 v-3 a10,7 0 0 1 20,0 v3",
  },
  {
    labelKey: "item.system",
    seed: { type: "c4", c4Shape: "system" },
    preview: "M4,4 h40 v16 h-40 Z",
  },
  {
    labelKey: "item.systemExt",
    seed: { type: "c4", c4Shape: "external_system" },
    preview: "M4,4 h40 v16 h-40 Z M8,8 h6",
  },
  {
    labelKey: "item.systemDb",
    seed: { type: "c4", c4Shape: "system_db" },
    preview: "M6,7 a18,4 0 0 1 36,0 v10 a18,4 0 0 1 -36,0 Z",
  },
  {
    labelKey: "item.container",
    seed: { type: "c4", c4Shape: "container" },
    preview:
      "M6,4 h36 a4,4 0 0 1 4,4 v8 a4,4 0 0 1 -4,4 h-36 a4,4 0 0 1 -4,-4 v-8 a4,4 0 0 1 4,-4",
  },
  {
    labelKey: "item.component",
    seed: { type: "c4", c4Shape: "component" },
    preview: "M8,4 h36 v16 h-36 Z M4,8 h8 M4,14 h8",
  },
];

/**
 * The SysML requirement kinds, and the element that answers them. Each kind is
 * a box with a title band; a design constraint is marked by a bar across the
 * top, an element by its missing rows — enough to tell them apart at 48×24.
 */
const REQ_ITEMS: Item[] = REQ_TYPES.map((reqType) => ({
  labelKey: `req.${reqType}` as MessageKey,
  seed: { type: "requirement", reqType },
  preview:
    reqType === "element"
      ? "M2,4 h44 v16 h-44 Z M2,11 h44"
      : reqType === "designConstraint"
        ? "M2,2 h44 v20 h-44 Z M2,8 h44 M6,13 h28 M6,17 h20 M2,5 h44"
        : "M2,2 h44 v20 h-44 Z M2,8 h44 M6,13 h28 M6,17 h20",
}));

/**
 * A mindmap's seven outlines. Clicking one adds a child of that shape to the
 * selected idea (the root when nothing is selected); the previews are drawn
 * here rather than taken from the mindmap views, which load on demand.
 */
const MINDMAP_ITEMS: Item[] = [
  {
    labelKey: "mm.shape.default",
    seed: { type: "mindmap", shape: "default" },
    preview: "M4,18 h40",
  },
  {
    labelKey: "mm.shape.rect",
    seed: { type: "mindmap", shape: "rect" },
    preview: "M4,4 h40 v16 h-40 Z",
  },
  {
    labelKey: "mm.shape.rounded",
    seed: { type: "mindmap", shape: "rounded" },
    preview: "M10,4 h28 q6,0 6,6 v4 q0,6 -6,6 h-28 q-6,0 -6,-6 v-4 q0,-6 6,-6 Z",
  },
  {
    labelKey: "mm.shape.circle",
    seed: { type: "mindmap", shape: "circle" },
    preview: "M14,12 a10,10 0 1 1 20,0 a10,10 0 1 1 -20,0 Z",
  },
  {
    labelKey: "mm.shape.cloud",
    seed: { type: "mindmap", shape: "cloud" },
    preview:
      "M8,6 q5,-5 10,0 q5,-5 10,0 q5,-5 10,0 q5,3 0,6 q5,3 0,6 q-5,5 -10,0 q-5,5 -10,0 q-5,5 -10,0 q-5,-3 0,-6 q-5,-3 0,-6 Z",
  },
  {
    labelKey: "mm.shape.bang",
    seed: { type: "mindmap", shape: "bang" },
    preview:
      "M24,1 L28,7 L37,4 L35,10 L44,12 L35,14 L37,20 L28,17 L24,23 L20,17 L11,20 L13,14 L4,12 L13,10 L11,4 L20,7 Z",
  },
  {
    labelKey: "mm.shape.hexagon",
    seed: { type: "mindmap", shape: "hexagon" },
    preview: "M10,4 h28 l6,8 l-6,8 h-28 l-6,-8 Z",
  },
];

/** A timeline's two pieces: a period on the axis, and a section of periods. */
const TIMELINE_ITEMS: Item[] = [
  {
    labelKey: "tl.period",
    seed: { type: "tlperiod" },
    preview: "M10,2 h28 v9 h-28 Z M2,15 h44 M24,11 v4 M12,18 h24 v5 h-24 Z",
  },
  {
    labelKey: "tl.section",
    seed: { type: "tlsection" },
    preview: "M2,2 h44 v6 h-44 Z M4,12 h18 v10 h-18 Z M26,12 h18 v10 h-18 Z",
  },
];

/** A board's two pieces: a card, and a column of them. */
const KANBAN_ITEMS: Item[] = [
  {
    labelKey: "kb.card",
    seed: { type: "kbcard" },
    preview: "M6,4 h36 v16 h-36 Z M6,4 v16 M10,9 h22 M10,14 h14",
  },
  {
    labelKey: "kb.column",
    seed: { type: "kbcolumn" },
    preview: "M4,2 h18 v20 h-18 Z M26,2 h18 v20 h-18 Z M6,7 h14 v5 h-14 Z M28,7 h14 v5 h-14 Z",
  },
];

/** A sankey diagram's one piece: a flow, to a new node. */
const SANKEY_ITEMS: Item[] = [
  {
    labelKey: "sk.flow",
    seed: { type: "sknode" },
    preview:
      "M4,3 h4 v18 h-4 Z M40,6 h4 v12 h-4 Z M8,5 C24,5 24,8 40,8 L40,16 C24,16 24,19 8,19 Z",
  },
];

/** A git graph's two pieces: a commit after the selected one, and a branch off it. */
const GIT_ITEMS: Item[] = [
  {
    labelKey: "git.addCommit",
    seed: { type: "gtcommit" },
    preview:
      "M2,12 H46 M14,12 m-5,0 a5,5 0 1,0 10,0 a5,5 0 1,0 -10,0 M34,12 m-5,0 a5,5 0 1,0 10,0 a5,5 0 1,0 -10,0",
  },
  {
    labelKey: "git.addBranch",
    seed: { type: "gtbranch" },
    preview:
      "M2,6 H46 M10,6 C18,6 18,18 26,18 H46 M10,6 m-4,0 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M34,18 m-4,0 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0",
  },
];

/** A block diagram's two pieces: a block, and a group of them with a grid of its own. */
const BLOCK_ITEMS: Item[] = [
  {
    labelKey: "blc.block",
    seed: { type: "blblock" },
    preview: "M6,6 h36 v12 h-36 Z",
  },
  {
    labelKey: "blk.group",
    seed: { type: "blgroup" },
    preview: "M2,2 h44 v20 h-44 Z M6,8 h16 v10 h-16 Z M26,8 h16 v10 h-16 Z",
  },
];

/** A use case diagram's pieces: an actor, a use case, a use case drawn as a box. */
const USECASE_ITEMS: Item[] = [
  {
    labelKey: "uc.actor",
    seed: { type: "ucactor" },
    preview:
      "M24,4 m-4,0 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0 M24,8 V15 M17,11 H31 M19,22 L24,15 L29,22",
  },
  {
    labelKey: "uc.useCase",
    seed: { type: "uccase", shape: "ellipse" },
    preview: "M24,4 a18,8 0 1,0 0.01,0 Z",
  },
  {
    labelKey: "uc.useCaseRect",
    seed: { type: "uccase", shape: "rect" },
    preview: "M6,5 h36 v14 h-36 Z",
  },
];

/** A fishbone's two pieces: a category off the spine, and a cause under the one picked. */
const IK_ITEMS: Item[] = [
  {
    labelKey: "ik.category",
    seed: { type: "ikcategory" },
    preview: "M4,12 H44 M30,12 L22,2 M30,12 L22,22",
  },
  {
    labelKey: "ik.cause",
    seed: { type: "ikcause" },
    preview: "M30,4 L22,20 M8,12 H26",
  },
];

/** An agent flow's kinds of step, each the shape Mermaid's agentflow gives it. */
const AGENT_ITEMS: Item[] = [
  {
    labelKey: "af.task",
    seed: { type: "shape", shape: "round" },
    preview: SHAPE_PREVIEW.round,
  },
  {
    labelKey: "af.tool",
    seed: { type: "shape", shape: "subroutine" },
    preview: SHAPE_PREVIEW.subroutine,
  },
  {
    labelKey: "af.decision",
    seed: { type: "shape", shape: "diamond" },
    preview: SHAPE_PREVIEW.diamond,
  },
  {
    labelKey: "af.input",
    seed: { type: "shape", shape: "lean_right" },
    preview: SHAPE_PREVIEW.lean_right,
  },
  {
    labelKey: "af.action",
    seed: { type: "shape", shape: "hexagon" },
    preview: SHAPE_PREVIEW.hexagon,
  },
];

/** An event model's five kinds of frame, added after the one picked, or at the end. */
const EM_ITEMS: Item[] = [
  {
    labelKey: "em.ui",
    seed: { type: "emframe", entity: "ui" },
    preview: "M8,3 h32 v18 h-32 Z M8,8 h32",
  },
  {
    labelKey: "em.pcr",
    seed: { type: "emframe", entity: "pcr" },
    preview: "M8,3 h32 v18 h-32 Z M20,12 a4,4 0 1,0 8,0 a4,4 0 1,0 -8,0",
  },
  {
    labelKey: "em.cmd",
    seed: { type: "emframe", entity: "cmd" },
    preview: "M8,3 h32 v18 h-32 Z M18,12 h12 M26,8 l4,4 l-4,4",
  },
  {
    labelKey: "em.rmo",
    seed: { type: "emframe", entity: "rmo" },
    preview: "M8,3 h32 v18 h-32 Z M14,9 h20 M14,15 h20",
  },
  {
    labelKey: "em.evt",
    seed: { type: "emframe", entity: "evt" },
    preview: "M8,3 h32 v18 h-32 Z M24,7 l2,5 h-4 l2,5",
  },
];

const SEQ_ITEMS: Item[] = [
  {
    labelKey: "item.participant",
    seed: { type: "participant", ptype: "participant" },
    preview: "M6,2 h36 v12 h-36 Z M24,14 v8",
  },
  {
    labelKey: "item.actor",
    seed: { type: "participant", ptype: "actor" },
    preview: ACTOR_PATH,
  },
  {
    labelKey: "item.note",
    seed: { type: "seqnote" },
    preview: "M4,2 h32 l8,8 v12 h-40 Z M36,2 v8 h8",
  },
  {
    labelKey: "item.loop",
    seed: { type: "seqblock", op: "loop" },
    preview: "M2,2 h44 v20 h-44 Z M2,9 h16 M2,2 v7",
  },
  {
    labelKey: "item.altElse",
    seed: { type: "seqblock", op: "alt" },
    preview: "M2,2 h44 v20 h-44 Z M2,9 h14 M2,13 h44",
  },
  {
    labelKey: "item.opt",
    seed: { type: "seqblock", op: "opt" },
    preview: "M2,2 h44 v20 h-44 Z M2,9 h12",
  },
];

function PaletteItem({ item }: { item: Item }) {
  const addAtCenter = useAddNodeAtCenter();
  const t = useT();
  const label = t(item.labelKey);
  return (
    // A button, not a div: dragging is the pointer shortcut, but activating
    // it with Enter or Space has to work too.
    <button
      type="button"
      className="palette-item"
      title={t("palette.add", { name: label })}
      draggable
      onClick={() => addAtCenter(item.seed)}
      onDragStart={(e) => {
        e.dataTransfer.setData("application/x-graph-node", JSON.stringify(item.seed));
        e.dataTransfer.effectAllowed = "move";
      }}
    >
      <svg width={48} height={24} viewBox="0 0 48 24" aria-hidden="true">
        <path d={item.preview} className="palette-shape" />
      </svg>
      <span>{label}</span>
    </button>
  );
}

interface IconCategory {
  label: string;
  prefixes: string[];
  /** Restrict the category to specific collections (default: all). */
  collections?: string[];
  /**
   * Prefixes for one collection in place of `prefixes`. Azure needs it: all of
   * Microsoft's own set belongs, which is an empty prefix — and an empty
   * prefix anywhere else is every icon in that collection, which is how the
   * Azure chip came to show Adobe, Airbnb and Amazon.
   */
  byCollection?: Record<string, string[]>;
}

const ICON_CATEGORIES: IconCategory[] = [
  { label: "AWS", prefixes: ["aws"] },
  { label: "Google", prefixes: ["google", "gcp", "firebase"] },
  {
    label: "Azure",
    // Microsoft's own set first — it is the one that has a VNet in it — with
    // the brand logos behind it for anything it does not cover.
    prefixes: ["azure", "microsoft"],
    byCollection: { azure: [""] },
    collections: ["azure", "logos", "devicon", "simple-icons"],
  },
  {
    label: "Generic",
    collections: ["carbon", "tabler"],
    prefixes: [
      "bare-metal-server",
      "load-balancer",
      "firewall",
      "gateway",
      "server",
      "data-base",
      "database",
      "user-multiple",
      "user",
      "devices",
      "mobile",
      "browser",
      "network",
      "queue",
      "api",
      "cloud",
      "shield",
      "mail",
      "lock",
      "world",
      "router",
    ],
  },
  {
    label: "Data",
    prefixes: [
      "postgresql",
      "mysql",
      "mariadb",
      "mongodb",
      "redis",
      "elastic",
      "kafka",
      "rabbitmq",
      "cassandra",
      "snowflake",
      "sqlite",
      "clickhouse",
      "influxdb",
      "neo4j",
    ],
  },
  {
    label: "DevOps",
    prefixes: [
      "kubernetes",
      "docker",
      "terraform",
      "ansible",
      "jenkins",
      "github",
      "gitlab",
      "argo",
      "prometheus",
      "grafana",
      "nginx",
      "helm",
      "vault",
      "consul",
      "istio",
    ],
  },
];

/**
 * The vendor icons: the ones this diagram carries, the recent and favourite
 * ones, and the search over the bundled collections. Shared by architecture,
 * where an icon is a service, and flowchart, where it is a picture with its
 * name under it — the cloud diagrams drawn as flowcharts, and every one
 * imported from draw.io, are made of exactly these.
 */
function VendorIcons() {
  const [query, setQuery] = useState("");
  /** The icon under the pointer or the focus, named under the search. */
  const [shown, setShown] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [results, setResults] = useState<string[]>([]);

  useEffect(() => {
    let alive = true;
    const q = query.trim();
    const t = setTimeout(() => {
      if (!alive) return;
      if (!q && !category) {
        setResults([]);
        return;
      }
      const fetch = q
        ? searchIcons(q)
        : (async () => {
            const cat = ICON_CATEGORIES.find((c) => c.label === category)!;
            const out: string[] = [];
            for (const collection of cat.collections ?? ICON_COLLECTIONS) {
              const prefixes = cat.byCollection?.[collection] ?? cat.prefixes;
              out.push(...(await iconsByPrefix(collection, prefixes, 48)));
              if (out.length >= 144) break;
            }
            return out.slice(0, 144);
          })();
      void fetch.then((r) => {
        if (alive) setResults(r);
      });
    }, 200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query, category]);

  const t = useT();
  const icons = query.trim() || category ? results : COMMON_ICONS;
  const favorites = useIconPrefs((s) => s.favorites);
  const recents = useIconPrefs((s) => s.recents);
  const carried = Object.keys(useGraphStore((s) => s.iconLibrary))
    .sort()
    .map((n) => `custom:${n}`);
  const pinned = [...favorites, ...recents.filter((r) => !favorites.includes(r))];
  const vendorOf = useIconPack((s) => s.vendors);

  // The imported icons this diagram actually uses. The library above is
  // every icon this browser has kept, from every diagram ever opened in it,
  // and all of it used to be filed under "In this diagram": a flowchart with
  // no icons at all listed eight Azure ones. A string, so a drag — which
  // changes the nodes every frame — does not redraw the palette with it.
  const usedKey = useGraphStore((s) =>
    s.nodes
      .map((n) => (n.data as { icon?: string }).icon)
      .filter((i): i is string => typeof i === "string" && i.startsWith("custom:"))
      .sort()
      .join("|"),
  );
  const used = new Set(usedKey ? usedKey.split("|") : []);
  const inDiagram = carried.filter((ref) => used.has(ref));
  const imported = carried.filter((ref) => !used.has(ref));

  // Six hundred imported icons in one strip is a wall, and Azure's next to
  // Amazon's is a wall you cannot read. Filed by whoever published them, in
  // the order the vendors are listed, with anything unattributed last.
  const byVendor = VENDORS.map((vendor) => ({
    vendor,
    icons: imported.filter((ref) => (vendorOf[plainName(ref)] ?? "other") === vendor),
  })).filter((section) => section.icons.length > 0);

  /**
   * Forget an imported icon. Only one the diagram does not use — removing a
   * picture out from under its own boxes would leave them drawing the
   * fallback — and only from this browser: a file that carries it keeps it.
   */
  const removeImported = (ref: string) => {
    const key = plainName(ref);
    // Its name is showing under the search: it was under the pointer.
    setShown(null);
    useIconPack.getState().remove(key);
    useIconPrefs.getState().forget(ref);
    const library = { ...useGraphStore.getState().iconLibrary };
    delete library[key];
    useGraphStore.setState({ iconLibrary: library });
    setCarriedIcons(library);
  };

  return (
    <>
      {/* Imported icons. They are in no bundled collection, so without a
          place of their own the only way back to one was to remember its
          name — and filed by vendor, because a pack is hundreds of them. */}
      {inDiagram.length > 0 && (
        <div>
          <div className="panel-title">{t("palette.sectionCarried")}</div>
          <div className="icon-grid pinned">
            {inDiagram.map((name) => (
              <IconCell key={name} name={name} onShow={setShown} />
            ))}
          </div>
        </div>
      )}
      {byVendor.map(({ vendor, icons }) => (
        <div key={vendor}>
          <div className="panel-title">
            {VENDOR_LABELS[vendor] || t("palette.sectionImported")}
          </div>
          <div className="icon-grid pinned">
            {icons.map((name) => (
              <IconCell
                key={name}
                name={name}
                onShow={setShown}
                onRemove={() => removeImported(name)}
              />
            ))}
          </div>
        </div>
      ))}
      {pinned.length > 0 && (
        <>
          <div className="panel-title">{t("palette.sectionPinned")}</div>
          <div className="icon-grid pinned">
            {pinned.map((name) => (
              <IconCell key={name} name={name} onShow={setShown} />
            ))}
          </div>
        </>
      )}
      <div className="panel-title">{t("palette.sectionVendor")}</div>
      <div className={`icon-search-wrap${query ? " has-query" : ""}`}>
        <svg className="icon-search-glass" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7" cy="7" r="4.5" />
          <path d="M10.5 10.5 14 14" />
        </svg>
        <input
          className="icon-search"
          placeholder={t("palette.searchIcons")}
          aria-label={t("palette.search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="icon-search-clear"
            aria-label={t("palette.clearSearch")}
            title={t("palette.clearSearch")}
            onClick={() => setQuery("")}
          >
            <span aria-hidden="true">×</span>
          </button>
        )}
      </div>
      <div className="chip-row">
        {ICON_CATEGORIES.map((c) => (
          <button
            key={c.label}
            className={`chip${category === c.label && !query.trim() ? " active" : ""}`}
            onClick={() => {
              setQuery("");
              setCategory(category === c.label ? null : c.label);
            }}
          >
            {c.label}
          </button>
        ))}
      </div>
      {/* The name of the icon pointed at: the pictures alone do not say which
          of three blue clouds is which, and a tooltip takes a while. */}
      <div className="icon-readout-line" aria-hidden="true">
        {shown ?? "\u00a0"}
      </div>
      <div className="icon-grid">
        {icons.map((name) => (
          <IconCell key={name} name={name} onShow={setShown} />
        ))}
        {query.trim() && icons.length === 0 && (
          <div className="palette-hint">{t("palette.noIcons")}</div>
        )}
      </div>
      {/* Last, for the icon none of the bundled sets has. */}
      <div className="icon-import">
        <ImportIcon />
      </div>
    </>
  );
}

function ArchPalette() {
  const t = useT();
  return (
    <aside className="palette palette-arch" aria-label={t("palette.architecture")}>
      <div className="panel-title">{t("palette.sectionBase")}</div>
      <div className="palette-grid">
        {BUILTIN_ICON_NAMES.map((name) => (
          <div
            key={name}
            className="palette-item"
            title={name}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(
                "application/x-graph-node",
                JSON.stringify({ type: "service", icon: name } satisfies NodeSeed),
              );
            }}
          >
            <span className="palette-icon-slot">
              <IconView name={name} size={22} />
            </span>
            <span>{name}</span>
          </div>
        ))}
        <div
          className="palette-item"
          title="junction"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(
              "application/x-graph-node",
              JSON.stringify({ type: "junction" } satisfies NodeSeed),
            );
          }}
        >
          <span className="palette-icon-slot">
            <span className="junction-preview" />
          </span>
          <span>{t("item.junction")}</span>
        </div>
        <PaletteItem item={GROUP_ITEM} />
      </div>
      <VendorIcons />
    </aside>
  );
}

export function Palette() {
  const kind = useGraphStore((s) => s.kind);
  const unsupported = useGraphStore((s) => s.unsupported);
  const t = useT();

  if (unsupported) {
    // Offering shapes here would imply an editing path that does not exist.
    return (
      <aside className="palette" aria-label={t("palette.shapes")}>
        <div className="panel-title">{t("palette.sectionShapes")}</div>
        <div className="palette-hint">
          {t(
            formFamily(unsupported)
              ? `${formFamily(unsupported)!}.paletteHint`
              : "unsupported.paletteHint",
          )}
        </div>
      </aside>
    );
  }

  if (kind === "architecture") return <ArchPalette />;

  const base: Item[] =
    kind === "agentflow"
      ? AGENT_ITEMS
      : flowLike(kind)
        ? SHAPES.map((shape) => ({
            labelKey: `shape.${shape}` as MessageKey,
            seed: { type: "shape", shape },
            preview: SHAPE_PREVIEW[shape],
          }))
        : kind === "state"
          ? STATE_ITEMS
          : kind === "er"
            ? ER_ITEMS
            : kind === "class"
              ? CLASS_ITEMS
              : kind === "c4"
                ? C4_ITEMS
                : kind === "requirement"
                  ? REQ_ITEMS
                  : kind === "mindmap"
                    ? MINDMAP_ITEMS
                    : kind === "timeline"
                      ? TIMELINE_ITEMS
                      : kind === "kanban"
                        ? KANBAN_ITEMS
                        : kind === "sankey"
                          ? SANKEY_ITEMS
                          : kind === "gitgraph"
                            ? GIT_ITEMS
                            : kind === "block"
                              ? BLOCK_ITEMS
                              : kind === "usecase"
                                ? USECASE_ITEMS
                                : kind === "ishikawa"
                                  ? IK_ITEMS
                                  : kind === "eventmodeling"
                                    ? EM_ITEMS
                                    : FAMILY_PALETTE[kind]
                                      ? FAMILY_PALETTE[kind].map((p) => ({
                                          labelKey: p.labelKey,
                                          seed: { type: "fam" as const, what: p.what },
                                          preview: p.preview,
                                        }))
                                      : SEQ_ITEMS;

  const groupLabel =
    kind === "swimlane"
      ? "sw.lane"
      : kind === "agentflow"
        ? "af.flow"
        : kind === "flowchart"
          ? "item.subgraph"
          : kind === "state"
            ? "item.compositeState"
            : kind === "c4"
              ? "item.boundary"
              : kind === "class"
                ? "item.namespace"
                : kind === "usecase"
                  ? "uc.boundary"
                  : null;
  const items: Item[] = groupLabel ? [...base, { ...GROUP_ITEM, labelKey: groupLabel }] : base;

  return (
    <aside
      className={`palette${flowLike(kind) ? " palette-arch" : ""}`}
      aria-label={t("palette.shapes")}
    >
      <div className="panel-title">{t("palette.sectionShapes")}</div>
      <div className="palette-hint">
        {t(
          FAMILY_PALETTE[kind]
            ? (`palette.${kind}Hint` as MessageKey)
            : kind === "eventmodeling"
              ? "palette.eventmodelingHint"
              : kind === "ishikawa"
                ? "palette.ishikawaHint"
                : kind === "swimlane"
                  ? "palette.swimlaneHint"
                  : kind === "mindmap"
                    ? "palette.mindmapHint"
                    : kind === "timeline"
                      ? "palette.timelineHint"
                      : kind === "kanban"
                        ? "palette.kanbanHint"
                        : kind === "sankey"
                          ? "palette.sankeyHint"
                          : kind === "gitgraph"
                            ? "palette.gitgraphHint"
                            : kind === "block"
                              ? "palette.blockHint"
                              : kind === "usecase"
                                ? "palette.usecaseHint"
                                : "palette.hint",
        )}
      </div>
      <div className="palette-grid">
        {items.map((item) => (
          <PaletteItem key={item.labelKey} item={item} />
        ))}
      </div>
      {flowLike(kind) && (
        <div className="palette-divided">
          <VendorIcons />
        </div>
      )}
    </aside>
  );
}
