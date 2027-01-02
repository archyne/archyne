import { familyModule, isFamily } from "./model/families";
import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type CSSProperties,
} from "react";
import { ReactFlowProvider } from "@xyflow/react";
import { Toolbar } from "./components/Toolbar";
import { DocumentTabs } from "./components/DocumentTabs";
import { Palette } from "./components/Palette";
import { CanvasView } from "./components/CanvasView";
import { CodePanel } from "./components/CodePanel";
import { SideResizer } from "./components/SideResizer";
import { StatusAnnouncer } from "./components/StatusAnnouncer";
import { forgetShareInAddress, loadInitialCode, useGraphStore } from "./store";
import { sharedCodeIn } from "./share";
import { consumeLaunchedFiles } from "./pwa/launch";
import { startHistory } from "./history/recorder";
import { measureNode } from "./measureNode";
import {
  blockModule,
  eventModelingModule,
  gitGraphModule,
  ishikawaModule,
} from "./model/diagram";
import type { ExportOptions } from "./export";
import { useThemeStore } from "./theme";
import { hostOwnsFile, initEmbedBridge, isEmbedded } from "./embed";
import { useLayoutStore } from "./layoutStore";
import { desktopBridge, initDesktopFiles, useFileStore } from "./files";
import { useWorkspace } from "./workspace";
import {
  adoptFileHere,
  adoptStartBinding,
  openFileHere,
  openSharedHere,
  wouldLose,
} from "./documents";
import { toast, toastError } from "./toast";
import { Toasts } from "./components/Toasts";
import { StorageWarning } from "./components/StorageWarning";
import { useT } from "./i18n";
import { singleKeyShortcutsEnabled } from "./prefs";
import { watchDisk } from "./diskWatch";
import { copyNow, cutNow } from "./clipboard";
import { printNow } from "./printNow";
import { present, usePresenting } from "./present/state";

// After the page is drawn: it is about what is picked, and nothing is yet.
const Inspector = lazy(() =>
  import("./components/Inspector").then((m) => ({ default: m.Inspector })),
);
const Presentation = lazy(() =>
  import("./present/Presentation").then((m) => ({ default: m.Presentation })),
);
const ShortcutsDialog = lazy(() =>
  import("./components/ShortcutsDialog").then((m) => ({ default: m.ShortcutsDialog })),
);

