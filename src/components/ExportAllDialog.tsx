import { useState } from "react";
import { Modal } from "./Modal";
import { useT } from "../i18n";
import { toast } from "../toast";
import { bundle, saveBlob, workspaceDiagrams, type BundleFormat } from "../exportAll";
import "./exportAll.css";

/** "Export all diagrams": pick one of the formats, and save. */
export function ExportAllDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [format, setFormat] = useState<BundleFormat>("markdown");
  const diagrams = workspaceDiagrams();

  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const { name, data, left } = await bundle(format, diagrams);
      saveBlob(name, data);
      const count = String(diagrams.length - left.length);
      if (left.length === 0) toast("toast.exportedAll", "info", { count });
      else toast("toast.exportedSome", "error", { count, names: left.join(", ") });
      onClose();
    } catch (err) {
      const names = err instanceof Error ? err.message : String(err);
      toast("toast.exportedSome", "error", { count: "0", names });
      setBusy(false);
    }
  };

  return (
    <Modal title={t("exportAll.title")} onClose={onClose}>
      <div className="modal-body stacked">
        <p className="field-hint">{t("exportAll.count", { count: String(diagrams.length) })}</p>
        <fieldset className="export-all-formats">
          <legend className="visually-hidden">{t("exportAll.format")}</legend>
          {(["markdown", "zip", "pptx", "drawio"] as const).map((f) => (
            <div key={f} className="export-all-format">
              <label>
                <input
                  type="radio"
                  name="export-all-format"
                  value={f}
                  checked={format === f}
                  aria-describedby={`export-all-${f}-hint`}
                  onChange={() => setFormat(f)}
                />
                {t(`exportAll.${f}`)}
              </label>
              <p id={`export-all-${f}-hint`} className="field-hint">
                {t(`exportAll.${f}Hint`)}
              </p>
            </div>
          ))}
        </fieldset>
      </div>
      <div className="modal-actions">
        <button onClick={onClose}>{t("common.cancel")}</button>
        <button
          className="primary"
          disabled={busy || diagrams.length === 0}
          onClick={() => void save()}
        >
          {t("exportAll.save")}
        </button>
      </div>
    </Modal>
  );
}
