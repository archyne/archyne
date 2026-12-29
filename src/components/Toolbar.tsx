import { lazy, Suspense, useRef, useState } from "react";
import { FORM_FAMILIES, formFamily, useGraphStore } from "../store";
import { isFamily } from "../model/families";
import { canTidy, laidOutFromOrder } from "../model/diagram";
import { useThemeStore, type ThemeChoice } from "../theme";
import { usePrefs } from "../prefs";
import { useNarrow } from "./useMediaQuery";
import { useLayoutStore } from "../layoutStore";
import { readPicked, useFileStore, type PickMode } from "../files";
import {
  createDoc,
  createDocFromCode,
  documentMenuActions,
  openContentHere,
  openFileHere,
  reloadFromDisk,
  usePendingImport,
} from "../documents";
import { toast, toastError } from "../toast";
import { printNow } from "../printNow";
import { present } from "../present/state";
import { hostOwnsFile, isEmbedded } from "../embed";
import { copyEmbedCode, copyShareLink } from "../shareAction";
import { installApp, useInstall } from "../pwa/register";
import { closeHistory, openHistory, useHistoryDialog } from "../history/open";
import { LOCALES, useI18n, useT, type Locale } from "../i18n";
import { MenuButton, MenuItem } from "./MenuButton";
import { LayoutPreview } from "./LayoutPreview";
import { tidyUp } from "../tidyUp";
import type { DiagramKind, Direction } from "../model/types";
import type { Arrangement } from "../layout/autoLayout";

/** A window with one of its side columns: filled while it is on screen. */
function PanelIcon({ side, shown }: { side: "start" | "end"; shown: boolean }) {
  const x = side === "start" ? 2 : 10;
  return (
    <svg className="panel-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1.5" y="2.5" width="13" height="11" rx="1.5" fill="none" stroke="currentColor" />
      <path d={side === "start" ? "M6 2.5v11" : "M10 2.5v11"} stroke="currentColor" />
      {shown && <rect x={x} y="3" width="4" height="10" fill="currentColor" opacity="0.55" />}
    </svg>
  );
}

/** What the fallback `<input type=file>` offers, per action. */
const MERMAID_ACCEPT = ".mmd,.mermaid,.txt,.md";
const IMPORT_ACCEPT =
  ".drawio,.xml,.vsdx,.lucid,.dot,.gv,.sql,.ddl,.excalidraw,.puml,.plantuml,.iuml,.wsd,.d2,.dsl,.md,.markdown,.mdx,.zip";

/** Diagram kinds in menu order; labels come from the catalogue. */
const KINDS: DiagramKind[] = [
  "flowchart",
  "state",
  "er",
  "class",
  "sequence",
  "architecture",
  "c4",
  "requirement",
  "mindmap",
  "timeline",
  "kanban",
  "sankey",
  "gitgraph",
  "block",
  "usecase",
  "swimlane",
  "ishikawa",
  "eventmodeling",
  "gantt",
  "wardley",
  "quadrant",
  "packet",
  "treemap",
  "treeview",
  "venn",
  "cynefin",
  "agentflow",
  "railroad",
  "pie",
  "xychart",
  "radar",
  "journey",
];

// Loaded when first opened: the comparison pulls in the renderer and the
// diff, which a session that never looks at its history does not need.
const ExportDialog = lazy(() =>
  import("./ExportDialog").then((m) => ({ default: m.ExportDialog })),
);
const AboutDialog = lazy(() =>
  import("./AboutDialog").then((m) => ({ default: m.AboutDialog })),
);
const TemplateDialog = lazy(() =>
  import("./TemplateDialog").then((m) => ({ default: m.TemplateDialog })),
);
const ImportDialog = lazy(() =>
  import("./ImportDialog").then((m) => ({ default: m.ImportDialog })),
);
const ExportAllDialog = lazy(() =>
  import("./ExportAllDialog").then((m) => ({ default: m.ExportAllDialog })),
);
const LookSetting = lazy(() =>
  import("./LookSetting").then((m) => ({ default: m.LookSetting })),
);
const HistoryDialog = lazy(() =>
  import("../history/HistoryDialog").then((m) => ({ default: m.HistoryDialog })),
);