export default function App() {
  const applyCode = useGraphStore((s) => s.applyCode);
  // Declared above the effects that reference it, not alongside the other
  // render-time reads further down.
  const [showShortcuts, setShowShortcuts] = useState(false);
  const presenting = usePresenting((s) => s.on);
  const [showPalette, setShowPalette] = useState(false);
  const [CommandPalette, setCommandPalette] = useState<ComponentType<{
    onClose: () => void;
  }> | null>(null);
  const started = useGraphStore((s) => s.booted);

  useEffect(() => {
    // Fetched once the diagram is drawn, not when it is asked for: whoever
    // presses Ctrl+K goes on typing, and those letters are for it. Asked for
    // again if it could not be had.
    if (CommandPalette || !(started || showPalette)) return;
    void import("./components/CommandPalette")
      .then((m) => setCommandPalette(() => m.CommandPalette))
      .catch(() => setShowPalette(false));
  }, [CommandPalette, started, showPalette]);

  useEffect(() => {
    // Called either way: it builds the workspace as well as returning code,
    // and the rest of the app expects one to exist.
    const initial = loadInitialCode();
    adoptStartBinding();
    // A host sends the document it owns, a moment later. Drawing ours first
    // is a flash of a diagram the user did not open — so the splash stays up
    // until the real one lands, which is what `booted` already means. That
    // holds for an embedding page as much as for the VS Code webview: there
    // the sample could even land after the host's document and replace it.
    if (isEmbedded()) return;
    void applyCode(initial);
  }, [applyCode]);

  useEffect(() => {
    if (isEmbedded()) initEmbedBridge();
  }, []);

  useEffect(() => {
    // A share link pasted into the address bar of a tab that is already
    // open changes only the fragment: no reload, so no boot to read it.
    if (isEmbedded()) return;
    const onHash = () => {
      const shared = sharedCodeIn(location);
      if (!shared) return;
      forgetShareInAddress();
      void openSharedHere(shared);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    // Another tab has the same documents; what it does to them is shown here.
    if (isEmbedded()) return;
    let stop: (() => void) | null = null;
    let gone = false;
    void import("./otherTabs")
      .then((m) => {
        if (!gone) stop = m.followOtherTabs();
      })
      .catch(() => undefined); // nothing is written over without it, either
    return () => {
      gone = true;
      stop?.();
    };
  }, []);

  useEffect(() => {
    // Restore points taken on their own: a baseline when a document comes on
    // screen, and one every few minutes while it is being edited.
    if (isEmbedded()) return;
    return startHistory();
  }, []);

  useEffect(() => {
    // Files the operating system opened with the installed web app. Declared
    // after the workspace is built (the first effect), which it opens into.
    if (!isEmbedded()) consumeLaunchedFiles();
  }, []);

  useEffect(() => {
    // Pick up a file the desktop shell was launched with. No-op on the web.
    initDesktopFiles((f) => void adoptFileHere(f));
  }, []);

  useEffect(() => {
    // Notice edits made to open files outside the app — typically an agent
    // writing through the MCP server. No-op until a file is actually open.
    return watchDisk();
  }, []);

  useEffect(() => {
    // Only guards edits made since the last open/save. A scratch diagram is
    // stored by the browser, so warning about it would be noise — unless it
    // did not store it, or has not yet.
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!wouldLose()) return;
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, []);

  useEffect(() => {
    // Apply the stored theme, follow OS changes under "system", and
    // re-derive edge colors whenever the resolved theme flips.
    document.documentElement.dataset.theme = useThemeStore.getState().resolved;
    // On the desktop the shell needs it too: the widgets Chromium draws
    // itself take no notice of the page's CSS. No-op in a browser, where
    // `color-scheme` in the stylesheet is the whole of the story.
    desktopBridge()?.setTheme?.(useThemeStore.getState().resolved);
    const unsub = useThemeStore.subscribe((s) => {
      useGraphStore.getState().refreshEdges();
      desktopBridge()?.setTheme?.(s.resolved);
    });
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => useThemeStore.getState().sync();
    mq.addEventListener("change", onChange);
    return () => {
      unsub();
      mq.removeEventListener("change", onChange);
    };
  }, []);

  useEffect(() => {
    // Dev-only hooks for browser-driven e2e tests (see tests/e2e-export.mts).
    if (!import.meta.env.DEV) return;
    (window as unknown as Record<string, unknown>).__graphTest = {
      ready: () => {
        const s = useGraphStore.getState();
        return s.nodes.length > 0 && s.nodes.every((n) => n.measured?.width);
      },
      /** Drive the real export pipeline, either source, from a browser test. */
      exportWith: async (opts: Partial<ExportOptions>) => {
        const { buildExport, DEFAULT_EXPORT_OPTIONS } = await import("./export");
        const s = useGraphStore.getState();
        return buildExport({ ...DEFAULT_EXPORT_OPTIONS, ...opts }, s.nodes, s.code, {
          edges: s.edges,
          kind: s.kind,
          classDefs: s.classDefs,
          seqItems: s.seqItems,
        });
      },
      store: useGraphStore,
      // The file binding and the workspace index, so a test can stand a
      // document on a fake file handle and let the real watcher find it.
      files: useFileStore,
      workspace: useWorkspace,
      state: () => {
        const s = useGraphStore.getState();
        return {
          kind: s.kind,
          nodes: s.nodes.length,
          edges: s.edges.length,
          parseError: s.parseError,
          warning: s.warning,
        };
      },
      /**
       * What each node measures to on its own account, beside what the browser
       * made of it.
       *
       * `measureNode` has to predict, without a browser, the box the browser
       * would compute — that is the whole basis of rendering outside the
       * editor. The only way to know whether it does is to ask both here,
       * where the real answer exists. `tests/e2e-measure.mts` is the caller.
       */
      measured: () =>
        useGraphStore.getState().nodes.map((n) => ({
          id: n.id,
          type: n.type,
          sized: n.style?.width !== undefined,
          predicted: measureNode(n),
          actual: { width: n.measured?.width ?? 0, height: n.measured?.height ?? 0 },
        })),
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // From a field as well: a page is printed wherever the caret is. In a host
      // the key is the host's, and VS Code opens a file with it.
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "p") {
        if (isEmbedded()) return;
        e.preventDefault();
        printNow();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.altKey && e.key === "Enter") {
        e.preventDefault();
        present();
        return;
      }
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      const s = useGraphStore.getState();

      // Unmodified keys first: the shortcut sheet, and nudging the selection.
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === "?" && singleKeyShortcutsEnabled()) {
          e.preventDefault();
          setShowShortcuts(true);
          return;
        }
        const nudge: Record<string, [number, number]> = {
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
        };
        const delta = nudge[e.key];
        if (delta && s.nodes.some((n) => n.selected)) {
          e.preventDefault();
          // Shift moves a grid step; plain arrows move a single pixel, which
          // is what you want when lining two nodes up by eye.
          const step = e.shiftKey ? 12 : 1;
          s.nudgeSelection(delta[0] * step, delta[1] * step);
          return;
        }
        return;
      }

      if (!(e.ctrlKey || e.metaKey)) {
        if (e.shiftKey && e.key.startsWith("Arrow") && !el.closest?.(".modal")) {
          e.preventDefault();
          void import("./nextNode").then((m) => m.addNextByKey(e.key));
        }
        return;
      }
      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        void s.undo();
      } else if (key === "y" || (key === "z" && e.shiftKey)) {
        e.preventDefault();
        void s.redo();
      } else if (key === "c") {
        // Words selected on the page are the browser's to copy.
        if (window.getSelection()?.toString()) return;
        e.preventDefault();
        copyNow();
      } else if (key === "x") {
        if (window.getSelection()?.toString()) return;
        e.preventDefault();
        cutNow();
      } else if (key === "d") {
        e.preventDefault();
        s.copySelection();
        s.pasteClipboard();
      } else if (key === "a") {
        e.preventDefault();
        s.selectAll();
      } else if (key === "s") {
        // Left alone where a host owns the file: not preventing the default
        // is what lets Ctrl+S reach VS Code, whose save is the real one. A
        // hidden Save button and a live Ctrl+S would be the same
        // contradiction, only harder to see.
        if (hostOwnsFile()) return;
        // The browser's own Save is meaningless here and would save the page.
        e.preventDefault();
        void (e.shiftKey ? useFileStore.getState().saveAs() : useFileStore.getState().save())
          .then(() => toast("toast.saved"))
          .catch((err: unknown) => toastError("toast.saveFailed", err));
      } else if (key === "k") {
        e.preventDefault();
        setShowPalette((open) => !open);
      } else if (key === "o") {
        // Same reasoning as Save: opening a file is the host's gesture, and
        // its Ctrl+O opens one properly rather than behind its back.
        if (hostOwnsFile()) return;
        e.preventDefault();
        void openFileHere().catch(() => {
          // "no-picker" browsers fall back to the toolbar's file input.
          document.querySelector<HTMLInputElement>('input[type="file"]')?.click();
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    // A mindmap grows from the keyboard, as mindmap tools do: Tab a child,
    // Enter a sibling, Alt+↑/↓ to reorder. Only with the focus on the canvas
    // — or on nothing, which is where it is after an idea was just added and
    // redrawn — and one idea selected. Tab in a panel still moves the focus,
    // and Escape (which clears the selection) gives it back.
    //
    // In the capture phase, ahead of React Flow: Enter on a node that has the
    // focus is React Flow's "select this node", and the focus stays on the
    // node that was clicked — so a sibling meant for the idea just added went
    // to the one clicked before it.
    const onMindmapKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable) return;
      const s = useGraphStore.getState();
      const onCanvas = el === document.body || Boolean(el.closest?.(".react-flow"));
      if (
        s.kind !== "mindmap" &&
        s.kind !== "timeline" &&
        s.kind !== "kanban" &&
        s.kind !== "sankey" &&
        s.kind !== "gitgraph" &&
        s.kind !== "block" &&
        s.kind !== "ishikawa" &&
        s.kind !== "eventmodeling" &&
        !isFamily(s.kind)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || !onCanvas) return;
      const chosen = s.nodes.filter((n) => n.selected);
      if (chosen.length !== 1) return;
      const id = chosen[0].id;
      const act = (run: () => void) => {
        e.preventDefault();
        e.stopPropagation();
        run();
      };
      // An event model: Enter the frame that usually follows this one, Alt
      // and an arrow to move it along the timeline.
      // The families in model/families.ts: Enter what usually comes next,
      // Alt and an arrow to move the node picked, as their modules say.
      if (isFamily(s.kind)) {
        const family = familyModule(s.kind);
        const back = e.key === "ArrowLeft" || e.key === "ArrowUp";
        const on = e.key === "ArrowRight" || e.key === "ArrowDown";
        if (e.key === "Tab" && !e.altKey && !e.shiftKey && family?.inside) {
          const edit = family.inside(s.code, chosen[0]);
          if (edit) act(() => s.docApply(edit));
        } else if (e.key === "Enter" && !e.altKey && !e.shiftKey && family?.add) {
          act(() => s.famAdd("next"));
        } else if (e.altKey && (back || on) && family?.move) {
          const moved = family.move(s.code, chosen[0], back ? -1 : 1);
          if (moved) act(() => s.docApply(moved));
        }
        return;
      }
      if (s.kind === "eventmodeling") {
        const node = chosen[0];
        if (node.type !== "emframe") return;
        const back = e.key === "ArrowLeft" || e.key === "ArrowUp";
        const on = e.key === "ArrowRight" || e.key === "ArrowDown";
        const em = eventModelingModule();
        if (!em) return;
        if (e.key === "Enter" && !e.altKey && !e.shiftKey) {
          act(() => s.emAdd(em.NEXT_ENTITY[node.data.entity]));
        } else if (e.altKey && (back || on)) {
          const moved = em.moveFrame(s.code, node.data.line, back ? -1 : 1);
          if (moved) act(() => s.emApply(moved));
        }
        return;
      }
      // A fishbone, as a mindmap: Tab a cause inside, Enter a node after,
      // Alt and an arrow to move one past its sibling.
      if (s.kind === "ishikawa") {
        const node = chosen[0];
        if (node.type !== "iknode") return;
        const back = e.key === "ArrowLeft" || e.key === "ArrowUp";
        const on = e.key === "ArrowRight" || e.key === "ArrowDown";
        if (e.key === "Tab" && !e.altKey && !e.shiftKey) {
          act(() => s.ikAdd("inside"));
        } else if (e.key === "Enter" && !e.altKey && !e.shiftKey) {
          act(() => s.ikAdd(node.data.depth === 0 ? "inside" : "after"));
        } else if (e.altKey && (back || on)) {
          const moved = ishikawaModule()?.moveNode(s.code, node.data.line, back ? -1 : 1);
          if (moved) act(() => s.ikApply(moved));
        }
        return;
      }
      // A block diagram: Enter a block beside this one (inside it, for a
      // group), Alt and an arrow to swap it with its neighbour in the grid.
      if (s.kind === "block") {
        const back = e.key === "ArrowLeft" || e.key === "ArrowUp";
        const on = e.key === "ArrowRight" || e.key === "ArrowDown";
        if (e.key === "Enter" && !e.altKey && !e.shiftKey) {
          act(() => s.blockAdd("block"));
        } else if (e.altKey && (back || on)) {
          const moved = blockModule()?.moveItem(s.code, id, back ? -1 : 1);
          if (moved) act(() => s.blockApply(moved));
        }
        return;
      }
      // A git graph: Enter a commit after this one, Alt and an arrow to move
      // it a step back or on — past a checkout, onto the other branch.
      if (s.kind === "gitgraph") {
        const node = chosen[0];
        if (node.type !== "gtcommit") return;
        const back = e.key === "ArrowLeft" || e.key === "ArrowUp";
        const on = e.key === "ArrowRight" || e.key === "ArrowDown";
        if (e.key === "Enter" && !e.altKey && !e.shiftKey) {
          act(() => s.gitAddCommit());
        } else if (e.altKey && (back || on)) {
          const git = gitGraphModule();
          const moved = git?.moveCommit(s.code, node.data.line, back ? -1 : 1);
          if (moved) act(() => s.gitApply(moved));
        }
        return;
      }
      // A sankey diagram: Enter a node fed by this one.
      if (s.kind === "sankey") {
        if (chosen[0].type === "sknode" && e.key === "Enter" && !e.altKey && !e.shiftKey) {
          act(() => s.addSankeyFlow({ from: id }));
        }
        return;
      }
      // A timeline the same way: Enter a period after this one, Tab an event
      // in it, Alt and an arrow along the axis to move it.
      if (s.kind === "timeline") {
        if (chosen[0].type !== "tlperiod") return;
        const back = e.key === "ArrowLeft" || e.key === "ArrowUp";
        const on = e.key === "ArrowRight" || e.key === "ArrowDown";
        if (e.key === "Enter" && !e.altKey && !e.shiftKey) {
          act(() => s.addTimelinePeriod({ afterId: id }));
        } else if (e.key === "Tab" && !e.altKey && !e.shiftKey) {
          act(() => s.addTimelineEvent(id));
        } else if (e.altKey && (back || on)) {
          act(() => s.moveTimelinePeriod(id, back ? -1 : 1));
        }
        return;
      }
      // A board: Enter a card after this one, Alt and an arrow to move it a
      // place up or down, or a column left or right.
      if (s.kind === "kanban") {
        if (chosen[0].type !== "kbcard") return;
        const steps: Record<string, [-1 | 0 | 1, -1 | 0 | 1]> = {
          ArrowLeft: [-1, 0],
          ArrowRight: [1, 0],
          ArrowUp: [0, -1],
          ArrowDown: [0, 1],
        };
        if (e.key === "Enter" && !e.altKey && !e.shiftKey) {
          act(() => s.addKanbanCard({ afterId: id }));
        } else if (e.altKey && steps[e.key]) {
          const [dx, dy] = steps[e.key];
          // Right is the next column in a left-to-right board, the one
          // before in a right-to-left page.
          const flip = dx !== 0 && document.dir === "rtl" ? -1 : 1;
          act(() => s.stepKanbanCard(id, (dx * flip) as -1 | 0 | 1, dy));
        }
        return;
      }
      if (e.key === "Tab" && !e.altKey && !e.shiftKey) {
        act(() => s.addMindmapNode({ parentId: id }));
      } else if (e.key === "Enter" && !e.altKey && !e.shiftKey) {
        act(() => s.addMindmapNode({ afterId: id }));
      } else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
        act(() => s.moveMindmapNode(id, e.key === "ArrowUp" ? -1 : 1));
      }
    };
    window.addEventListener("keydown", onMindmapKey, true);
    return () => window.removeEventListener("keydown", onMindmapKey, true);
  }, []);

  const booted = useGraphStore((s) => s.booted);
  const paletteOpen = useLayoutStore((s) => s.paletteOpen);
  const sideOpen = useLayoutStore((s) => s.sideOpen);
  const sideWidth = useLayoutStore((s) => s.sideWidth);
  const paletteHidden = useLayoutStore((s) => s.paletteHidden);
  const sideHidden = useLayoutStore((s) => s.sideHidden);
  const closeDrawers = useLayoutStore((s) => s.closeDrawers);
  const sideRef = useRef<HTMLElement>(null);
  const t = useT();

  return (
    <ReactFlowProvider>
      {!booted && (
        <div className="splash">
          <img src="./logo.svg" alt="" className="splash-mark" />
          <div className="splash-name">Archyne</div>
          <div className="splash-sub">{t("app.loading")}</div>
        </div>
      )}
      <div className="app">
        <Toolbar />
        <StorageWarning />
        <div
          className={`main${paletteOpen ? " palette-open" : ""}${sideOpen ? " side-open" : ""}${paletteHidden ? " palette-hidden" : ""}${sideHidden ? " side-hidden" : ""}`}
          // Unset until the divider is dragged, so the stylesheet's own
          // responsive widths stay in charge for anyone who never drags it.
          style={
            sideWidth === null ? undefined : ({ "--side-w": `${sideWidth}px` } as CSSProperties)
          }
        >
          <Palette />
          {/* The tab strip belongs to the diagram, not to the window, so it
              spans the canvas column rather than the whole application. */}
          <div className="canvas-column">
            <CanvasView />
            {/* A host binds this window to one of its documents, so a strip
                offering to switch to another is not just spare furniture: the
                one you switched to would be sent back as an edit to the file
                the host still has open. */}
            {!hostOwnsFile() && <DocumentTabs />}
          </div>
          <SideResizer targetRef={sideRef} />
          <aside ref={sideRef} className="side" aria-label={t("panel.sourceAndInspector")}>
            <CodePanel />
            <Suspense fallback={<section className="inspector" />}>
              <Inspector />
            </Suspense>
          </aside>
          {/* Only rendered while a drawer is open, and only reachable at the
              narrow breakpoint where drawers exist. */}
          {(paletteOpen || sideOpen) && (
            <>
              <button
                type="button"
                className="drawer-backdrop"
                aria-label={t("palette.close")}
                onClick={closeDrawers}
              />
              {/* An open drawer covers the canvas, and the only ways out of
                  one were a 47px strip of unmarked backdrop and the toolbar
                  toggle that opened it — neither of which reads as "close".
                  Sits over whichever drawer is open: the side panel is flush
                  with the right edge, the palette with the left. */}
              <button
                type="button"
                className={`drawer-close${sideOpen ? " at-end" : " at-start"}`}
                aria-label={t("palette.close")}
                onClick={closeDrawers}
              >
                <span aria-hidden="true">×</span>
              </button>
            </>
          )}
        </div>
        <StatusAnnouncer />
        <Toasts />
        {presenting && (
          <Suspense fallback={null}>
            <Presentation />
          </Suspense>
        )}
        {showShortcuts && (
          <Suspense fallback={null}>
            <ShortcutsDialog onClose={() => setShowShortcuts(false)} />
          </Suspense>
        )}
        {showPalette && CommandPalette && (
          <CommandPalette onClose={() => setShowPalette(false)} />
        )}
      </div>
    </ReactFlowProvider>
  );
}
