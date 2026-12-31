import { iconFormOf, iconLook, isIconNode } from "../render/iconNode";
import { stepOf } from "../present/steps";
import { FamilyFields } from "./families/registry";
import { FAMILY_FORM, FAMILY_META } from "./families/catalogue";
import { isFamily } from "../model/families";
import { flowLike } from "../model/types";
import {
  alignableSelection,
  canGroup,
  groupableSelection,
  hasCustomSize,
  sizableSelection,
  minSize,
  formFamily,
  useGraphStore,
  type FormFamily,
  type AlignEdge,
} from "../store";
import { fitToContent } from "../contentSize";
import { useT, type MessageKey } from "../i18n";
import { ImportIcon } from "./ImportIcon";
import { IconField } from "./IconField";
import type { RouteStyle } from "../model/edgeStyle";
import { fontName } from "../model/fonts";
import { styleProps, type NodeLook } from "../model/nodeStyle";
import {
  freeLinkId,
  linkPaint,
  linkWeight,
  withLinkFlow,
  withLinkStep,
  withLinkStyle,
  type LinkFlow,
} from "../model/linkStyle";
import { edgeColors } from "../theme";
import { useIconPrefs } from "../iconPrefs";
import { labelToText, textToLabel } from "../model/label";
import { FormattedLabelField } from "./FormattedLabelField";
import { placedByHand } from "../model/diagram";
import { isLocked } from "../model/order";
import { InsertIcon, LabelProblems } from "./LabelTools";
import { useInsertIcon } from "./useInsertIcon";
import { COLOUR_PRESETS, SWATCHES } from "./swatches";
import { DiagramFont } from "./DiagramFont";
import { FontField } from "./FontField";
import { TitleFields, TitleText } from "./TitleFields";
import { MindmapFields } from "./mindmap/MindmapFields";
import { TimelineFields } from "./timeline/TimelineFields";
import { KanbanFields } from "./kanban/KanbanFields";
import { readableOn } from "../model/importShared";
import { InspectorResizer } from "./InspectorResizer";
import { useLayoutStore } from "../layoutStore";
import { lazy, Suspense, useId, type CSSProperties, type ReactNode } from "react";
import {
  C4_SHAPES,
  CLASS_MARKERS,
  ER_CARDS,
  ER_CARD_LABELS,
  IMG_SIZE,
  LABEL_SIZE,
  labelSize,
  REQ_RELATIONS,
  REQ_RISKS,
  REQ_TYPES,
  REQ_VERIFY,
  SEQ_OPS,
  SEQ_OP_LABELS,
  SHAPES,
  MORE_SHAPES,
  type AnyNode,
  type ArchDir,
  type ArrowType,
  type ClassMarker,
  type DiagramKind,
  type EdgeStroke,
  type EntityAttr,
  type ErCard,
  type FlowEdge,
  type FlowEdgeData,
  type ReqRelation,
  type SeqOp,
  type Shape,
} from "../model/types";

function parseAttrLine(line: string): EntityAttr | null {
  const commentMatch = line.match(/"([^"]*)"\s*$/);
  const comment = commentMatch?.[1] ?? "";
  const rest = commentMatch ? line.slice(0, commentMatch.index) : line;
  const tokens = rest
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean);
  if (tokens.length < 2) return null;
  const [type, name, ...keys] = tokens;
  return { type, name, keys: keys.map((k) => k.toUpperCase()), comment };
}

function attrToLine(a: EntityAttr): string {
  return [a.type, a.name, ...a.keys, a.comment ? `"${a.comment}"` : ""]
    .filter(Boolean)
    .join(" ");
}

/** Set or replace one `key:value` declaration in a style list. */
/**
 * The annotations typed into a class's field, one per word.
 *
 * Split on whitespace — it once split on the letter `s` (`/s+/`, the backslash
 * lost), so `interfaceBlock` came back as `interface` and `Block`. Brackets a
 * user types out of habit are taken off: the serializer writes `<<…>>` itself,
 * and `<<block>>` would otherwise be written back as `<<<<block>>>>`.
 */
function parseAnnotations(text: string): string[] {
  return text
    .split(/\s+/)
    .map((a) => a.replace(/^(<<|«)+|(>>|»)+$/g, ""))
    .filter(Boolean);
}

function withStyle(styles: string[] | undefined, key: string, value: string): string[] {
  const rest = (styles ?? []).filter((s) => !s.trim().startsWith(`${key}:`));
  return [...rest, `${key}:${value}`];
}

/** The same list with the declarations for `keys` dropped entirely. */
function withoutStyles(styles: string[] | undefined, keys: string[]): string[] {
  return (styles ?? []).filter((s) => !keys.some((k) => s.trim().startsWith(`${k}:`)));
}

/** Whether a declaration is present and says exactly `none`. */
function isNone(styles: string[] | undefined, key: string): boolean {
  const d = (styles ?? []).find((s) => s.trim().startsWith(`${key}:`));
  return d?.slice(d.indexOf(":") + 1).trim() === "none";
}

function styleValue(styles: string[] | undefined, key: string, fallback: string): string {
  const d = (styles ?? []).find((s) => s.trim().startsWith(`${key}:`));
  const v = d?.slice(d.indexOf(":") + 1).trim();
  return v && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback;
}

/** A node mermaid's `style <id> …` statement reaches. */
type Styled = AnyNode & { data: { styles?: string[] } };

/**
 * Whether the inspector offers this node colours: the families StyleRow is
 * shown for one node at a time, so a selection is offered exactly what each
 * of its nodes would be.
 */
function isStyled(n: AnyNode, kind: DiagramKind): n is Styled {
  return (
    n.type === "shape" ||
    n.type === "state" ||
    n.type === "entity" ||
    n.type === "class" ||
    n.type === "requirement" ||
    // A flowchart subgraph takes a `style` statement as a node does; the
    // other families' containers have none to write.
    (n.type === "group" && flowLike(kind))
  );
}

/**
 * Fill, border, text colour and type size — the `style <id> …` statement,
 * as controls.
 *
 * One component rather than one per family: mermaid takes the same statement
 * in a flowchart, a state diagram, a class diagram and an ER diagram, and a
 * colour picker that means the same thing in four places should be the same
 * colour picker. `architecture-beta` has no `style` statement at all, so a
 * service is simply not offered one.
 *
 * It takes several nodes as readily as one, so that colouring a selection
 * is these same controls rather than a second set to drift from them. Where
 * the nodes disagree the swatch is striped and says so, rather than showing
 * the first node's colour as though it were everyone's.
 */