export function Toolbar() {
  const direction = useGraphStore((s) => s.direction);
  const kind = useGraphStore((s) => s.kind);
  const unsupported = useGraphStore((s) => s.unsupported);
  const setDirection = useGraphStore((s) => s.setDirection);
  const runAutoLayout = useGraphStore((s) => s.runAutoLayout);
  const lastArranged = useGraphStore((s) => s.lastArranged);
  const undo = useGraphStore((s) => s.undo);
  const redo = useGraphStore((s) => s.redo);
  const canUndo = useGraphStore((s) => s.canUndo);
  const canRedo = useGraphStore((s) => s.canRedo);
  const fileRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const installPrompt = useInstall((s) => s.prompt);
  const historyOpen = useHistoryDialog((s) => s.open);
  const [showExport, setShowExport] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const pendingImport = usePendingImport((s) => s.pending);
  const [showExportAll, setShowExportAll] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [pickMode, setPickMode] = useState<PickMode>("open");
  const paletteOpen = useLayoutStore((s) => s.paletteOpen);
  const sideOpen = useLayoutStore((s) => s.sideOpen);
  const togglePalette = useLayoutStore((s) => s.togglePalette);
  const toggleSide = useLayoutStore((s) => s.toggleSide);
  const paletteHidden = useLayoutStore((s) => s.paletteHidden);
  const sideHidden = useLayoutStore((s) => s.sideHidden);
  const setPaletteHidden = useLayoutStore((s) => s.setPaletteHidden);
  const setSideHidden = useLayoutStore((s) => s.setSideHidden);
  const saveFile = useFileStore((s) => s.save);
  const saveAsFile = useFileStore((s) => s.saveAs);
  // Subscribed rather than read once: the item has to appear the moment a
  // file is opened, and the toolbar has no other reason to re-render then.
  const fileBacked = useFileStore((s) => Boolean(s.path || s.handle));
  const themeChoice = useThemeStore((s) => s.choice);
  const singleKeys = usePrefs((s) => s.singleKeyShortcuts);
  const setSingleKeys = usePrefs((s) => s.setSingleKeyShortcuts);
  const setTheme = useThemeStore((s) => s.setTheme);
  const t = useT();
  const docActions = documentMenuActions();
  const locale = useI18n((s) => s.locale);
  const setLocale = useI18n((s) => s.setLocale);
  const narrow = useNarrow();

  /**
   * Prefer a real picker so Save writes back to the file the user opened.
   * `open()` throws "no-picker" on browsers without one, which is the signal
   * to fall back to the hidden <input type=file>.
   */
  const open = (mode: PickMode) => async () => {
    try {
      await openFileHere(mode);
    } catch (err) {
      if (err instanceof Error && err.message === "no-picker") {
        // The fallback input has to be told which list to accept before it
        // opens, so the mode is set first and read by the `accept` below.
        setPickMode(mode);
        // A state change does not reach the DOM before this returns, so the
        // click waits a tick for the new `accept` to be on the element.
        setTimeout(() => fileRef.current?.click(), 0);
        return;
      }
      toastError("toast.openFailed", err);
    }
  };

  const runSave = (fn: () => Promise<void>) => () =>
    void fn()
      .then(() => toast("toast.saved"))
      .catch((err: unknown) => toastError("toast.saveFailed", err));

  const reload = async () => {
    try {
      if (await reloadFromDisk()) toast("toast.reloadedFromDisk");
    } catch (err) {
      toastError("toast.openFailed", err);
    }
  };

  const copy = async () => {
    await navigator.clipboard.writeText(useGraphStore.getState().code);
    setCopied(true);
    toast("toast.copied");
    setTimeout(() => setCopied(false), 1200);
  };

  /** "Generate with AI": the side panel holds the Generate tab, so opening it
      opens the panel alongside. Both placements matter — without the panel an
      invisible tab has opened, without the tab a closed drawer has. */
  const openAi = () => {
    const layout = useLayoutStore.getState();
    if (!layout.sideOpen) layout.toggleSide();
    layout.setSideHidden(false);
    useGraphStore.getState().setAiOpen(true);
  };

  /* Controls that live in the bar when there is room for them and in the
     overflow menu when there is not, defined once so the two placements
     cannot drift apart. */
  const directionSelect =
    !unsupported &&
    kind !== "sequence" &&
    kind !== "architecture" &&
    kind !== "c4" &&
    kind !== "mindmap" &&
    kind !== "kanban" &&
    kind !== "sankey" &&
    kind !== "block" &&
    kind !== "ishikawa" &&
    kind !== "eventmodeling" &&
    !isFamily(kind) ? (
      <select
        className="tb-compact"
        value={direction === "TD" ? "TB" : direction}
        title={t("toolbar.direction")}
        aria-label={t("toolbar.direction")}
        onChange={(e) => setDirection(e.target.value as Direction)}
      >
        <option value="TB">{t("toolbar.dirTB")}</option>
        <option value="LR">{t("toolbar.dirLR")}</option>
        <option value="BT">{t("toolbar.dirBT")}</option>
        <option value="RL">{t("toolbar.dirRL")}</option>
      </select>
    ) : null;

  /**
   * The arrangements, in the order they are offered.
   *
   * A menu rather than a second dropdown beside the direction: the direction
   * is a property of the document that Mermaid itself writes down, and this is
   * an action you ask for once. What the file ends up holding is the positions
   * it produced — the choice itself is carried only until the next rearrange,
   * in `lastArranged`, and the menu ticks whichever item now sits on the
   * canvas, which is also how `auto` shows which arrangement won.
   */
  const layoutStyles = [
    ["auto", "toolbar.layoutAuto", "toolbar.layoutAutoHint"],
    ["layered", "toolbar.layoutLayered", "toolbar.layoutLayeredHint"],
    ["bands", "toolbar.layoutBands", "toolbar.layoutBandsHint"],
    ["rectpacking", "toolbar.layoutCompact", "toolbar.layoutCompactHint"],
    ["mrtree", "toolbar.layoutTree", "toolbar.layoutTreeHint"],
    ["force", "toolbar.layoutOrganic", "toolbar.layoutOrganicHint"],
  ] as const;

  /**
   * Which arrangement the pointer is over, so the panel can show what it does.
   *
   * A name alone does not tell you what "Banded" will do to your diagram, and
   * the only way to find out was to press it and undo. The picture is the
   * answer to a question asked in half a second, so it is a drawing of the
   * shape rather than a rendering of the open document — see `LayoutPreview`.
   */
  const [pointedAt, setPointedAt] = useState<Arrangement | "tidy" | null>(null);
  const pointedHint = [
    ...layoutStyles,
    ["tidy", "toolbar.tidy", "toolbar.tidyHint"] as const,
  ].find(([s]) => s === pointedAt);
  // Not one of the arrangements: it keeps the one there is.
  const tidyItem = canTidy(kind) && (
    <>
      <div className="menu-separator" />
      <MenuItem onSelect={() => void tidyUp()} onPointAt={() => setPointedAt("tidy")}>
        {t("toolbar.tidy")}
      </MenuItem>
    </>
  );

  // A mindmap is always laid out from its tree, a timeline and a board from
  // their order; there is nothing to choose.
  // A swimlane has one arrangement — its lanes — so one button, not a menu.
  const autoLayoutButton =
    !unsupported && kind === "swimlane" ? (
      <button type="button" onClick={() => void runAutoLayout("layered")}>
        {t("toolbar.autoLayout")}
      </button>
    ) : !unsupported && !laidOutFromOrder(kind) ? (
      <MenuButton
        label={t("toolbar.autoLayout")}
        className="layout-menu"
        trigger={t("toolbar.autoLayout")}
      >
        <>
          <div className="menu-heading">{t("toolbar.layoutAs")}</div>
          {layoutStyles.map(([style, key]) => (
            <MenuItem
              key={style}
              onSelect={() => void runAutoLayout(style)}
              onPointAt={() => setPointedAt(style)}
              current={lastArranged === style}
            >
              {t(key)}
            </MenuItem>
          ))}
          {tidyItem}
          {pointedHint && (
            <div className="layout-hint">
              <LayoutPreview style={pointedHint[0]} />
              <p>{t(pointedHint[2])}</p>
            </div>
          )}
        </>
      </MenuButton>
    ) : null;

  // Hidden rather than disabled: a greyed-out Save invites you to work out
  // why, and the answer — the host has it — is not something a tooltip is
  // going to land. See `hostOwnsFile`.
  const hosted = hostOwnsFile();

  const newDiagramSelect = (
    <select
      className="tb-compact"
      value=""
      aria-label={t("toolbar.newDiagram")}
      onChange={(e) => {
        const form = formFamily(e.target.value);
        if (form) void createDocFromCode(FORM_FAMILIES[form]);
        else if (e.target.value) void createDoc(e.target.value as DiagramKind);
        e.target.value = "";
      }}
    >
      <option value="" disabled>
        {t("toolbar.new")}
      </option>
      {KINDS.map((k) => (
        <option key={k} value={k}>
          {t(`kind.${k}`)}
        </option>
      ))}
      {/* Drawn by Mermaid and edited as a list beside it, not on the canvas. */}
    </select>
  );

  return (
    <header className="toolbar">
      {/* Identity and document state — what you are looking at. */}
      <div className="tb-group tb-identity">
        {/* A wordmark, not a control. It used to open the About dialog, which
            is not what a logo is expected to do; About now sits in the
            overflow menu with the other occasional things. */}
        <span className="brand-lockup">
          <img src="./logo.svg" alt="" className="brand-logo" />
          <span className="brand">{t("app.name")}</span>
        </span>
        <span className="kind-badge" role="status">
          {formFamily(unsupported)
            ? t(`new.${formFamily(unsupported)!}`)
            : unsupported
              ? t("unsupported.badge", { type: unsupported })
              : t(`kind.${kind}`)}
        </span>
      </div>

      {/* Drawer toggles, deliberately not inside a `.tb-group`: the group
          would keep its separator once its only children were hidden at wide
          widths. CSS reveals these at the narrow breakpoint. */}
      <button
        type="button"
        className="drawer-toggle"
        aria-expanded={paletteOpen}
        onClick={togglePalette}
      >
        {t("toolbar.shapesDrawer")}
      </button>
      <button
        type="button"
        className="drawer-toggle"
        aria-expanded={sideOpen}
        onClick={toggleSide}
      >
        {t("toolbar.codeDrawer")}
      </button>

      <div className="toolbar-spacer" />

      {/* Editing the current diagram. */}
      <div className="tb-group">
        {/* Glyph-only, so they need an explicit name — `title` alone is not
            reliably announced. */}
        <button
          className="icon-button"
          onClick={() => void undo()}
          disabled={!canUndo}
          title={t("toolbar.undoHint")}
          aria-label={t("toolbar.undo")}
        >
          <span aria-hidden="true">↶</span>
        </button>
        <button
          className="icon-button"
          onClick={() => void redo()}
          disabled={!canRedo}
          title={t("toolbar.redoHint")}
          aria-label={t("toolbar.redo")}
        >
          <span aria-hidden="true">↷</span>
        </button>
        {!narrow && directionSelect}
        {!narrow && autoLayoutButton}
      </div>

      {/* The document itself. */}
      <div className="tb-group">
        {!narrow && !hosted && newDiagramSelect}
        {!narrow && (
          <>
            <button onClick={() => setShowTemplates(true)}>{t("tpl.open")}</button>
            {!hosted && (
              <>
                <button onClick={() => void open("open")()}>{t("toolbar.open")}</button>
                <button onClick={runSave(saveFile)}>{t("toolbar.save")}</button>
              </>
            )}
          </>
        )}
        {/* Export stays whatever the width. It is the one thing the bar must
            never make you go looking for. */}
        <button className="primary" onClick={() => setShowExport(true)}>
          {t("toolbar.export")}
        </button>
      </div>

      {/* Put a panel away and bring it back. The names say what a press does,
          since the picture alone says only which side. Where the panels are
          drawers the buttons above open them, and CSS hides these. */}
      <div className="tb-group panel-toggles">
        <button
          type="button"
          className="icon-button"
          title={t(paletteHidden ? "toolbar.showPalette" : "toolbar.hidePalette")}
          aria-label={t(paletteHidden ? "toolbar.showPalette" : "toolbar.hidePalette")}
          onClick={() => setPaletteHidden(!paletteHidden)}
        >
          <PanelIcon side="start" shown={!paletteHidden} />
        </button>
        <button
          type="button"
          className="icon-button"
          title={t(sideHidden ? "toolbar.showSide" : "toolbar.hideSide")}
          aria-label={t(sideHidden ? "toolbar.showSide" : "toolbar.hideSide")}
          onClick={() => setSideHidden(!sideHidden)}
        >
          <PanelIcon side="end" shown={!sideHidden} />
        </button>
      </div>

      {/* Everything else. Keeping theme, language and Save as… out here is
          what lets the bar stay one row instead of wrapping to three. */}
      <MenuButton className="overflow-menu" label={t("toolbar.more")}>
        <>
          {/* On a phone the bar cannot hold these without wrapping to four
              rows and eating a third of the screen, so they come here — which
              is what this menu is for. */}
          {narrow && (
            <>
              <MenuItem onSelect={() => setShowTemplates(true)}>{t("tpl.open")}</MenuItem>
              {!hosted && (
                <MenuItem onSelect={() => void open("open")()}>{t("toolbar.open")}</MenuItem>
              )}
              <MenuItem onSelect={() => void open("import")()}>{t("toolbar.import")}</MenuItem>
              {!hosted && <MenuItem onSelect={runSave(saveFile)}>{t("toolbar.save")}</MenuItem>}
              {/* Flattened rather than nested: a menu inside a menu is a
                  panel that opens behind the one that opened it. On a phone
                  the arrangements are simply items in this list. */}
              {autoLayoutButton && (
                <>
                  <div className="menu-heading">{t("toolbar.layoutAs")}</div>
                  {layoutStyles.map(([style, key]) => (
                    <MenuItem
                      key={style}
                      onSelect={() => void runAutoLayout(style)}
                      current={lastArranged === style}
                    >
                      {t(key)}
                    </MenuItem>
                  ))}
                  {tidyItem}
                </>
              )}
              {!hosted && (
                <label className="menu-field">
                  {t("toolbar.newDiagram")}
                  {newDiagramSelect}
                </label>
              )}
              {directionSelect && (
                <label className="menu-field">
                  {t("toolbar.direction")}
                  {directionSelect}
                </label>
              )}
              <div className="menu-separator" />
            </>
          )}
          {!narrow && (
            <MenuItem onSelect={() => void open("import")()}>{t("toolbar.import")}</MenuItem>
          )}
          {!hosted && <MenuItem onSelect={runSave(saveAsFile)}>{t("toolbar.saveAs")}</MenuItem>}
          {/* The workspace's documents, all of them: not in a host, which
              holds one document and has no workspace. */}
          {!hosted && !isEmbedded() && (
            <MenuItem onSelect={() => setShowExportAll(true)}>
              {t("toolbar.exportAll")}
            </MenuItem>
          )}
          {/* Only offered when there is a file behind the document. It is
              also the way out of a conflict: the watcher will not overwrite
              unsaved work, which leaves the disk version otherwise
              unreachable. */}
          {fileBacked && !hosted && (
            <MenuItem onSelect={() => void reload()}>{t("menu.reloadFromDisk")}</MenuItem>
          )}
          {/* Renaming and duplicating are workspace gestures: one names a tab
              the host does not show, the other makes a second document the
              host has no file for. */}
          {!hosted && <MenuItem onSelect={docActions.rename}>{t("doc.rename")}</MenuItem>}
          {!hosted && <MenuItem onSelect={docActions.duplicate}>{t("doc.duplicate")}</MenuItem>}
          <MenuItem onSelect={present}>{t("toolbar.present")}</MenuItem>
          {/* A host prints its own page, and knows where it goes. */}
          {!isEmbedded() && <MenuItem onSelect={printNow}>{t("toolbar.print")}</MenuItem>}
          <MenuItem onSelect={() => void copy()}>
            {copied ? t("toolbar.copied") : t("toolbar.copyCode")}
          </MenuItem>
          {/* Not inside another app's iframe: the link would point at the
              public demo, which is not where that app keeps its diagrams. */}
          {(!isEmbedded() || hosted) && (
            <MenuItem onSelect={() => void copyShareLink()}>{t("toolbar.shareLink")}</MenuItem>
          )}
          {(!isEmbedded() || hosted) && (
            <MenuItem onSelect={() => void copyEmbedCode()}>{t("toolbar.embedCode")}</MenuItem>
          )}
          <MenuItem onSelect={openAi}>{t("ai.tab")}</MenuItem>
          {/* Not when embedded: the host owns the document, and its history. */}
          {!isEmbedded() && <MenuItem onSelect={openHistory}>{t("toolbar.history")}</MenuItem>}
          {/* Offered only once the browser says the app can be installed. */}
          {installPrompt && (
            <MenuItem onSelect={() => void installApp()}>{t("toolbar.install")}</MenuItem>
          )}
          <div className="menu-separator" />
          <label className="menu-field">
            {t("prefs.singleKeys")}
            <input
              type="checkbox"
              checked={singleKeys}
              onChange={(e) => setSingleKeys(e.target.checked)}
            />
          </label>
          <label className="menu-field">
            {t("toolbar.theme")}
            <select
              value={themeChoice}
              aria-label={t("toolbar.theme")}
              onChange={(e) => setTheme(e.target.value as ThemeChoice)}
            >
              <option value="dark">{t("toolbar.themeDark")}</option>
              <option value="light">{t("toolbar.themeLight")}</option>
              <option value="system">{t("toolbar.themeSystem")}</option>
            </select>
          </label>
          <Suspense fallback={null}>
            <LookSetting />
          </Suspense>
          <label className="menu-field">
            {t("toolbar.language")}
            <select
              value={locale}
              aria-label={t("toolbar.language")}
              onChange={(e) => void setLocale(e.target.value as Locale)}
            >
              {(Object.keys(LOCALES) as Locale[]).map((c) => (
                <option key={c} value={c}>
                  {LOCALES[c].label}
                </option>
              ))}
            </select>
          </label>
          <div className="menu-separator" />
          <MenuItem onSelect={() => setShowAbout(true)}>{t("about.title")}</MenuItem>
        </>
      </MenuButton>

      {showExport && (
        <Suspense fallback={null}>
          <ExportDialog onClose={() => setShowExport(false)} />
        </Suspense>
      )}
      {showAbout && (
        <Suspense fallback={null}>
          <AboutDialog onClose={() => setShowAbout(false)} />
        </Suspense>
      )}
      {showExportAll && (
        <Suspense fallback={null}>
          <ExportAllDialog onClose={() => setShowExportAll(false)} />
        </Suspense>
      )}
      {showTemplates && (
        <Suspense fallback={null}>
          <TemplateDialog onClose={() => setShowTemplates(false)} />
        </Suspense>
      )}
      {historyOpen && (
        <Suspense fallback={null}>
          <HistoryDialog onClose={closeHistory} />
        </Suspense>
      )}
      {pendingImport && (
        <Suspense fallback={null}>
          <ImportDialog opened={pendingImport} />
        </Suspense>
      )}
      <input
        ref={fileRef}
        type="file"
        accept={pickMode === "import" ? IMPORT_ACCEPT : MERMAID_ACCEPT}
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          // Same placement as the picker: beside your work, not on top of it.
          // Read through `readPicked` so a binary drawing arrives as bytes
          // rather than as UTF-8 that has destroyed it.
          if (file) await openContentHere(file.name, await readPicked(file));
          e.target.value = "";
        }}
      />
    </header>
  );
}
