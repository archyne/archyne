import { useGraphStore } from "../../store";
import { useT } from "../../i18n";
import { blockId, idProblem, readBlock, SHAPES, type BlockShape } from "../../model/block";
import {
  AS_SHAPE,
  columnsOf,
  moveItem,
  renameId,
  setItem,
  type BlockRef,
} from "../../model/kinds/block";
import type { AnyNode, FlowEdge } from "../../model/types";
import { NameField } from "../NameField";
import "./block.css";

const SHAPE_NAMES = Object.keys(SHAPES) as BlockShape[];
/** The block shape a flowchart shape on the canvas stands for. */
const AS_BLOCK = Object.fromEntries(
  Object.entries(AS_SHAPE).map(([block, shape]) => [shape, block]),
) as Record<string, BlockShape>;

/** The grid an item sits in: its parent group, or the diagram. */
const gridOf = (node: AnyNode) => node.parentId ?? null;

/**
 * A block, a group or a block arrow on the canvas, in the inspector: what
 * the grid editor shows for the one picked — label, id, shape, width, place
 * — each an edit of its line (see `kinds/block.ts`), and the block picked
 * again once read back.
 */
export function BlockNodeFields({ node }: { node: AnyNode }) {
  const t = useT();
  const code = useGraphStore((s) => s.code);
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const onNodesChange = useGraphStore((s) => s.onNodesChange);
  const blockApply = useGraphStore((s) => s.blockApply);
  const blockAdd = useGraphStore((s) => s.blockAdd);
  const ref = node.data.blk as BlockRef | undefined;
  if (!ref) return null;
  const label = String(node.data.label ?? "");
  const max = columnsOf(code, gridOf(node));
  const width = Number(node.data.span ?? 1);
  const back = ref.kind !== "group" && ref.kind !== "edge" ? moveItem(code, node.id, -1) : null;
  const on = ref.kind !== "group" && ref.kind !== "edge" ? moveItem(code, node.id, 1) : null;

  const labelField =
    ref.kind === "raw" ? (
      <p className="blc-note">{t("blc.arrowNote")}</p>
    ) : (
      <label>
        {t("blk.label")}
        <input
          key={`label-${label}`}
          defaultValue={label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v !== label && (v || ref.kind === "group"))
              updateNodeData(node.id, { label: v });
          }}
        />
      </label>
    );
  const idField = (ref.kind === "block" || (ref.kind === "group" && ref.id)) && (
    <NameField
      of={node.id}
      label={t("blk.id")}
      value={node.id}
      clean={blockId}
      give={(id) => {
        const problem = idProblem(readBlock(code), id);
        if (!problem) blockApply(renameId(code, node.id, id));
        return problem;
      }}
    />
  );
  const widthField = (
    <label>
      {t("blk.width")}
      <input
        key={`w-${width}-${node.id}`}
        type="number"
        min={1}
        max={max}
        defaultValue={width}
        onBlur={(e) => {
          const w = Math.round(Number(e.target.value));
          if (Number.isFinite(w) && w >= 1 && w !== width) {
            blockApply(setItem(code, node.id, { width: w }));
          }
        }}
      />
    </label>
  );

  if (ref.kind === "group") {
    const columns = String(node.data.columns ?? "");
    return (
      <>
        {labelField}
        {idField}
        <div className="blk-pair">
          <label>
            {t("blk.width")}
            <input
              key={`gw-${width}`}
              type="number"
              min={1}
              max={max}
              defaultValue={width}
              onBlur={(e) => {
                const w = Math.round(Number(e.target.value));
                if (Number.isFinite(w) && w >= 1 && w !== width) {
                  blockApply(setItem(code, node.id, { width: w }));
                }
              }}
            />
          </label>
          <label>
            {t("blk.columns")}
            <input
              key={`gc-${columns}`}
              inputMode="numeric"
              placeholder={t("blk.auto")}
              defaultValue={columns}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v !== columns && (v === "" || /^(\d+|auto)$/.test(v))) {
                  blockApply(setItem(code, node.id, { columns: v }));
                }
              }}
            />
          </label>
        </div>
        <div className="mm-actions">
          <button type="button" className="mini" onClick={() => blockAdd("block")}>
            {t("blk.addBlockInside")}
          </button>
          <button type="button" className="mini" onClick={() => blockAdd("space")}>
            {t("blk.addSpace")}
          </button>
          <button
            type="button"
            className="mini"
            onClick={() => onNodesChange([{ type: "remove", id: node.id }])}
          >
            {t("blk.deleteGroup")}
          </button>
        </div>
      </>
    );
  }

  const shape = AS_BLOCK[String(node.data.shape)] ?? "rect";
  return (
    <>
      {labelField}
      {ref.kind === "block" && (
        <div className="blk-pair">
          {idField}
          <label>
            {t("blk.shape")}
            <select
              value={shape}
              onChange={(e) =>
                blockApply(setItem(code, node.id, { shape: e.target.value as BlockShape }))
              }
            >
              {SHAPE_NAMES.map((s) => (
                <option key={s} value={s}>
                  {t(`blk.shape.${s}` as "blk.shape.rect")}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      {widthField}
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          disabled={!back}
          onClick={() => back && blockApply(back)}
        >
          {t("blk.earlier")}
        </button>
        <button
          type="button"
          className="mini"
          disabled={!on}
          onClick={() => on && blockApply(on)}
        >
          {t("blk.later")}
        </button>
        <button type="button" className="mini" onClick={() => blockAdd("block")}>
          {t("blc.addAfter")}
        </button>
        {ref.kind === "block" && (
          <button
            type="button"
            className="mini"
            onClick={() => onNodesChange([{ type: "remove", id: node.id }])}
          >
            {t("blk.delete")}
          </button>
        )}
      </div>
    </>
  );
}

/** A link between blocks, in the inspector: its label, and deleting it. */
export function BlockLinkFields({ edge }: { edge: FlowEdge }) {
  const t = useT();
  const updateEdgeData = useGraphStore((s) => s.updateEdgeData);
  const onEdgesChange = useGraphStore((s) => s.onEdgesChange);
  const label = edge.data?.label ?? "";
  return (
    <>
      <label>
        {t("blk.label")}
        <input
          key={`l-${label}`}
          defaultValue={label}
          onBlur={(e) => {
            const v = e.target.value.replace(/\n/g, " ").trim();
            if (v !== label) updateEdgeData(edge.id, { label: v });
          }}
        />
      </label>
      <div className="mm-actions">
        <button
          type="button"
          className="mini"
          onClick={() => onEdgesChange([{ type: "remove", id: edge.id }])}
        >
          {t("blc.deleteLink")}
        </button>
      </div>
    </>
  );
}