function StyleRow({
  nodes,
  sized = true,
}: {
  nodes: Styled[];
  /** Whether its type size is offered: a container's title has none to set. */
  sized?: boolean;
}) {
  const t = useT();
  const updateNodesData = useGraphStore((s) => s.updateNodesData);
  // Dragging through a picker sends a change per pointer move; sent as one
  // gesture they are one step of undo, not a step for every colour crossed.
  const restyle = (change: (styles: string[] | undefined) => string[], burst?: string) =>
    updateNodesData(
      nodes.map((n) => [n.id, { styles: change(n.data.styles) }]),
      burst ? { burst } : undefined,
    );
  const set = (key: string, value: string) =>
    restyle((styles) => withStyle(styles, key, value), key);
  const swatches = useId();

  const shared = (key: string, fallback: string) => {
    const values = nodes.map((n) => styleValue(n.data.styles, key, fallback));
    return { value: values[0], mixed: values.some((v) => v !== values[0]) };
  };
  const colour = (key: string, label: string, fallback: string) => {
    const { value, mixed } = shared(key, fallback);
    return (
      <label>
        {label}
        {/* Read with the name, so a screen reader hears it as the stripes
            are seen: before the value, not instead of it. */}
        {mixed && <span className="visually-hidden">{t("insp.mixed")}</span>}
        <input
          type="color"
          list={swatches}
          className={mixed ? "mixed" : undefined}
          title={mixed ? t("insp.mixed") : undefined}
          value={value}
          onChange={(e) => set(key, e.target.value)}
        />
      </label>
    );
  };
  // A group's title has no type size of its own, so only the rest are asked.
  const lettered = nodes.filter((n) => n.type !== "group");
  const sizes = lettered.map((n) => labelSize(n.data.styles));
  const size = sizes.every((v) => v === sizes[0]) ? sizes[0] : undefined;
  const faces = lettered.map((n) => {
    const stack = styleProps(n.data.styles ?? []).fontFamily;
    return stack && fontName(stack);
  });

  return (
    <>
      <div className="colour-presets" role="group" aria-label={t("insp.presets")}>
        {COLOUR_PRESETS.map(({ fill, stroke }) => (
          <button
            key={fill}
            type="button"
            className="colour-preset"
            style={{ background: fill, borderColor: stroke }}
            aria-label={t("insp.preset", { fill, stroke })}
            title={`${fill} / ${stroke}`}
            onClick={() => {
              const color = readableOn(fill);
              restyle((styles) =>
                withStyle(
                  withStyle(withStyle(styles, "fill", fill), "stroke", stroke),
                  "color",
                  color ?? "#111111",
                ),
              );
            }}
          />
        ))}
      </div>
      <datalist id={swatches}>
        {SWATCHES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <div className="color-row">
        {colour("fill", t("insp.fill"), "#232a3a")}
        {colour("stroke", t("insp.border"), "#5b8def")}
        {colour("color", t("insp.text"), "#e6e9f0")}
        {/* `font-size` is a label style in mermaid's own reckoning, so a
          number here is a number every reader of the file draws with.
          Back at the default it is removed rather than written out:
          12px spelled explicitly on every node is 12px nobody chose. */}
        {sized && lettered.length > 0 && (
          <label className="type-size">
            {t("insp.fontSize")}
            <input
              type="number"
              min={6}
              max={96}
              step={1}
              // Empty when the nodes disagree: any one number would be a lie.
              value={size ?? ""}
              placeholder={size === undefined ? "–" : undefined}
              title={size === undefined ? t("insp.mixed") : undefined}
              onChange={(e) => {
                const px = Number(e.target.value);
                if (!e.target.value || !Number.isFinite(px) || px <= 0) return;
                updateNodesData(
                  lettered.map((n) => [
                    n.id,
                    {
                      styles:
                        px === LABEL_SIZE
                          ? withoutStyles(n.data.styles, ["font-size"])
                          : withStyle(n.data.styles, "font-size", `${px}px`),
                    },
                  ]),
                );
              }}
            />
          </label>
        )}
        {nodes.some((n) => (n.data.styles?.length ?? 0) > 0) && (
          <button className="mini" onClick={() => restyle(() => [])}>
            {t("insp.reset")}
          </button>
        )}
      </div>
      {sized && lettered.length > 0 && (
        <FontField
          value={faces[0]}
          mixed={faces.some((f) => f !== faces[0])}
          plain={t("insp.fontDiagram")}
          // Mermaid takes the spaces out of an entity's or a requirement's: a
          // name on the list is known without them, and another would be lost.
          others={!lettered.some((n) => n.type === "entity" || n.type === "requirement")}
          onChange={(name) =>
            updateNodesData(
              lettered.map((n) => [
                n.id,
                {
                  styles: name
                    ? withStyle(n.data.styles, "font-family", name)
                    : withoutStyles(n.data.styles, ["font-family"]),
                },
              ]),
            )
          }
        />
      )}
    </>
  );
}

/** A group's title: one line, and in a flowchart it can hold icons. */
function TitleField({
  label,
  icons,
  onChange,
}: {
  label: string;
  icons: boolean;
  onChange: (label: string) => void;
}) {
  const t = useT();
  const icon = useInsertIcon(label, onChange);
  return (
    <>
      <label>
        {t("insp.label")}
        <input
          id="inspector-label"
          value={label}
          onSelect={icon.onSelect}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      {icons && (
        <>
          <LabelProblems label={label} onFix={onChange} />
          <InsertIcon onPick={icon.insert} />
        </>
      )}
    </>
  );
}

function NodeFields({ node }: { node: AnyNode }) {
  const t = useT();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const setNodeStyle = useGraphStore((s) => s.setNodeStyle);
  const kind = useGraphStore((s) => s.kind);
  switch (node.type) {
    case "shape":
      return (
        <>
          {/* A textarea rather than a field: a flowchart label may be more
              than one line, and markup standing where a line break belongs
              is not something to type into a form. Enter makes a line here
              — there is nothing for it to submit — where the editor on the
              canvas needs Shift+Enter, Enter there being how a rename ends.
              A picture's caption is written in `@{ label: … }`, which takes
              no markdown string, so it is a plain field. */}
          {node.data.img || node.data.icon ? (
            <label>
              {t("insp.label")}
              <textarea
                id="inspector-label"
                className="label-field"
                rows={labelToText(node.data.label).split("\n").length}
                value={labelToText(node.data.label)}
                onChange={(e) =>
                  updateNodeData(node.id, { label: textToLabel(e.target.value) })
                }
                onBlur={(e) => {
                  const next = textToLabel(e.target.value.trim());
                  if (next !== node.data.label) updateNodeData(node.id, { label: next });
                }}
              />
            </label>
          ) : (
            <FormattedLabelField
              label={node.data.label}
              markdown={Boolean(node.data.markdown)}
              multiline
              onChange={(patch) => updateNodeData(node.id, patch)}
            />
          )}
          {/* An icon stands on a plate, or on nothing: it has no other shape. */}
          {!isIconNode(node.data) && (
            <label>
              {t("insp.shape")}
              <select
                value={node.data.shape}
                onChange={(e) => updateNodeData(node.id, { shape: e.target.value as Shape })}
              >
                {/* An agent flow takes few of them, and Mermaid draws a box for
                  the rest: only the one the node already has. */}
                {[
                  ...SHAPES,
                  ...MORE_SHAPES.filter((s) => kind !== "agentflow" || s === node.data.shape),
                ].map((s) => (
                  <option key={s} value={s}>
                    {t(`shape.${s}`)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <StyleRow nodes={[node]} />
          <label>
            CSS classes (classDef names, space-separated)
            <input
              defaultValue={(node.data.classes ?? []).join(" ")}
              onBlur={(e) =>
                updateNodeData(node.id, {
                  classes: e.target.value.split(/\s+/).filter(Boolean),
                })
              }
            />
          </label>
          {isIconNode(node.data) ? <NodeIcon node={node} /> : <NodeImage node={node} />}
          <NodeSize node={node} />
        </>
      );
    case "state":
      return node.data.stateType === "normal" ? (
        <>
          <label>
            {t("insp.label")}
            <input
              value={node.data.label}
              onChange={(e) => updateNodeData(node.id, { label: e.target.value })}
            />
          </label>
          <LabelProblems
            label={node.data.label}
            onFix={(label) => updateNodeData(node.id, { label })}
          />
          <StyleRow nodes={[node]} />
          <NodeSize node={node} />
        </>
      ) : (
        <div className="inspector-empty">
          {t("insp.pseudoState", { type: node.data.stateType })}
        </div>
      );
    case "entity":
      return (
        <>
          <label>
            {t("insp.name")}
            <input
              id="inspector-label"
              value={node.data.label}
              onChange={(e) => updateNodeData(node.id, { label: e.target.value })}
            />
          </label>
          <label>
            {t("insp.attributes")} <code>type name PK &quot;comment&quot;</code>
            <textarea
              rows={Math.max(3, node.data.attributes.length + 1)}
              defaultValue={node.data.attributes.map(attrToLine).join("\n")}
              onBlur={(e) =>
                updateNodeData(node.id, {
                  attributes: e.target.value
                    .split("\n")
                    .map(parseAttrLine)
                    .filter((a): a is EntityAttr => a !== null),
                })
              }
            />
          </label>
          <StyleRow nodes={[node]} />
          <NodeSize node={node} />
        </>
      );
    case "service":
      return (
        <>
          <label>
            {t("insp.label")}
            <input
              id="inspector-label"
              value={node.data.label}
              onChange={(e) => updateNodeData(node.id, { label: e.target.value })}
            />
          </label>
          <label>
            {t("insp.icon")}
            <input
              // Re-mounted when the icon changes, so a pick from the picker
              // shows here too: the field is uncontrolled on purpose, to
              // leave half-typed references alone until the blur.
              key={`ni-${node.id}-${node.data.icon ?? ""}`}
              defaultValue={node.data.icon}
              onBlur={(e) => {
                const icon = e.target.value.trim();
                if (icon) useIconPrefs.getState().recordRecent(icon);
                updateNodeData(node.id, { icon });
              }}
            />
          </label>
          <div className="icon-actions">
            <IconField
              value={node.data.icon}
              onChange={(icon) => updateNodeData(node.id, { icon })}
            />
            <ImportIcon nodeId={node.id} />
          </div>
          <label>
            {t("insp.look")}
            <select
              value={node.data.style?.look ?? "boxed"}
              onChange={(e) => setNodeStyle(node.id, { look: e.target.value as NodeLook })}
            >
              <option value="boxed">{t("insp.lookBoxed")}</option>
              <option value="icon">{t("insp.lookIcon")}</option>
            </select>
          </label>
          <NodeSize node={node} />
        </>
      );
    case "junction":
      return <div className="inspector-empty">{t("insp.junction")}</div>;
    case "note":
      return (
        <>
          <label>
            {t("insp.text")}
            <textarea
              id="inspector-label"
              key={node.id}
              rows={3}
              defaultValue={node.data.text}
              onBlur={(e) => updateNodeData(node.id, { text: e.target.value })}
            />
          </label>
          <label>
            Attached to (class name, optional)
            <input
              key={`t-${node.id}`}
              defaultValue={node.data.target ?? ""}
              onBlur={(e) =>
                updateNodeData(node.id, { target: e.target.value.trim() || undefined })
              }
            />
          </label>
          <NodeSize node={node} />
        </>
      );
    case "c4":
      return (
        <>
          <label>
            {t("insp.label")}
            <input
              id="inspector-label"
              value={node.data.label}
              onChange={(e) => updateNodeData(node.id, { label: e.target.value })}
            />
          </label>
          <label>
            {t("insp.elementType")}
            <select
              value={node.data.c4Shape}
              onChange={(e) => updateNodeData(node.id, { c4Shape: e.target.value })}
            >
              {C4_SHAPES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("insp.description")}
            <textarea
              rows={2}
              defaultValue={node.data.descr}
              onBlur={(e) => updateNodeData(node.id, { descr: e.target.value.trim() })}
            />
          </label>
          <NodeSize node={node} />
        </>
      );
    case "participant":
      return (
        <>
          <label>
            {t("insp.name")}
            <input
              id="inspector-label"
              value={node.data.label}
              onChange={(e) => updateNodeData(node.id, { label: e.target.value })}
            />
          </label>
          <label>
            {t("insp.kind")}
            <select
              value={node.data.ptype}
              onChange={(e) => updateNodeData(node.id, { ptype: e.target.value })}
            >
              <option value="participant">{t("insp.participantBox")}</option>
              <option value="actor">{t("insp.actorPerson")}</option>
            </select>
          </label>
        </>
      );
    case "class":
      return (
        <>
          <label>
            {t("insp.name")}
            <input
              id="inspector-label"
              value={node.data.label}
              onChange={(e) => updateNodeData(node.id, { label: e.target.value })}
            />
          </label>
          <label>
            Fields — one per line: <code>+int age</code>
            <textarea
              rows={Math.max(2, node.data.members.length + 1)}
              defaultValue={node.data.members.join("\n")}
              onBlur={(e) =>
                updateNodeData(node.id, {
                  members: e.target.value
                    .split("\n")
                    .map((l) => l.trim())
                    .filter(Boolean),
                })
              }
            />
          </label>
          <label>
            {t("insp.annotations")} <code>interface</code> {t("insp.annotationsHint")}
            <input
              defaultValue={(node.data.annotations ?? []).join(" ")}
              onBlur={(e) =>
                updateNodeData(node.id, {
                  annotations: parseAnnotations(e.target.value),
                })
              }
            />
          </label>
          <label>
            Generic parameter — e.g. <code>T</code>
            <input
              defaultValue={node.data.generic ?? ""}
              onBlur={(e) =>
                updateNodeData(node.id, { generic: e.target.value.trim() || undefined })
              }
            />
          </label>
          <label>
            Methods — one per line: <code>+run() void</code>
            <textarea
              rows={Math.max(2, node.data.methods.length + 1)}
              defaultValue={node.data.methods.join("\n")}
              onBlur={(e) =>
                updateNodeData(node.id, {
                  methods: e.target.value
                    .split("\n")
                    .map((l) => l.trim())
                    .filter(Boolean),
                })
              }
            />
          </label>
          <StyleRow nodes={[node]} />
          <NodeSize node={node} />
        </>
      );
    case "mindmap":
      return <MindmapFields node={node} />;
    case "tlperiod":
    case "tlsection":
    case "tltitle":
      return <TimelineFields node={node} />;
    case "iknode":
      return (
        <Suspense fallback={null}>
          <IkNodeFieldsLazy node={node} />
        </Suspense>
      );
    case "emframe":
      return (
        <Suspense fallback={null}>
          <EmFrameFieldsLazy node={node} />
        </Suspense>
      );
    case "ucactor":
    case "uccase":
      return (
        <Suspense fallback={null}>
          <UsecaseNodeFieldsLazy node={node} />
        </Suspense>
      );
    case "gtcommit":
      return (
        <Suspense fallback={null}>
          <GitCommitFieldsLazy node={node} />
        </Suspense>
      );
    case "gtbranch":
      return (
        <Suspense fallback={null}>
          <GitBranchFieldsLazy node={node} />
        </Suspense>
      );
    case "sknode":
      return (
        <Suspense fallback={null}>
          <SankeyNodeFieldsLazy node={node} />
        </Suspense>
      );
    case "kbcard":
    case "kbcolumn":
      return <KanbanFields node={node} />;
    case "requirement": {
      const d = node.data;
      const element = d.reqType === "element";
      /** A free-text field, committed on leaving it; empty means absent. */
      const field = (key: "reqId" | "text" | "elementType" | "docRef", label: string) => (
        <label>
          {label}
          <input
            key={`${key}-${node.id}`}
            defaultValue={d[key] ?? ""}
            onBlur={(e) =>
              updateNodeData(node.id, { [key]: e.target.value.trim() || undefined })
            }
          />
        </label>
      );
      return (
        <>
          <label>
            {t("insp.name")}
            <input
              id="inspector-label"
              // Uncontrolled and committed on blur: the name is the identity,
              // and renaming it renames every relationship that points at it,
              // so it changes once, not on every keystroke.
              key={`name-${node.id}`}
              defaultValue={d.label}
              onBlur={(e) => {
                updateNodeData(node.id, { label: e.target.value });
                // A refused rename — empty, or a name already taken — leaves
                // the node as it was, and with it this field's key, so the
                // field would keep showing the name that was not taken. A
                // rename that went through changes the id and remounts it.
                const kept = useGraphStore.getState().nodes.find((n) => n.id === node.id);
                if (kept) e.target.value = String(kept.data.label);
              }}
            />
          </label>
          <label>
            {t("insp.kind")}
            <select
              value={d.reqType}
              onChange={(e) => updateNodeData(node.id, { reqType: e.target.value })}
            >
              {REQ_TYPES.map((r) => (
                <option key={r} value={r}>
                  {t(`req.${r}`)}
                </option>
              ))}
            </select>
          </label>
          {element ? (
            <>
              {field("elementType", t("insp.elementType"))}
              {field("docRef", t("insp.docRef"))}
            </>
          ) : (
            <>
              {field("reqId", t("insp.reqId"))}
              <label>
                {t("insp.text")}
                <textarea
                  key={`text-${node.id}`}
                  rows={3}
                  defaultValue={d.text ?? ""}
                  onBlur={(e) =>
                    updateNodeData(node.id, {
                      text: e.target.value.replace(/\s*\n\s*/g, " ").trim() || undefined,
                    })
                  }
                />
              </label>
              <label>
                {t("insp.risk")}
                <select
                  value={d.risk ?? ""}
                  onChange={(e) =>
                    updateNodeData(node.id, { risk: e.target.value || undefined })
                  }
                >
                  <option value="">{t("insp.reqUnset")}</option>
                  {REQ_RISKS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("insp.verifyMethod")}
                <select
                  value={d.verifyMethod ?? ""}
                  onChange={(e) =>
                    updateNodeData(node.id, { verifyMethod: e.target.value || undefined })
                  }
                >
                  <option value="">{t("insp.reqUnset")}</option>
                  {REQ_VERIFY.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          <StyleRow nodes={[node]} />
          <NodeSize node={node} />
        </>
      );
    }
    case "group":
      return (
        <>
          <TitleField
            // The caret of one group is not the caret of the next.
            key={node.id}
            label={String(node.data.label)}
            // Only where Mermaid reads a title's icons.
            icons={flowLike(kind)}
            onChange={(label) => updateNodeData(node.id, { label })}
          />
          {/* A container may carry an icon exactly as a service does — it is
              in mermaid's syntax already — and the field was simply missing
              here, so the only way to set one was to type it in the source. */}
          <label>
            {t("insp.icon")}
            <input
              key={`gi-${node.id}-${node.data.icon ?? ""}`}
              defaultValue={node.data.icon ?? ""}
              onBlur={(e) => {
                const icon = e.target.value.trim();
                if (icon) useIconPrefs.getState().recordRecent(icon);
                updateNodeData(node.id, { icon });
              }}
            />
          </label>
          <div className="icon-actions">
            <IconField
              value={node.data.icon}
              onChange={(icon) => updateNodeData(node.id, { icon })}
            />
            <ImportIcon nodeId={node.id} />
          </div>
          <label>
            {t("insp.look")}
            <select
              value={node.data.style?.look ?? "boxed"}
              onChange={(e) => setNodeStyle(node.id, { look: e.target.value as NodeLook })}
            >
              <option value="boxed">{t("insp.lookDashed")}</option>
              <option value="solid">{t("insp.lookSolid")}</option>
              <option value="plain">{t("insp.lookPlain")}</option>
            </select>
          </label>
          {isStyled(node, kind) && <StyleRow nodes={[node]} sized={false} />}
          <NodeSize node={node} />
        </>
      );
    default:
      // Every member of the union is handled above — TypeScript narrows
      // `node` to `never` here — so this only guards a kind added later
      // without a branch, and does it by showing nothing rather than by
      // reading fields that may not exist.
      return null;
  }
}

/** The two declarations that take mermaid's frame off a picture. */
function withoutFrame(styles: string[] | undefined): string[] {
  return withStyle(withStyle(styles, "fill", "none"), "stroke", "none");
}

/**
 * A picture on a flowchart node, as a URL.
 *
 * This is the one icon form that survives leaving Archyne: every other kind
 * names a pack the reader must already have, and the official Mermaid Live
 * Editor registers none — so `logos:aws` draws a "?" there while this draws
 * the logo. Hence the picker writes a URL here rather than a name, and the
 * hint says what the trade is.
 */
function NodeImage({ node }: { node: AnyNode & { type: "shape" } }) {
  const t = useT();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const { img, imgPos, imgWidth, styles } = node.data;
  const frameless = isNone(styles, "fill") && isNone(styles, "stroke");

  /**
   * An icon is a picture, not a box with a picture in it, so taking one on
   * takes the frame off and taking it away puts the frame back.
   *
   * Only on the change, never on every edit: a frame switched back on by
   * hand must survive the next thing done to the node. And written as real
   * `fill:none,stroke:none` rather than a private flag, so the file says the
   * same thing to mermaid as it does to us — mermaid draws its frame tight
   * around the picture from exactly these two values.
   */
  const setPicture = (url: string | undefined) => {
    const patch: Record<string, unknown> = { img: url };
    if (url && !img) patch.styles = withoutFrame(styles);
    if (!url && frameless) patch.styles = withoutStyles(styles, ["fill", "stroke"]);
    updateNodeData(node.id, patch);
  };

  return (
    <>
      <label>
        {t("insp.image")}
        <input
          key={`img-${node.id}-${img ?? ""}`}
          defaultValue={img ?? ""}
          placeholder="https://api.iconify.design/logos/aws.svg"
          onBlur={(e) => setPicture(e.target.value.trim() || undefined)}
        />
      </label>
      <div className="size-row">
        <IconField value={img} asImage onChange={(url) => setPicture(url || undefined)} />
        {img && (
          <>
            <label>
              {t("insp.imagePos")}
              <select
                value={imgPos ?? "b"}
                onChange={(e) =>
                  updateNodeData(node.id, { imgPos: e.target.value as "t" | "b" })
                }
              >
                <option value="b">{t("insp.imagePosBelow")}</option>
                <option value="t">{t("insp.imagePosAbove")}</option>
              </select>
            </label>
            <label>
              {t("insp.imageSize")}
              <input
                type="number"
                min={8}
                max={400}
                value={imgWidth ?? IMG_SIZE}
                onChange={(e) => {
                  const size = Number(e.target.value);
                  if (!Number.isFinite(size) || size <= 0) return;
                  // One number: an icon is square in every set worth using,
                  // and two fields to keep in step is two chances to skew it.
                  updateNodeData(node.id, { imgWidth: size, imgHeight: size });
                }}
              />
            </label>
          </>
        )}
      </div>
      {img && (
        <>
          {/* The same question a service is asked, in the same words: a box
              with the icon in it, or the icon alone. What the file gets
              differs — `fill:none,stroke:none` here, `look` in the graph
              comment there — because `architecture-beta` has no `style`
              statement to write. The choice is the user's either way, and
              it should not read as two different choices. */}
          <label>
            {t("insp.look")}
            <select
              value={frameless ? "icon" : "boxed"}
              onChange={(e) =>
                updateNodeData(node.id, {
                  styles:
                    e.target.value === "icon"
                      ? withoutFrame(styles)
                      : withoutStyles(styles, ["fill", "stroke"]),
                })
              }
            >
              <option value="boxed">{t("insp.lookBoxed")}</option>
              <option value="icon">{t("insp.lookIcon")}</option>
            </select>
          </label>
          <p className="field-hint">{t("insp.imageHint")}</p>
        </>
      )}
    </>
  );
}

/** The icon a flowchart node is, by the name it has in a set: `icon: "logos:aws"`. */
function NodeIcon({ node }: { node: AnyNode & { type: "shape" } }) {
  const t = useT();
  const updateNodeData = useGraphStore((s) => s.updateNodeData);
  const { icon, imgPos } = node.data;
  const form = iconFormOf(node.data);
  // Without one the node is a box again, and nothing is left of what it was.
  const setIcon = (name: string) =>
    updateNodeData(
      node.id,
      name
        ? { icon: name }
        : {
            icon: undefined,
            iconForm: undefined,
            imgPos: undefined,
            imgWidth: undefined,
            imgHeight: undefined,
          },
    );
  return (
    <>
      <label>
        {t("insp.icon")}
        <input
          key={`si-${node.id}-${icon ?? ""}`}
          defaultValue={icon}
          onBlur={(e) => {
            const name = e.target.value.trim();
            if (name !== icon) setIcon(name);
          }}
        />
      </label>
      <div className="size-row">
        <IconField value={icon} onChange={setIcon} />
        <label>
          {t("insp.imagePos")}
          <select
            value={imgPos ?? "b"}
            onChange={(e) => updateNodeData(node.id, { imgPos: e.target.value as "t" | "b" })}
          >
            <option value="b">{t("insp.imagePosBelow")}</option>
            <option value="t">{t("insp.imagePosAbove")}</option>
          </select>
        </label>
        <label>
          {t("insp.imageSize")}
          <input
            type="number"
            min={8}
            max={400}
            value={iconLook(node.data).icon}
            onChange={(e) => {
              const size = Number(e.target.value);
              if (!Number.isFinite(size) || size <= 0) return;
              updateNodeData(node.id, { imgWidth: size, imgHeight: size });
            }}
          />
        </label>
      </div>
      <label>
        {t("insp.look")}
        <select
          value={form ? "boxed" : "icon"}
          onChange={(e) =>
            updateNodeData(node.id, {
              iconForm: e.target.value === "icon" ? undefined : "square",
            })
          }
        >
          <option value="boxed">{t("insp.lookBoxed")}</option>
          <option value="icon">{t("insp.lookIcon")}</option>
        </select>
      </label>
      <p className="field-hint">{t("insp.imageHint")}</p>
    </>
  );
}

/**
 * Width and height in numbers, for the nodes that can take one.
 *
 * The resize handles are a dragging gesture, and WCAG 2.5.7 asks for the
 * same functionality without one. Typing a size is also the only way to make
 * two boxes exactly equal, which dragging never quite manages.
 */
/** Whether the node is held where it is, for the families where a node is put by hand. */
function NodeLock({ node }: { node: AnyNode }) {
  const t = useT();
  const kind = useGraphStore((s) => s.kind);
  const lockSelection = useGraphStore((s) => s.lockSelection);
  if (!placedByHand(kind)) return null;
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={isLocked(node)}
        onChange={(e) => lockSelection(e.target.checked)}
      />
      {t("insp.locked")}
    </label>
  );
}

function NodeSize({ node }: { node: AnyNode }) {
  const t = useT();
  const resizeNode = useGraphStore((s) => s.resizeNode);
  const resetNodeSize = useGraphStore((s) => s.resetNodeSize);
  const min = minSize(node);
  const width = Math.round(Number(node.style?.width ?? node.measured?.width ?? min.width));
  const height = Math.round(Number(node.style?.height ?? node.measured?.height ?? min.height));

  /**
   * Raised to fit, against a measurement taken now: typing a size must stop
   * where dragging a handle stops, or the two controls for one property
   * disagree — and the label may have grown since the panel opened.
   */
  const apply = (w: number, h: number) => {
    const fit = fitToContent(node.id, { width: w, height: h }, min);
    resizeNode(node.id, fit.width, fit.height);
  };

  return (
    <div className="size-row">
      <label>
        {t("insp.width")}
        <input
          type="number"
          min={min.width}
          step={10}
          value={width}
          onChange={(e) => apply(Number(e.target.value), height)}
        />
      </label>
      <label>
        {t("insp.height")}
        <input
          type="number"
          min={min.height}
          step={10}
          value={height}
          onChange={(e) => apply(width, Number(e.target.value))}
        />
      </label>
      {hasCustomSize(node) && (
        <button className="mini" onClick={() => resetNodeSize(node.id)}>
          {t("insp.autoSize")}
        </button>
      )}
    </div>
  );
}

/**
 * What a flowchart's `linkStyle` and `e1@{ animation: … }` say, as controls:
 * the link's colour, its label's, its width, and whether it moves. Each shows
 * what is drawn, wherever that was said, and changes only this link.
 */
function LinkStyleRow({ edge, data }: { edge: FlowEdge; data: FlowEdgeData }) {
  const t = useT();
  const updateEdgeData = useGraphStore((s) => s.updateEdgeData);
  const classDefs = useGraphStore((s) => s.classDefs);
  const swatches = useId();
  const paint = linkPaint(data, classDefs);
  const set = (key: string, value: string | null) =>
    updateEdgeData(edge.id, { link: withLinkStyle(data.link, key, value) }, { burst: key });
  const picker = (key: string, label: string, value: string | undefined, fallback: string) => (
    <label>
      {label}
      <input
        type="color"
        list={swatches}
        value={value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback}
        onChange={(e) => set(key, e.target.value)}
      />
    </label>
  );
  const pal = edgeColors();

  return (
    <>
      <datalist id={swatches}>
        {SWATCHES.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <div className="color-row">
        {picker("stroke", t("insp.lineColour"), paint.stroke, pal.stroke)}
        {picker("color", t("insp.text"), paint.color, pal.labelFill)}
        <label className="type-size">
          {t("insp.lineWidth")}
          <input
            type="number"
            min={0.5}
            max={20}
            step={0.5}
            value={paint.width ?? linkWeight(data)}
            onChange={(e) => {
              const px = Number(e.target.value);
              if (!e.target.value || !(px > 0)) return;
              // The width it has anyway is nothing to write down.
              const own = withLinkStyle(data.link, "stroke-width", null);
              const plain = linkPaint({ ...data, link: own }, classDefs).width;
              set("stroke-width", px === (plain ?? linkWeight(data)) ? null : `${px}px`);
            }}
          />
        </label>
        {(data.link?.styles?.length ?? 0) > 0 && (
          <button
            className="mini"
            onClick={() =>
              updateEdgeData(edge.id, { link: { ...data.link, styles: undefined } })
            }
          >
            {t("insp.reset")}
          </button>
        )}
      </div>
      <label>
        {t("insp.animation")}
        <select
          value={paint.flow ?? "none"}
          onChange={(e) => {
            const flow = e.target.value === "none" ? undefined : (e.target.value as LinkFlow);
            const { nodes, edges } = useGraphStore.getState();
            updateEdgeData(edge.id, {
              link: withLinkFlow(data.link, flow, freeLinkId(nodes, edges)),
            });
          }}
        >
          <option value="none">{t("insp.animationNone")}</option>
          <option value="slow">{t("insp.animationSlow")}</option>
          <option value="fast">{t("insp.animationFast")}</option>
        </select>
      </label>
      <label>
        {t("insp.step")}
        <input
          type="number"
          min={1}
          step={1}
          value={stepOf(edge) ?? ""}
          onChange={(e) => {
            const step = Number(e.target.value);
            if (e.target.value && !(Number.isInteger(step) && step > 0)) return;
            const { nodes, edges } = useGraphStore.getState();
            const link = withLinkStep(data.link, step || undefined, freeLinkId(nodes, edges));
            updateEdgeData(edge.id, { link }, { burst: "step" });
          }}
        />
      </label>
      <p className="field-hint">{t("insp.stepHint")}</p>
    </>
  );
}

function EdgeFields({ edge }: { edge: FlowEdge }) {
  const t = useT();
  const updateEdgeData = useGraphStore((s) => s.updateEdgeData);
  const kind = useGraphStore((s) => s.kind);
  const setEdgeStyle = useGraphStore((s) => s.setEdgeStyle);
  const moveMessage = useGraphStore((s) => s.moveMessage);
  const d = edge.data;
  if (!d) return null;

  return (
    <>
      {d.req ? (
        // A requirement relationship has no text of its own: the
        // relationship is what is written on the line.
        <label>
          {t("insp.relationship")}
          <select
            id="inspector-label"
            value={d.req.rel}
            onChange={(e) =>
              updateEdgeData(edge.id, { req: { rel: e.target.value as ReqRelation } })
            }
          >
            {REQ_RELATIONS.map((r) => (
              <option key={r} value={r}>
                «{r}»
              </option>
            ))}
          </select>
        </label>
      ) : flowLike(kind) ? (
        <FormattedLabelField
          label={d.label}
          markdown={Boolean(d.markdown)}
          multiline={false}
          onChange={(patch) => updateEdgeData(edge.id, patch)}
        />
      ) : (
        <label>
          {t("insp.label")}
          <input
            id="inspector-label"
            value={d.label}
            onChange={(e) => updateEdgeData(edge.id, { label: e.target.value })}
          />
        </label>
      )}
      {!d.req && !flowLike(kind) && (
        <LabelProblems
          label={d.label ?? ""}
          math={kind === "sequence"}
          onFix={(label) => updateEdgeData(edge.id, { label })}
        />
      )}
      {d.seq && (
        <>
          <label>
            {t("insp.arrow")}
            <select
              value={d.seq.op}
              onChange={(e) =>
                updateEdgeData(edge.id, { seq: { op: e.target.value as SeqOp } })
              }
            >
              {SEQ_OPS.map((op) => (
                <option key={op} value={op}>
                  {op} — {SEQ_OP_LABELS[op]}
                </option>
              ))}
            </select>
          </label>
          <div className="color-row">
            <button className="mini" onClick={() => moveMessage(edge.id, -1)}>
              ↑ Move up
            </button>
            <button className="mini" onClick={() => moveMessage(edge.id, 1)}>
              ↓ Move down
            </button>
          </div>
        </>
      )}
      {d.stroke !== undefined && (
        <>
          <label>
            {t("insp.line")}
            <select
              value={d.stroke}
              onChange={(e) =>
                updateEdgeData(edge.id, { stroke: e.target.value as EdgeStroke })
              }
            >
              <option value="normal">{t("insp.lineSolid")}</option>
              <option value="dotted">{t("insp.lineDotted")}</option>
              <option value="thick">{t("insp.lineThick")}</option>
              <option value="invisible">{t("insp.lineInvisible")}</option>
            </select>
          </label>
          {/* Nothing to colour on a line that is not drawn. */}
          {flowLike(kind) && d.stroke !== "invisible" && <LinkStyleRow edge={edge} data={d} />}
          <label>
            {t("insp.routing")}
            <select
              value={edge.data?.style?.route ?? "orthogonal"}
              onChange={(e) => setEdgeStyle(edge.id, { route: e.target.value as RouteStyle })}
            >
              <option value="orthogonal">{t("insp.routeOrthogonal")}</option>
              <option value="straight">{t("insp.routeStraight")}</option>
              <option value="curved">{t("insp.routeCurved")}</option>
            </select>
          </label>
          <label>
            {t("insp.arrow")}
            <select
              value={d.arrow}
              onChange={(e) => updateEdgeData(edge.id, { arrow: e.target.value as ArrowType })}
            >
              <option value="arrow_point">{t("insp.arrowPoint")}</option>
              <option value="arrow_open">{t("insp.arrowNone")}</option>
              <option value="arrow_circle">{t("insp.arrowCircle")}</option>
              <option value="arrow_cross">{t("insp.arrowCross")}</option>
            </select>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={Boolean(d.both)}
              onChange={(e) => updateEdgeData(edge.id, { both: e.target.checked })}
            />
            {t("insp.bothEnds")}
          </label>
        </>
      )}
      {d.er && (
        <>
          <label>
            {edge.source} side
            <select
              value={d.er.cardB}
              onChange={(e) =>
                updateEdgeData(edge.id, { er: { ...d.er!, cardB: e.target.value as ErCard } })
              }
            >
              {ER_CARDS.map((c) => (
                <option key={c} value={c}>
                  {ER_CARD_LABELS[c]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {edge.target} side
            <select
              value={d.er.cardA}
              onChange={(e) =>
                updateEdgeData(edge.id, { er: { ...d.er!, cardA: e.target.value as ErCard } })
              }
            >
              {ER_CARDS.map((c) => (
                <option key={c} value={c}>
                  {ER_CARD_LABELS[c]}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={d.er.identifying}
              onChange={(e) =>
                updateEdgeData(edge.id, { er: { ...d.er!, identifying: e.target.checked } })
              }
            />
            {t("insp.identifying")}
          </label>
        </>
      )}
      {d.c4 && (
        <>
          <label>
            {t("insp.technology")}
            <input
              value={d.c4.techn}
              placeholder={t("insp.techPlaceholder")}
              onChange={(e) =>
                updateEdgeData(edge.id, { c4: { ...d.c4!, techn: e.target.value } })
              }
            />
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={d.c4.relType === "birel"}
              onChange={(e) =>
                updateEdgeData(edge.id, {
                  c4: { ...d.c4!, relType: e.target.checked ? "birel" : "rel" },
                })
              }
            />
            {t("insp.bidirectional")}
          </label>
        </>
      )}
      {d.arch && (
        <>
          <label>
            Side at {edge.source}
            <select
              value={d.arch.lhsDir}
              onChange={(e) =>
                updateEdgeData(edge.id, {
                  arch: { ...d.arch!, lhsDir: e.target.value as ArchDir },
                })
              }
            >
              {(["L", "R", "T", "B"] as const).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label>
            Side at {edge.target}
            <select
              value={d.arch.rhsDir}
              onChange={(e) =>
                updateEdgeData(edge.id, {
                  arch: { ...d.arch!, rhsDir: e.target.value as ArchDir },
                })
              }
            >
              {(["L", "R", "T", "B"] as const).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={d.arch.rhsInto}
              onChange={(e) =>
                updateEdgeData(edge.id, { arch: { ...d.arch!, rhsInto: e.target.checked } })
              }
            />
            Arrow into {edge.target}
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={d.arch.lhsInto}
              onChange={(e) =>
                updateEdgeData(edge.id, { arch: { ...d.arch!, lhsInto: e.target.checked } })
              }
            />
            Arrow into {edge.source}
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={d.arch.lhsGroup}
              onChange={(e) =>
                updateEdgeData(edge.id, { arch: { ...d.arch!, lhsGroup: e.target.checked } })
              }
            />
            Attach at {edge.source}'s group border
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={d.arch.rhsGroup}
              onChange={(e) =>
                updateEdgeData(edge.id, { arch: { ...d.arch!, rhsGroup: e.target.checked } })
              }
            />
            Attach at {edge.target}'s group border
          </label>
        </>
      )}
      {d.cls && (
        <>
          <label>
            Marker at {edge.source}
            <select
              value={d.cls.left}
              onChange={(e) =>
                updateEdgeData(edge.id, {
                  cls: { ...d.cls!, left: e.target.value as ClassMarker },
                })
              }
            >
              {CLASS_MARKERS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <label>
            Marker at {edge.target}
            <select
              value={d.cls.right}
              onChange={(e) =>
                updateEdgeData(edge.id, {
                  cls: { ...d.cls!, right: e.target.value as ClassMarker },
                })
              }
            >
              {CLASS_MARKERS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={d.cls.dotted}
              onChange={(e) =>
                updateEdgeData(edge.id, { cls: { ...d.cls!, dotted: e.target.checked } })
              }
            />
            {t("insp.dottedLine")}
          </label>
          <label>
            Cardinality at {edge.source}
            <input
              value={d.cls.card1 ?? ""}
              placeholder={t("insp.cardOnePlaceholder")}
              onChange={(e) =>
                updateEdgeData(edge.id, {
                  cls: { ...d.cls!, card1: e.target.value || undefined },
                })
              }
            />
          </label>
          <label>
            Cardinality at {edge.target}
            <input
              value={d.cls.card2 ?? ""}
              placeholder={t("insp.cardManyPlaceholder")}
              onChange={(e) =>
                updateEdgeData(edge.id, {
                  cls: { ...d.cls!, card2: e.target.value || undefined },
                })
              }
            />
          </label>
        </>
      )}
    </>
  );
}

// A gantt chart's task list, a pie chart's slices, a quadrant chart's plot,
// an XY chart's table, a sankey diagram's flows, a radar chart's radar, a
// user journey's tasks, a git graph's steps, a packet's fields, a block
// diagram's grid, a treemap's outline:
// each loaded when the first chart of its kind is opened.
const FORM_EDITORS: Record<FormFamily, React.LazyExoticComponent<() => React.JSX.Element>> = {
  gantt: lazy(() => import("./gantt/GanttEditor").then((m) => ({ default: m.GanttEditor }))),
  pie: lazy(() => import("./pie/PieEditor").then((m) => ({ default: m.PieEditor }))),
  quadrantChart: lazy(() =>
    import("./quadrant/QuadrantEditor").then((m) => ({ default: m.QuadrantEditor })),
  ),
  xychart: lazy(() => import("./xychart/XyEditor").then((m) => ({ default: m.XyEditor }))),
  sankey: lazy(() =>
    import("./sankey/SankeyEditor").then((m) => ({ default: m.SankeyEditor })),
  ),
  radar: lazy(() => import("./radar/RadarEditor").then((m) => ({ default: m.RadarEditor }))),
  journey: lazy(() =>
    import("./journey/JourneyEditor").then((m) => ({ default: m.JourneyEditor })),
  ),
  gitGraph: lazy(() => import("./gitgraph/GitEditor").then((m) => ({ default: m.GitEditor }))),
  packet: lazy(() =>
    import("./packet/PacketEditor").then((m) => ({ default: m.PacketEditor })),
  ),
  block: lazy(() => import("./block/BlockEditor").then((m) => ({ default: m.BlockEditor }))),
  treemap: lazy(() =>
    import("./treemap/TreemapEditor").then((m) => ({ default: m.TreemapEditor })),
  ),
};

// A sankey diagram's node and flow fields, loaded with its canvas views.
const LinkFieldsLazy = lazy(() =>
  import("./LinkFields").then((m) => ({ default: m.LinkFields })),
);
const SankeyNodeFieldsLazy = lazy(() =>
  import("./sankey/SankeyFields").then((m) => ({ default: m.SankeyNodeFields })),
);
const SankeyFlowFieldsLazy = lazy(() =>
  import("./sankey/SankeyFields").then((m) => ({ default: m.SankeyFlowFields })),
);

// A fishbone's node fields, and with nothing picked its effect.
const IkNodeFieldsLazy = lazy(() =>
  import("./ishikawa/IkFields").then((m) => ({ default: m.IkNodeFields })),
);
const IkMetaLazy = lazy(() =>
  import("./ishikawa/IkFields").then((m) => ({ default: m.IkMeta })),
);

// An event model's frame and relation fields, and with nothing picked its key.
const EmFrameFieldsLazy = lazy(() =>
  import("./eventmodeling/EmFields").then((m) => ({ default: m.EmFrameFields })),
);
const EmRelationFieldsLazy = lazy(() =>
  import("./eventmodeling/EmFields").then((m) => ({ default: m.EmRelationFields })),
);
const EmMetaLazy = lazy(() =>
  import("./eventmodeling/EmFields").then((m) => ({ default: m.EmMeta })),
);

// A use case diagram's actor, use case and relationship fields.
const UsecaseNodeFieldsLazy = lazy(() =>
  import("./usecase/UsecaseFields").then((m) => ({ default: m.UsecaseNodeFields })),
);
const UsecaseLinkFieldsLazy = lazy(() =>
  import("./usecase/UsecaseFields").then((m) => ({ default: m.UsecaseLinkFields })),
);

// A block diagram's block, group and link fields, loaded when one is picked.
const BlockNodeFieldsLazy = lazy(() =>
  import("./block/BlockFields").then((m) => ({ default: m.BlockNodeFields })),
);
const BlockLinkFieldsLazy = lazy(() =>
  import("./block/BlockFields").then((m) => ({ default: m.BlockLinkFields })),
);

// A git graph's commit and branch fields, loaded with its canvas views.
const GitCommitFieldsLazy = lazy(() =>
  import("./gitgraph/GitFields").then((m) => ({ default: m.GitCommitFields })),
);
const GitBranchFieldsLazy = lazy(() =>
  import("./gitgraph/GitFields").then((m) => ({ default: m.GitBranchFields })),
);

/** What a node is called in the panel's title: its name where its id is only a place. */
function nodeName(node: AnyNode): string {
  if (
    node.type === "sknode" ||
    node.type === "gtbranch" ||
    node.type === "ucactor" ||
    node.type === "uccase" ||
    node.type === "iknode" ||
    node.type === "emframe"
  ) {
    return String(node.data.label);
  }
  if (node.type === "gtcommit") return node.data.label || node.data.kind;
  return node.id;
}

/** The families with a panel of their own for nothing picked, not `DiagramMeta`. */
const OWN_PANEL = /^(ishikawa|eventmodeling|sankey|gitgraph|block)$/;

export function Inspector() {
  const fontApart = useGraphStore(
    (s) =>
      !s.unsupported &&
      !s.titleSelected &&
      (OWN_PANEL.test(s.kind) || !!FAMILY_META[s.kind] || !!FAMILY_FORM[s.kind]) &&
      !s.nodes.some((n) => n.selected) &&
      !s.edges.some((e) => e.selected),
  );
  const share = useLayoutStore((s) => s.inspectorShare);
  return (
    <>
      <InspectorResizer />
      {/* No box of its own until the divider above it is dragged. */}
      <div
        className={`inspectors${share === null ? "" : " sized"}`}
        style={
          share === null ? undefined : ({ "--inspector-h": `${share * 100}%` } as CSSProperties)
        }
      >
        <Panel />
        {fontApart && (
          <section className="inspector inspector-font">
            <DiagramFont />
          </section>
        )}
      </div>
    </>
  );
}

function Panel() {
  const t = useT();
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const unsupported = useGraphStore((s) => s.unsupported);
  const kind = useGraphStore((s) => s.kind);
  const titleSelected = useGraphStore((s) => s.titleSelected);

  const node = nodes.find((n) => n.selected);
  const edge = edges.find((e) => e.selected);
  const selectedCount = nodes.filter((n) => n.selected).length;

  // A gantt, pie or quadrant chart has no canvas of its own to select from;
  // it is edited here, beside Mermaid's drawing of it.
  const form = formFamily(unsupported);
  if (form) {
    const Editor = FORM_EDITORS[form];
    return (
      <Suspense fallback={null}>
        <Editor />
      </Suspense>
    );
  }

  // With several nodes selected the panel used to show the fields of
  // whichever happened to be first, which is misleading — editing them
  // silently affected one node out of five. Arranging the selection is the
  // thing that actually applies to all of them.
  if (selectedCount > 1) {
    return (
      <section className="inspector">
        <div className="panel-title">
          {t("insp.selection", { count: String(selectedCount) })}
        </div>
        <SelectionFields nodes={nodes} />
      </section>
    );
  }

  if (titleSelected && !node && !edge) {
    return (
      <section className="inspector">
        <div className="panel-title">{t("insp.title")}</div>
        <TitleFields />
      </section>
    );
  }

  // The families in model/families.ts: their own fields, by what is picked.
  if ((node || edge) && isFamily(kind)) {
    return (
      <section className="inspector">
        <div className="panel-title">
          {node
            ? t("insp.nodeTitle", { id: String(node.data.label ?? node.id) })
            : t("insp.edgeTitle", { source: edge!.source, target: edge!.target })}
        </div>
        <FamilyFields node={node ?? undefined} edge={node ? undefined : (edge ?? undefined)} />
      </section>
    );
  }
  if (node) {
    return (
      <section className="inspector">
        <div className="panel-title">
          {node.type === "group"
            ? t("insp.groupTitle", { id: node.id })
            : t("insp.nodeTitle", { id: nodeName(node) })}
        </div>
        {kind === "block" ? (
          <Suspense fallback={null}>
            <BlockNodeFieldsLazy node={node} />
          </Suspense>
        ) : (
          <>
            <NodeFields node={node} />
            <NodeLock node={node} />
            {/^(shape|state|class)$/.test(node.type ?? "") && (
              <Suspense fallback={null}>
                <LinkFieldsLazy node={node} />
              </Suspense>
            )}
          </>
        )}
      </section>
    );
  }
  if (edge && kind === "usecase") {
    const name = (id: string) =>
      nodeName(nodes.find((n) => n.id === id) ?? ({ id } as AnyNode));
    return (
      <section className="inspector">
        <div className="panel-title">
          {t("insp.edgeTitle", { source: name(edge.source), target: name(edge.target) })}
        </div>
        <Suspense fallback={null}>
          <UsecaseLinkFieldsLazy edge={edge} />
        </Suspense>
      </section>
    );
  }
  if (edge && kind === "block") {
    const name = (id: string) => nodes.find((n) => n.id === id)?.data.label ?? id;
    return (
      <section className="inspector">
        <div className="panel-title">
          {t("insp.edgeTitle", {
            source: String(name(edge.source)),
            target: String(name(edge.target)),
          })}
        </div>
        <Suspense fallback={null}>
          <BlockLinkFieldsLazy edge={edge} />
        </Suspense>
      </section>
    );
  }
  if (edge && kind === "eventmodeling") {
    const name = (id: string) =>
      nodeName(nodes.find((n) => n.id === id) ?? ({ id } as AnyNode));
    return (
      <section className="inspector">
        <div className="panel-title">
          {t("insp.edgeTitle", { source: name(edge.source), target: name(edge.target) })}
        </div>
        <Suspense fallback={null}>
          <EmRelationFieldsLazy edge={edge} />
        </Suspense>
      </section>
    );
  }
  if (edge && kind === "sankey") {
    const name = (id: string) =>
      nodeName(nodes.find((n) => n.id === id) ?? ({ id } as AnyNode));
    return (
      <section className="inspector">
        <div className="panel-title">
          {t("insp.edgeTitle", { source: name(edge.source), target: name(edge.target) })}
        </div>
        <Suspense fallback={null}>
          <SankeyFlowFieldsLazy edge={edge} />
        </Suspense>
      </section>
    );
  }
  if (edge) {
    return (
      <section className="inspector">
        <div className="panel-title">
          {t("insp.edgeTitle", { source: edge.source, target: edge.target })}
        </div>
        <EdgeFields edge={edge} />
      </section>
    );
  }
  // A sankey diagram with nothing picked: its flows as a table, which is
  // the quickest way to type many — the editor it had before its canvas.
  // A git graph the same: its steps as a list, problems named; a block
  // diagram its grid.
  // A fishbone takes no acc lines; its subject is its effect.
  if (kind === "ishikawa") {
    return (
      <Suspense fallback={null}>
        <IkMetaLazy />
      </Suspense>
    );
  }
  // Nor does an event model: Mermaid refuses them there.
  if (kind === "eventmodeling") {
    return (
      <Suspense fallback={null}>
        <EmMetaLazy />
      </Suspense>
    );
  }
  // A family on the canvas with a panel of its own for nothing picked: that.
  const Meta = FAMILY_META[kind];
  if (Meta) return <Meta />;
  // A family on the canvas that has a form of its own: that form.
  const ownForm = FAMILY_FORM[kind];
  if (ownForm) {
    const Editor = FORM_EDITORS[ownForm as FormFamily];
    return (
      <Suspense fallback={null}>
        <Editor />
      </Suspense>
    );
  }
  if (kind === "sankey" || kind === "gitgraph" || kind === "block") {
    const Editor = FORM_EDITORS[kind === "gitgraph" ? "gitGraph" : kind];
    return (
      <Suspense fallback={null}>
        <Editor />
      </Suspense>
    );
  }
  return <DiagramMeta />;
}

/** Diagram-level properties, shown when nothing is selected. */
function DiagramMeta() {
  const t = useT();
  const kind = useGraphStore((s) => s.kind);
  const title = useGraphStore((s) => s.title);
  const accTitle = useGraphStore((s) => s.accTitle);
  const accDescr = useGraphStore((s) => s.accDescr);
  const setDiagramMeta = useGraphStore((s) => s.setDiagramMeta);

  return (
    <section className="inspector">
      <div className="panel-title">{t("insp.diagramTitle")}</div>
      {kind === "c4" || kind === "timeline" ? (
        <label>
          {t("insp.title")}
          <input
            id="inspector-title"
            defaultValue={title}
            key={`t-${title}`}
            onBlur={(e) => setDiagramMeta({ title: e.target.value.trim() })}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.currentTarget.blur();
            }}
          />
        </label>
      ) : (
        <TitleText />
      )}
      <DiagramFont />
      <label>
        {t("inspector.accTitle")}
        <input
          defaultValue={accTitle}
          key={`at-${accTitle}`}
          onBlur={(e) => setDiagramMeta({ accTitle: e.target.value.trim() })}
        />
      </label>
      <label>
        {t("inspector.accDescr")}
        <textarea
          rows={2}
          defaultValue={accDescr}
          key={`ad-${accDescr}`}
          onBlur={(e) => setDiagramMeta({ accDescr: e.target.value.trim() })}
        />
      </label>
      <div className="inspector-empty">{t("inspector.empty")}</div>
    </section>
  );
}

/** The align commands, in the two sets of three the panel shows them in. */
const ALIGN: Array<[AlignEdge, MessageKey]> = [
  ["left", "insp.alignLeft"],
  ["centerX", "insp.alignCenterX"],
  ["right", "insp.alignRight"],
  ["top", "insp.alignTop"],
  ["middleY", "insp.alignMiddleY"],
  ["bottom", "insp.alignBottom"],
];

/**
 * A picture of each command: the line the edges meet on, and two bars of
 * different lengths meeting it. A word on the button said "Left" and left
 * open which left — the edges lining up on one vertical line, or the row
 * sliding over — and the first reading stacks a row of icons into one box.
 */
const ARRANGE_ICON: Record<AlignEdge | "x" | "y", ReactNode> = {
  left: (
    <>
      <path d="M4 3v18" />
      <rect x="7" y="6" width="12" height="4" rx="1" />
      <rect x="7" y="14" width="7" height="4" rx="1" />
    </>
  ),
  centerX: (
    <>
      <path d="M12 3v18" />
      <rect x="5" y="6" width="14" height="4" rx="1" />
      <rect x="8" y="14" width="8" height="4" rx="1" />
    </>
  ),
  right: (
    <>
      <path d="M20 3v18" />
      <rect x="5" y="6" width="12" height="4" rx="1" />
      <rect x="10" y="14" width="7" height="4" rx="1" />
    </>
  ),
  top: (
    <>
      <path d="M3 4h18" />
      <rect x="6" y="7" width="4" height="12" rx="1" />
      <rect x="14" y="7" width="4" height="7" rx="1" />
    </>
  ),
  middleY: (
    <>
      <path d="M3 12h18" />
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="8" width="4" height="8" rx="1" />
    </>
  ),
  bottom: (
    <>
      <path d="M3 20h18" />
      <rect x="6" y="5" width="4" height="12" rx="1" />
      <rect x="14" y="10" width="4" height="7" rx="1" />
    </>
  ),
  // Equal gaps: the outer two stay put and the middle one sits between.
  x: (
    <>
      <path d="M3 4v16M21 4v16" />
      <rect x="9.5" y="7" width="5" height="10" rx="1" />
    </>
  ),
  y: (
    <>
      <path d="M4 3h16M4 21h16" />
      <rect x="7" y="9.5" width="10" height="5" rx="1" />
    </>
  ),
};

/** Two bars made one length, with the measure they now share beside them. */
const SIZE_ICON: Record<"width" | "height", ReactNode> = {
  width: (
    <>
      <rect x="4" y="4" width="16" height="5" rx="1" />
      <rect x="4" y="11" width="16" height="5" rx="1" />
      <path d="M4 20h16M4 18v4M20 18v4" />
    </>
  ),
  height: (
    <>
      <rect x="4" y="4" width="5" height="16" rx="1" />
      <rect x="11" y="4" width="5" height="16" rx="1" />
      <path d="M20 4v16M18 4h4M18 20h4" />
    </>
  ),
};

/**
 * Arranging a multi-selection: align on an edge, or even out the gaps.
 *
 * Dragging gets two boxes nearly level; arithmetic gets them level. These
 * are also the way to arrange a diagram without dragging anything, which is
 * the same reason a group's size can be typed.
 */
function SelectionFields({ nodes }: { nodes: AnyNode[] }) {
  const t = useT();
  const kind = useGraphStore((s) => s.kind);
  const alignSelection = useGraphStore((s) => s.alignSelection);
  const distributeSelection = useGraphStore((s) => s.distributeSelection);
  const matchSelectionSize = useGraphStore((s) => s.matchSelectionSize);
  const groupSelection = useGraphStore((s) => s.groupSelection);

  const targets = alignableSelection(nodes);
  const canAlign = targets.length >= 2;
  const canDistribute = targets.length >= 3;
  const canSize = kind !== "sequence" && sizableSelection(nodes).length >= 2;
  // Grouping lived only in the right-click menu, where nobody who did not
  // already know it was there would look.
  const members = canGroup(kind) ? groupableSelection(nodes) : [];
  const selected = nodes.filter((n) => n.selected);
  const styled = selected.filter((n) => isStyled(n, kind));

  // The name goes in the tooltip as well as to a screen reader: with only a
  // picture on the button, hovering is how a sighted user reads it.
  const tool = (
    id: string,
    label: string,
    icon: ReactNode,
    disabled: boolean,
    run: () => void,
  ) => (
    <button
      key={id}
      type="button"
      className="arrange-tool"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={run}
    >
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        {icon}
      </svg>
    </button>
  );
  const alignTool = ([edge, key]: [AlignEdge, MessageKey]) =>
    tool(edge, `${t("insp.align")}: ${t(key)}`, ARRANGE_ICON[edge], !canAlign, () =>
      alignSelection(edge),
    );
  const distributeTool = (axis: "x" | "y", key: MessageKey) =>
    tool(axis, `${t("insp.distribute")}: ${t(key)}`, ARRANGE_ICON[axis], !canDistribute, () =>
      distributeSelection(axis),
    );
  const sizeTool = (dim: "width" | "height", key: MessageKey) =>
    tool(dim, t(key), SIZE_ICON[dim], !canSize, () => matchSelectionSize(dim));

  return (
    <>
      <div className="arrange">
        <div className="arrange-block" role="group" aria-label={t("insp.align")}>
          <div className="arrange-label">{t("insp.align")}</div>
          <div className="arrange-sets">
            <div className="arrange-set">{ALIGN.slice(0, 3).map(alignTool)}</div>
            <div className="arrange-set">{ALIGN.slice(3).map(alignTool)}</div>
          </div>
        </div>
        <div className="arrange-block" role="group" aria-label={t("insp.distribute")}>
          <div className="arrange-label">{t("insp.distribute")}</div>
          <div className="arrange-set">
            {distributeTool("x", "insp.distributeX")}
            {distributeTool("y", "insp.distributeY")}
          </div>
        </div>
        <div className="arrange-block" role="group" aria-label={t("insp.size")}>
          <div className="arrange-label">{t("insp.size")}</div>
          <div className="arrange-set">
            {sizeTool("width", "insp.matchWidth")}
            {sizeTool("height", "insp.matchHeight")}
          </div>
        </div>
      </div>

      {members.length > 0 && (
        <div className="arrange-actions">
          <button type="button" className="mini" onClick={groupSelection}>
            {t("menu.groupNodes", { count: members.length })}
          </button>
        </div>
      )}

      {styled.length > 0 && (
        <>
          <div className="field-hint arrange-heading">{t("insp.presets")}</div>
          <StyleRow nodes={styled} />
          {/* A note or a start state takes no style; say so rather than
              letting a colour apply to four of five and leave the fifth
              looking forgotten. */}
          {styled.length < selected.length && (
            <p className="field-hint">
              {t("insp.styleSome", {
                count: String(styled.length),
                total: String(selected.length),
              })}
            </p>
          )}
        </>
      )}

      {/* Say why, rather than leaving dead buttons to be puzzled over. */}
      {!canAlign && <p className="field-hint">{t("insp.alignSameParent")}</p>}
      {canAlign && !canDistribute && (
        <p className="field-hint">{t("insp.distributeNeedsThree")}</p>
      )}
    </>
  );
}
