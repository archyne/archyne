import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import {
  addAfter,
  addClassDef,
  addInside,
  addTop,
  CLASS_NAME,
  classDefs,
  fillOf,
  flatten,
  freshClass,
  indentNode,
  moveNode,
  outdentNode,
  problems,
  readTreemap,
  removeClassDef,
  removeNode,
  title,
  tree,
  trimTrailing,
  withClassDef,
  withFill,
  withNode,
  withTitle,
  writeTreemap,
  type TreemapLine,
  type TreeNode,
} from "../../model/treemap";
import type { TmBoxNode } from "../../model/types";
import { tmColour } from "../../render/treemap";
import { RowColour } from "../families/PartColour";
import { useCanvasTheme } from "../useDrawing";
import "./treemap.css";

type Moved = { lines: TreemapLine[]; at: number } | null;

/** A value typed in: a number Mermaid takes, empty for none, or undefined if neither. */
function typedValue(text: string): number | null | undefined {
  const s = text.trim().replace(/,/g, "");
  if (!s) return null;
  const v = Number(s);
  return Number.isFinite(v) && v >= 0 ? v : undefined;
}

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * A treemap, edited as the outline it is written as: each part a row, as
 * deep as it is indented, a leaf with its value, a section with the total of
 * what it holds; each row's share of its section beside it. Rows are edited
 * in place, and from the keyboard like an outliner: Enter adds a part after,
 * Alt with the arrows moves one in, out, earlier and later. The same moves
 * are buttons for the row picked. The treemap stays Mermaid's drawing.
 *
 * Every edit rewrites only the lines it touches (see `model/treemap.ts`) and
 * goes through `applyCode` like any other: one step of undo each.
 */
