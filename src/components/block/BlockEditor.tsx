import { useMemo, useState } from "react";
import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { NameField } from "../NameField";
import type { NameProblem } from "../../model/names";
import {
  addEdge,
  addGroup,
  addItem,
  blockId,
  blockIds,
  columnCount,
  containerOf,
  edges,
  freshId,
  idProblem,
  moveToken,
  readBlock,
  removeGroup,
  removeLine,
  removeToken,
  renameBlock,
  SHAPES,
  tree,
  withColumns,
  withEdge,
  withGroup,
  withToken,
  writeBlock,
  type BlockLine,
  type BlockShape,
  type Group,
  type Ref,
  type Token,
} from "../../model/block";
import "./block.css";

const SHAPE_NAMES = Object.keys(SHAPES) as BlockShape[];

/** Where a block with `id` is, in `lines`: for selecting what was just added. */
function refOf(lines: BlockLine[], id: string): Ref | null {
  for (let line = 0; line < lines.length; line++) {
    const l = lines[line];
    if (l.kind === "open" && l.id === id) return { line };
    if (l.kind === "items") {
      const token = l.tokens.findIndex((t) => t.kind === "block" && t.id === id);
      if (token >= 0) return { line, token };
    }
  }
  return null;
}

const same = (a: Ref | null, b: Ref) => a?.line === b.line && a?.token === b.token;

/**
 * A block diagram, edited as the grid it is: blocks in their columns, each
 * as wide as it spans, groups holding grids of their own. Pick a block — it
 * is a button, so Tab reaches it too — and its name, shape, width and place
 * are below; then the links between blocks. The diagram stays Mermaid's
 * drawing on the canvas.
 *
 * Every edit rewrites only the lines it touches (see `model/block.ts`) and
 * goes through `applyCode` like any other: one step of undo each.
 */
