import { useEffect, useRef, useState } from "react";
import { Modal } from "./Modal";
import { useT } from "../i18n";
import { useGraphStore } from "../store";
import { canCopyImage } from "../dataUrl";
import {
  buildExport,
  copyExport,
  downloadDataUrl,
  pdfFromPng,
  previewOptions,
  DEFAULT_EXPORT_OPTIONS,
  FORMAT_INFO,
  isMotion,
  isOffice,
  type ExportOptions,
} from "../export";

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const nodes = useGraphStore((s) => s.nodes);
  const edges = useGraphStore((s) => s.edges);
  const kind = useGraphStore((s) => s.kind);
  const classDefs = useGraphStore((s) => s.classDefs);
  const seqItems = useGraphStore((s) => s.seqItems);
  const code = useGraphStore((s) => s.code);
  const [opts, setOpts] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [preview, setPreview] = useState("");
  /** What the preview was drawn with: for a moment after a change, not what is chosen. */
  const [drawn, setDrawn] = useState<ExportOptions | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  /** How much of a GIF or a video is made, while it is. */
  const [made, setMade] = useState<number | null>(null);
  const making = useRef<AbortController | null>(null);
  useEffect(() => () => making.current?.abort(), []);

  const set = (patch: Partial<ExportOptions>) => {
    // What is being made is not what is asked for any more.
    making.current?.abort();
    setMade(null);
    setOpts((o) => ({ ...o, ...patch }));
  };

  useEffect(() => {
    let alive = true;
    // Flip to "busy" only once the debounce actually fires, so rapid option
    // changes keep showing the last preview instead of flashing a spinner.
    const t = setTimeout(() => {
      if (!alive) return;
      setBusy(true);
      setError(null);
      // A PDF cannot go in an <img>, so the preview is the image that will be
      // placed on the page. The paper is applied when the button is pressed.
      buildExport(previewOptions(opts), nodes, code, { edges, kind, classDefs, seqItems })
        .then((url) => {
          if (!alive) return;
          setPreview(url);
          setDrawn(opts);
          setBusy(false);
        })
        .catch((err: unknown) => {
          if (!alive) return;
          setError(err instanceof Error ? err.message : String(err));
          setBusy(false);
        });
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [opts, nodes, edges, kind, classDefs, seqItems, code]);

  const office = isOffice(opts.format);
  const moving = isMotion(opts.format);
  /** Made when the button is pressed, and not by the preview. */
  const filmed = opts.format === "gif" || opts.format === "mp4";

  const failed = (err: unknown) => setError(err instanceof Error ? err.message : String(err));

  const doExport = () => {
    if (!preview) return onClose();
    const { extension } = FORMAT_INFO[opts.format];
    const deliver = (url: string) => {
      downloadDataUrl(url, `diagram.${extension}`);
      onClose();
    };
    if (made !== null) return;
    const shown = drawn === opts;
    if (shown && opts.format !== "pdf" && !office && !filmed) return deliver(preview);
    making.current?.abort();
    setBusy(true);
    if (filmed) setMade(0);
    const { signal } = (making.current = new AbortController());
    const file =
      office || filmed || !shown
        ? buildExport(
            opts,
            nodes,
            code,
            { edges, kind, classDefs, seqItems },
            { signal, progress: setMade },
          )
        : pdfFromPng(preview, opts);
    file
      .then((url) => signal.aborted || deliver(url))
      .catch((err: unknown) => {
        if (signal.aborted) return;
        failed(err);
        setBusy(false);
        setMade(null);
      });
  };

  const doCopy = () => {
    if (!preview) return;
    const graph = { edges, kind, classDefs, seqItems };
    (drawn === opts
      ? Promise.resolve(preview)
      : buildExport(previewOptions(opts), nodes, code, graph)
    )
      .then(copyExport)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(failed);
  };

  return (
    <Modal title={t("export.title")} onClose={onClose}>
      <div className="modal-body">
        <div className="export-opts">
          {!office && !moving && (
            <label>
              {t("export.source")}
              <select
                value={opts.source}
                onChange={(e) => set({ source: e.target.value as ExportOptions["source"] })}
              >
                <option value="canvas">{t("export.sourceCanvas")}</option>
                <option value="mermaid">{t("export.sourceMermaid")}</option>
              </select>
            </label>
          )}
          <label>
            {t("export.format")}
            <select
              value={opts.format}
              onChange={(e) => {
                const format = e.target.value as ExportOptions["format"];
                // A slide and a draw.io page are white, until they are asked not to be.
                set({
                  format,
                  ...((isOffice(format) && !office && opts.background === "dark") ||
                  // A GIF has no half-clear edges, and a video no clear ground at all.
                  (/gif|mp4/.test(format) && opts.background === "transparent")
                    ? { background: "light" }
                    : {}),
                });
              }}
            >
              <option value="png">{t("export.formatPng")}</option>
              <option value="svg">{t("export.formatSvg")}</option>
              <option value="pdf">{t("export.formatPdf")}</option>
              <option value="pptx">{t("export.formatPptx")}</option>
              <option value="drawio">{t("export.formatDrawio")}</option>
              <option value="gif">{t("export.formatGif")}</option>
              <option value="svg-motion">{t("export.formatMotion")}</option>
              {typeof VideoEncoder === "function" && (
                <option value="mp4">{t("export.formatMp4")}</option>
              )}
            </select>
          </label>
          {moving && (
            <>
              <label>
                {t("export.motion")}
                <select
                  value={opts.motion.what}
                  onChange={(e) =>
                    set({
                      motion: {
                        ...opts.motion,
                        what: e.target.value as ExportOptions["motion"]["what"],
                      },
                    })
                  }
                >
                  <option value="build">{t("export.motionBuild")}</option>
                  {edges.length > 0 && <option value="flow">{t("export.motionFlow")}</option>}
                </select>
              </label>
              {opts.motion.what === "build" && (
                <label>
                  {t("export.motionStep")}
                  <select
                    value={opts.motion.step}
                    onChange={(e) =>
                      set({ motion: { ...opts.motion, step: Number(e.target.value) } })
                    }
                  >
                    {[700, 1200, 2000, 3000].map((ms) => (
                      <option key={ms} value={ms}>
                        {new Intl.NumberFormat(document.documentElement.lang || "en", {
                          style: "unit",
                          unit: "second",
                        }).format(ms / 1000)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          {opts.format === "pdf" && (
            <label>
              {t("export.page")}
              <select
                value={opts.page}
                onChange={(e) => set({ page: e.target.value as ExportOptions["page"] })}
              >
                <option value="fit">{t("export.pageFit")}</option>
                <option value="a4">{t("export.pageA4")}</option>
                <option value="letter">{t("export.pageLetter")}</option>
              </select>
            </label>
          )}
          <label>
            {t("export.background")}
            <select
              value={opts.background}
              onChange={(e) =>
                set({ background: e.target.value as ExportOptions["background"] })
              }
            >
              <option value="dark">{t("export.bgDark")}</option>
              <option value="light">{t("export.bgLight")}</option>
              {!filmed && <option value="transparent">{t("export.bgTransparent")}</option>}
            </select>
          </label>
          {!office && !moving && opts.source === "mermaid" && (
            <label>
              {t("export.mermaidTheme")}
              <select
                value={opts.theme}
                onChange={(e) => set({ theme: e.target.value as ExportOptions["theme"] })}
              >
                <option value="dark">dark</option>
                <option value="default">default</option>
                <option value="neutral">neutral</option>
                <option value="forest">forest</option>
                <option value="base">base</option>
              </select>
            </label>
          )}
          {!opts.format.startsWith("svg") && !office && (
            <label>
              {t("export.quality")}
              <select
                value={opts.scale}
                onChange={(e) =>
                  set({ scale: Number(e.target.value) as ExportOptions["scale"] })
                }
              >
                <option value={1}>{t("export.quality1")}</option>
                <option value={2}>{t("export.quality2")}</option>
                <option value={3}>{t("export.quality3")}</option>
              </select>
            </label>
          )}
          {!office && (moving || opts.source === "canvas") && (
            <label>
              {t("export.margin", { padding: opts.padding })}
              <input
                type="range"
                min={0}
                max={160}
                step={8}
                value={opts.padding}
                onChange={(e) => set({ padding: Number(e.target.value) })}
              />
            </label>
          )}
          {opts.format === "pdf" && <p className="field-hint">{t("export.pdfHint")}</p>}
          {office && <p className="field-hint">{t("export.officeHint")}</p>}
          {moving && opts.motion.what === "build" && (
            <p className="field-hint">{t("export.motionHint")}</p>
          )}
        </div>
        {/* The preview is regenerated as options change, so announce the
              outcome rather than leaving it to sighted users only. */}
        <div
          className="export-preview"
          aria-live="polite"
          aria-busy={busy}
          // Drawn to be read on a white page, so shown on one seen through.
          style={
            office
              ? ({ "--checker-a": "#ffffff", "--checker-b": "#e9e9ee" } as React.CSSProperties)
              : undefined
          }
        >
          {error ? (
            <div className="preview-error">{error}</div>
          ) : preview ? (
            <img src={preview} alt={t("export.previewAlt")} className={busy ? "stale" : ""} />
          ) : (
            <div className="palette-hint">{t("export.generating")}</div>
          )}
        </div>
      </div>
      <div className="modal-actions">
        <button onClick={onClose}>{t("export.cancel")}</button>
        {canCopyImage() && !filmed && (
          <button onClick={doCopy} disabled={busy || !!error}>
            {copied
              ? t("export.copied")
              : opts.format.startsWith("svg")
                ? t("export.copyMarkup")
                : t("export.copyImage")}
          </button>
        )}
        {/* While it counts it keeps the focus, and with it Escape. */}
        <button
          className="primary"
          onClick={doExport}
          disabled={(busy && made === null) || !!error}
          aria-disabled={made !== null}
        >
          {made === null
            ? t("export.confirm", { format: FORMAT_INFO[opts.format].extension.toUpperCase() })
            : `${Math.round(made * 100)}%`}
        </button>
      </div>
    </Modal>
  );
}