export function TreemapEditor() {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const applyCode = useGraphStore((s) => s.applyCode);
  const paint = useCanvasTheme();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const nodes = useGraphStore((s) => s.nodes);
  const lines = useMemo(() => readTreemap(code), [code]);
  const rows = useMemo(() => flatten(tree(lines)), [lines]);
  const found = useMemo(() => problems(lines), [lines]);
  const keysId = useId();

  // What was last sent, which the store has until the parse is done: what a
  // field left, or a key pressed, edits — not the drawing a moment behind.
  const latest = useRef(code);
  useEffect(() => {
    latest.current = code;
  }, [code]);
  const now = () => readTreemap(latest.current);

  const [picked, setPicked] = useState<number | null>(null);
  // The row to focus once the drawing has caught up with `code`: before, the
  // row at that line is still the one that was there.
  const focusTo = useRef<{ index: number; select: boolean; code: string } | null>(null);
  const list = useRef<HTMLUListElement>(null);

  const commit = (next: TreemapLine[], pick?: number | null, focus?: "name" | "select") => {
    const text = writeTreemap(next);
    if (pick !== undefined) setPicked(pick);
    if (pick !== undefined && pick !== null && focus) {
      focusTo.current = { index: pick, select: focus === "select", code: text };
    }
    if (text === latest.current) return;
    latest.current = text;
    void applyCode(text, { record: true });
  };

  useEffect(() => {
    const want = focusTo.current;
    if (!want || want.code !== code) return;
    const input = list.current?.querySelector<HTMLInputElement>(
      `[data-row="${want.index}"] .tm-name`,
    );
    if (!input) return;
    focusTo.current = null;
    input.focus();
    if (want.select) input.select();
  });

  const current = rows.find((r) => r.index === picked) ?? null;
  const total = rows.filter((r) => r.parent === null).reduce((s, r) => s + r.total, 0);
  const totalOf = (r: TreeNode) =>
    r.parent === null ? total : (rows.find((p) => p.index === r.parent)?.total ?? 0);
  const fmt = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 6 });
  const classes = classDefs(lines);

  /**
   * The row's fields as typed so far, in the lines: so a key pressed in one
   * keeps what was typed before moving it.
   */
  const typed = (row: HTMLElement, index: number): TreemapLine[] => {
    let base = now();
    const name = row.querySelector<HTMLInputElement>(".tm-name")?.value.trim();
    const value = row.querySelector<HTMLInputElement>(".tm-value")?.value;
    const l = base[index];
    if (l?.kind !== "node") return base;
    if (name && name !== l.name) base = withNode(base, index, { name });
    if (value !== undefined) {
      const v = typedValue(value);
      if (v !== undefined && v !== l.value) base = withNode(base, index, { value: v });
    }
    return base;
  };

  const move = (made: Moved, focus?: "name") => {
    if (made) commit(made.lines, made.at, focus);
  };

  const onKey = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    const row = e.currentTarget.closest<HTMLElement>("[data-row]");
    if (!row) return;
    let made: Moved = null;
    if (e.key === "Enter" && !e.altKey && !e.shiftKey) {
      made = addAfter(typed(row, index), index, t("tm.newPart"));
      e.preventDefault();
      if (made) commit(made.lines, made.at, "select");
      return;
    }
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const arrows: Record<string, (l: TreemapLine[]) => Moved> = {
      ArrowRight: (l) => indentNode(l, index),
      ArrowLeft: (l) => outdentNode(l, index),
      ArrowUp: (l) => moveNode(l, index, -1),
      ArrowDown: (l) => moveNode(l, index, 1),
    };
    const op = arrows[e.key];
    if (!op) return;
    e.preventDefault();
    move(op(typed(row, index)), "name");
  };

  /** A field left: its line, if it is still the one shown, gets what was typed. */
  const leave = (
    index: number,
    raw: string,
    patch: Partial<{ name: string; value: number | null }>,
  ) => {
    const base = now();
    if (base[index]?.raw !== raw) return;
    commit(withNode(base, index, patch));
  };

  return (
    <section className="inspector treemap-editor">
      <div className="panel-title">{t("tm.heading")}</div>
      <label>
        {t("tm.title")}
        <input
          key={`title-${title(lines)}`}
          defaultValue={title(lines)}
          onBlur={(e) => {
            if (e.target.value.trim() !== title(now())) {
              commit(withTitle(now(), e.target.value));
            }
          }}
        />
      </label>

      {found.length > 0 && (
        <div className="tm-warning" role="status">
          {found.some((p) => p.kind === "trailing") && (
            <p>
              {t("tm.trailing")}{" "}
              <button
                type="button"
                className="mini"
                onClick={() => commit(trimTrailing(now()))}
              >
                {t("tm.trim")}
              </button>
            </p>
          )}
          {[...new Set(found.flatMap((p) => (p.kind === "stranded" ? [p.leaf] : [])))].map(
            (leaf) => {
              const l = lines[leaf];
              if (l?.kind !== "node") return null;
              return (
                <p key={leaf}>
                  {t("tm.stranded", { name: l.name })}{" "}
                  <button
                    type="button"
                    className="mini"
                    onClick={() => commit(withNode(now(), leaf, { value: null }), leaf)}
                  >
                    {t("tm.makeSection", { name: l.name })}
                  </button>
                </p>
              );
            },
          )}
        </div>
      )}

      <div
        className="mm-actions tm-tools"
        role="group"
        aria-label={t("tm.picked", { name: current?.node.name ?? "—" })}
      >
        <button
          type="button"
          className="mini"
          disabled={!current}
          onClick={() => {
            const made = addInside(now(), current!.index, t("tm.newPart"));
            commit(made.lines, made.at, "select");
          }}
        >
          {t("tm.addInside")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={!current}
          onClick={() => {
            const made = addAfter(now(), current!.index, t("tm.newPart"));
            commit(made.lines, made.at, "select");
          }}
        >
          {t("tm.addAfter")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={!current || !indentNode(lines, current.index)}
          onClick={() => move(indentNode(now(), current!.index))}
        >
          {t("tm.in")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={!current || !outdentNode(lines, current.index)}
          onClick={() => move(outdentNode(now(), current!.index))}
        >
          {t("tm.out")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={!current || !moveNode(lines, current.index, -1)}
          onClick={() => move(moveNode(now(), current!.index, -1))}
        >
          {t("tm.earlier")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={!current || !moveNode(lines, current.index, 1)}
          onClick={() => move(moveNode(now(), current!.index, 1))}
        >
          {t("tm.later")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={!current}
          onClick={() => commit(removeNode(now(), current!.index), null)}
        >
          {t("tm.delete")}
        </button>
      </div>
      {/* There with no row picked too: to come with the first would move the rows
          from under the pointer that is picking one. */}
      {classes.length > 0 && (
        <label className="tm-class">
          {t("tm.style")}
          <select
            disabled={!current}
            value={current?.node.cls ?? ""}
            onChange={(e) =>
              commit(withNode(now(), current!.index, { cls: e.target.value || null }))
            }
          >
            <option value="">{t("tm.noStyle")}</option>
            {[...new Set([...classes.map(({ def }) => def.name), current?.node.cls ?? ""])]
              .filter(Boolean)
              .map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
          </select>
        </label>
      )}
      <p className="tm-keys" id={keysId}>
        {t("tm.keys")}
      </p>

      <ul className="tm-outline" ref={list}>
        {rows.map((r, k) => {
          const n = r.node;
          const share = totalOf(r) > 0 ? r.total / totalOf(r) : 0;
          const section = n.value === null;
          const box = nodes.find(
            (b): b is TmBoxNode =>
              (b.type === "tmsection" || b.type === "tmleaf") && b.data.line === r.index,
          );
          const stranded = found.some((p) => p.kind === "stranded" && p.index === r.index);
          return (
            <li
              key={r.index}
              data-row={r.index}
              className={`tm-row${picked === r.index ? " picked" : ""}${section ? " section" : ""}${stranded ? " stranded" : ""}`}
              style={{ paddingInlineStart: `${r.depth * 16}px` }}
              onFocus={() => setPicked(r.index)}
            >
              {box && (
                <RowColour
                  name={n.name}
                  own={box.data.own}
                  // A leaf in no section has none until it is given one.
                  drawn={box.data.colour < 0 ? "#888888" : tmColour(box.data.colour, paint)}
                  onPick={(own, gesture) => updateNodeData(box.id, { own }, gesture)}
                />
              )}
              <input
                key={`n-${n.raw}`}
                className="tm-name"
                aria-label={t("tm.nameOf", { n: k + 1 })}
                aria-describedby={keysId}
                aria-keyshortcuts="Enter Alt+ArrowRight Alt+ArrowLeft Alt+ArrowUp Alt+ArrowDown"
                defaultValue={n.name}
                onKeyDown={(e) => onKey(e, r.index)}
                onBlur={(e) => {
                  const name = e.target.value.trim();
                  if (name && name !== n.name) leave(r.index, n.raw, { name });
                }}
              />
              {section && r.children.length > 0 ? (
                <span className="tm-total" title={t("tm.totalOf", { name: n.name })}>
                  {fmt(r.total)}
                </span>
              ) : (
                <input
                  key={`v-${n.raw}`}
                  className="tm-value"
                  inputMode="decimal"
                  aria-label={t("tm.valueOf", { n: k + 1 })}
                  placeholder={t("tm.noValue")}
                  defaultValue={n.value ?? ""}
                  onKeyDown={(e) => onKey(e, r.index)}
                  onBlur={(e) => {
                    const v = typedValue(e.target.value);
                    if (v === undefined) {
                      e.target.value = n.value === null ? "" : String(n.value);
                    } else if (v !== n.value) {
                      leave(r.index, n.raw, { value: v });
                    }
                  }}
                />
              )}
              <span className="tm-share">
                <span className="tm-bar" aria-hidden="true">
                  <span style={{ width: `${Math.round(share * 100)}%` }} />
                </span>
                {Math.round(share * 100)}%
              </span>
            </li>
          );
        })}
      </ul>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => {
            const made = addTop(now(), t("tm.newSection"), t("tm.newPart"));
            commit(made.lines, made.at, "select");
          }}
        >
          {t("tm.addSection")}
        </button>
      </div>

      <div className="tm-group-title">{t("tm.styles")}</div>
      <ul className="tm-styles">
        {classes.map(({ index, def }, k) => {
          const fill = fillOf(def.style);
          return (
            <li key={`${index}-${def.raw}`} className="tm-style">
              <input
                type="color"
                aria-label={t("tm.fillOf", { n: k + 1 })}
                value={fill && HEX.test(fill) ? fill : "#888888"}
                onChange={(e) =>
                  commit(
                    withClassDef(now(), index, { style: withFill(def.style, e.target.value) }),
                  )
                }
              />
              <input
                aria-label={t("tm.styleName", { n: k + 1 })}
                defaultValue={def.name}
                onBlur={(e) => {
                  const name = e.target.value.trim();
                  if (name === def.name) return;
                  if (!CLASS_NAME.test(name)) {
                    e.target.value = def.name;
                    return;
                  }
                  commit(withClassDef(now(), index, { name }));
                }}
              />
              <input
                aria-label={t("tm.styleText", { n: k + 1 })}
                defaultValue={def.style}
                onBlur={(e) => {
                  if (e.target.value.trim() !== def.style) {
                    commit(withClassDef(now(), index, { style: e.target.value }));
                  }
                }}
              />
              <button
                type="button"
                className="mini"
                aria-label={t("tm.deleteStyle", { n: k + 1 })}
                title={t("tm.deleteStyle", { n: k + 1 })}
                onClick={() => commit(removeClassDef(now(), index))}
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => {
            const base = now();
            const name = freshClass(base, t("tm.newStyle"));
            let next = addClassDef(base, name, "fill:#e45756");
            // The row picked takes it, if it has none: a style is made for something.
            if (current && !current.node.cls)
              next = withNode(next, current.index, { cls: name });
            commit(next);
          }}
        >
          {t("tm.addStyle")}
        </button>
      </div>
    </section>
  );
}