export function BlockEditor() {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const applyCode = useGraphStore((s) => s.applyCode);
  const lines = useMemo(() => readBlock(code), [code]);
  const root = useMemo(() => tree(lines), [lines]);
  const [picked, setPicked] = useState<Ref | null>(null);

  const commit = (next: BlockLine[], select?: Ref | null) => {
    if (select !== undefined) setPicked(select);
    void applyCode(writeBlock(next), { record: true });
  };
  const ids = blockIds(lines);
  const shapeName = (s: BlockShape | null) => t(`blk.shape.${s ?? "rect"}` as "blk.shape.rect");

  /** A new block at the end of a grid, picked so it can be named. */
  const addBlockTo = (open: number) => {
    const id = freshId(lines, t("blk.newBlock"));
    const next = addItem(lines, open, {
      kind: "block",
      id,
      shape: "rect",
      label: t("blk.newBlock"),
      width: 1,
    });
    commit(next, refOf(next, id));
  };

  const item = picked ? pickedItem(lines, root, picked) : null;
  const container = picked ? containerOf(lines, picked) : null;

  return (
    <section className="inspector block-editor">
      <div className="panel-title">{t("blk.heading")}</div>
      <label>
        {t("blk.columns")}
        <input
          key={`cols-${root.columns ?? ""}`}
          inputMode="numeric"
          placeholder={t("blk.auto")}
          defaultValue={root.columns ?? ""}
          onBlur={(e) => {
            const v = e.target.value.trim();
            if (v !== (root.columns ?? "") && (v === "" || /^(\d+|auto)$/.test(v))) {
              commit(withColumns(lines, -1, v));
            }
          }}
        />
      </label>

      <div className="blk-canvas" role="group" aria-label={t("blk.grid")}>
        <Grid
          group={root}
          picked={picked}
          onPick={setPicked}
          shapeName={shapeName}
          groupName={(g) => g.label ?? g.id ?? t("blk.group")}
        />
      </div>

      <div className="mm-actions">
        <button type="button" className="mini" onClick={() => addBlockTo(-1)}>
          {t("blk.addBlock")}
        </button>
        <button
          type="button"
          className="mini"
          onClick={() => commit(addItem(lines, -1, { kind: "space", width: 1 }))}
        >
          {t("blk.addSpace")}
        </button>
        <button
          type="button"
          className="mini"
          onClick={() => {
            const id = freshId(lines, t("blk.newGroup"));
            const inner = freshId([...lines, ...readBlock(`  ${id}`)], t("blk.newBlock"));
            const next = addGroup(lines, -1, id, t("blk.newGroup"), {
              kind: "block",
              id: inner,
              shape: "rect",
              label: t("blk.newBlock"),
              width: 1,
            });
            commit(next, refOf(next, id));
          }}
        >
          {t("blk.addGroup")}
        </button>
      </div>

      {item && picked && (
        <div className="blk-picked" aria-label={t("blk.selected")} role="group">
          <div className="blk-group-title">{t("blk.selected")}</div>
          {item.kind === "group" ? (
            <GroupFields
              key={`g-${picked.line}-${lines[picked.line].raw}`}
              group={item.group}
              max={container ? columnCount(container) : 12}
              onRename={(id) => {
                const problem = idProblem(lines, id);
                if (!problem) commit(renameBlock(lines, item.group.id ?? "", id), null);
                return problem;
              }}
              onChange={(patch) => commit(withGroup(lines, item.group.open, patch))}
              onAddBlock={() => addBlockTo(item.group.open)}
              onAddSpace={() =>
                commit(addItem(lines, item.group.open, { kind: "space", width: 1 }))
              }
              onDelete={() => commit(removeGroup(lines, item.group.open), null)}
            />
          ) : (
            <TokenFields
              key={`t-${picked.line}-${picked.token}-${lines[picked.line].raw}`}
              token={item.token}
              max={container ? columnCount(container) : 12}
              canMove={{
                back:
                  picked.token !== undefined &&
                  moveToken(lines, picked as { line: number; token: number }, -1) !== null,
                on:
                  picked.token !== undefined &&
                  moveToken(lines, picked as { line: number; token: number }, 1) !== null,
              }}
              onRename={(id) => {
                const problem = idProblem(lines, id);
                if (problem) return problem;
                const next = renameBlock(lines, (item.token as { id: string }).id, id);
                commit(next, refOf(next, id) ?? picked);
                return null;
              }}
              onChange={(patch) =>
                commit(withToken(lines, picked as { line: number; token: number }, patch))
              }
              onMove={(delta) => {
                const ref = picked as { line: number; token: number };
                const next = moveToken(lines, ref, delta);
                if (!next) return;
                // Where it went: the neighbour's old place.
                const box = containerOf(lines, ref)!;
                const k = box.children.findIndex((c) => same(ref, c.ref));
                commit(next, box.children[k + delta].ref);
              }}
              onDelete={() =>
                commit(removeToken(lines, picked as { line: number; token: number }), null)
              }
            />
          )}
        </div>
      )}

      <div className="blk-group-title">{t("blk.links")}</div>
      <ul className="blk-links">
        {edges(lines).map(({ index, edge }, k) => (
          <li key={`${index}-${edge.raw}`} className="blk-link">
            <select
              aria-label={t("blk.linkFrom", { n: k + 1 })}
              value={edge.from}
              onChange={(e) => commit(withEdge(lines, index, { from: e.target.value }))}
            >
              {[...new Set([...ids, edge.from])].map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
            <span aria-hidden="true">→</span>
            <select
              aria-label={t("blk.linkTo", { n: k + 1 })}
              value={edge.to}
              onChange={(e) => commit(withEdge(lines, index, { to: e.target.value }))}
            >
              {[...new Set([...ids, edge.to])].map((id) => (
                <option key={id} value={id}>
                  {id}
                </option>
              ))}
            </select>
            <input
              aria-label={t("blk.linkLabel", { n: k + 1 })}
              placeholder={t("blk.label")}
              defaultValue={edge.label}
              onBlur={(e) => {
                if (e.target.value.trim() !== edge.label) {
                  commit(withEdge(lines, index, { label: e.target.value.trim() }));
                }
              }}
            />
            <button
              type="button"
              className="mini"
              aria-label={t("blk.deleteLink", { n: k + 1 })}
              title={t("blk.deleteLink", { n: k + 1 })}
              onClick={() => commit(removeLine(lines, index))}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          disabled={ids.length < 2}
          onClick={() => {
            // From the picked block if there is one, to the next block written.
            const from =
              item?.kind === "token" && item.token.kind === "block" ? item.token.id : ids[0];
            const to = ids[(ids.indexOf(from) + 1) % ids.length];
            commit(addEdge(lines, from, to));
          }}
        >
          {t("blk.addLink")}
        </button>
      </div>
    </section>
  );
}

type Picked = { kind: "group"; group: Group } | { kind: "token"; token: Token };

function pickedItem(lines: BlockLine[], root: Group, ref: Ref): Picked | null {
  const box = containerOf(lines, ref);
  const child = (box ?? root).children.find((c) => same(ref, c.ref));
  if (!child) return null;
  return child.kind === "group"
    ? { kind: "group", group: child.group }
    : { kind: "token", token: child.token };
}

function Grid({
  group,
  picked,
  onPick,
  shapeName,
  groupName,
}: {
  group: Group;
  picked: Ref | null;
  onPick: (ref: Ref) => void;
  shapeName: (s: BlockShape | null) => string;
  groupName: (g: Group) => string;
}) {
  const t = useT();
  const cols = columnCount(group);
  return (
    <div
      className="blk-grid"
      style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
    >
      {group.children.map((c) => {
        const width = Math.min(cols, c.kind === "group" ? c.group.width : c.token.width);
        const style = { gridColumn: `span ${width}` };
        const on = same(picked, c.ref);
        if (c.kind === "group") {
          return (
            <div
              key={`g${c.ref.line}`}
              className={`blk-group${on ? " picked" : ""}`}
              style={style}
            >
              <button
                type="button"
                className="blk-group-name"
                aria-pressed={on}
                aria-label={t("blk.groupCell", { name: groupName(c.group), width })}
                onClick={() => onPick(c.ref)}
              >
                {groupName(c.group)}
              </button>
              <Grid
                group={c.group}
                picked={picked}
                onPick={onPick}
                shapeName={shapeName}
                groupName={groupName}
              />
            </div>
          );
        }
        const tok = c.token;
        const name =
          tok.kind === "block"
            ? (tok.label ?? tok.id)
            : tok.kind === "space"
              ? t("blk.space")
              : tok.text;
        return (
          <button
            key={`t${c.ref.line}-${c.ref.token}`}
            type="button"
            className={`blk-cell ${tok.kind}${tok.kind === "block" ? ` s-${tok.shape ?? "rect"}` : ""}${on ? " picked" : ""}`}
            style={style}
            aria-pressed={on}
            aria-label={
              tok.kind === "block"
                ? t("blk.blockCell", { name, shape: shapeName(tok.shape), width })
                : t("blk.otherCell", { name, width })
            }
            onClick={() => onPick(c.ref)}
          >
            <span>{tok.kind === "space" ? "" : name}</span>
          </button>
        );
      })}
    </div>
  );
}

function TokenFields({
  token,
  max,
  canMove,
  onRename,
  onChange,
  onMove,
  onDelete,
}: {
  token: Token;
  max: number;
  canMove: { back: boolean; on: boolean };
  onRename: (id: string) => NameProblem | null;
  onChange: (patch: Partial<{ label: string; shape: BlockShape; width: number }>) => void;
  onMove: (delta: -1 | 1) => void;
  onDelete: () => void;
}) {
  const t = useT();
  return (
    <>
      {token.kind === "block" && (
        <>
          <label>
            {t("blk.label")}
            <input
              defaultValue={token.label ?? token.id}
              onBlur={(e) => {
                if (
                  e.target.value.trim() &&
                  e.target.value.trim() !== (token.label ?? token.id)
                ) {
                  onChange({ label: e.target.value.trim() });
                }
              }}
            />
          </label>
          <div className="blk-pair">
            <NameField
              of=""
              label={t("blk.id")}
              value={token.id}
              clean={blockId}
              give={onRename}
            />
            <label>
              {t("blk.shape")}
              <select
                value={token.shape ?? "rect"}
                onChange={(e) => onChange({ shape: e.target.value as BlockShape })}
              >
                {SHAPE_NAMES.map((s) => (
                  <option key={s} value={s}>
                    {t(`blk.shape.${s}` as "blk.shape.rect")}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </>
      )}
      <label>
        {t("blk.width")}
        <input
          type="number"
          min={1}
          max={max}
          defaultValue={token.width}
          onBlur={(e) => {
            const w = Math.round(Number(e.target.value));
            if (Number.isFinite(w) && w >= 1 && w !== token.width) onChange({ width: w });
          }}
        />
      </label>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          disabled={!canMove.back}
          onClick={() => onMove(-1)}
        >
          {t("blk.earlier")}
        </button>
        <button type="button" className="mini" disabled={!canMove.on} onClick={() => onMove(1)}>
          {t("blk.later")}
        </button>
        <button type="button" className="mini" onClick={onDelete}>
          {t("blk.delete")}
        </button>
      </div>
    </>
  );
}

function GroupFields({
  group,
  max,
  onRename,
  onChange,
  onAddBlock,
  onAddSpace,
  onDelete,
}: {
  group: Group;
  max: number;
  onRename: (id: string) => NameProblem | null;
  onChange: (patch: Partial<{ label: string; width: number; columns: string }>) => void;
  onAddBlock: () => void;
  onAddSpace: () => void;
  onDelete: () => void;
}) {
  const t = useT();
  return (
    <>
      <label>
        {t("blk.label")}
        <input
          defaultValue={group.label ?? ""}
          disabled={!group.id}
          onBlur={(e) => {
            if (e.target.value.trim() !== (group.label ?? ""))
              onChange({ label: e.target.value });
          }}
        />
      </label>
      {group.id && (
        <NameField of="" label={t("blk.id")} value={group.id} clean={blockId} give={onRename} />
      )}
      <div className="blk-pair">
        <label>
          {t("blk.width")}
          <input
            type="number"
            min={1}
            max={max}
            defaultValue={group.width}
            onBlur={(e) => {
              const w = Math.round(Number(e.target.value));
              if (Number.isFinite(w) && w >= 1 && w !== group.width) onChange({ width: w });
            }}
          />
        </label>
        <label>
          {t("blk.columns")}
          <input
            inputMode="numeric"
            placeholder={t("blk.auto")}
            defaultValue={group.columns ?? ""}
            onBlur={(e) => {
              const v = e.target.value.trim();
              if (v !== (group.columns ?? "") && (v === "" || /^(\d+|auto)$/.test(v))) {
                onChange({ columns: v });
              }
            }}
          />
        </label>
      </div>
      <div className="mm-actions">
        <button type="button" className="mini" onClick={onAddBlock}>
          {t("blk.addBlockInside")}
        </button>
        <button type="button" className="mini" onClick={onAddSpace}>
          {t("blk.addSpace")}
        </button>
        <button type="button" className="mini" onClick={onDelete}>
          {t("blk.deleteGroup")}
        </button>
      </div>
    </>
  );
}
