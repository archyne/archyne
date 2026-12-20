import { useState } from "react";
import { Modal } from "./Modal";
import { useT } from "../i18n";
import { toast } from "../toast";
import { bundle, saveBlob, workspaceDiagrams, type BundleFormat } from "../exportAll";
import "./exportAll.css";

/** "Export all diagrams": pick one of the two formats, and save. */
export function ExportAllDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [format, setFormat] = useState<BundleFormat>("markdown");
  const diagrams = workspaceDiagrams();

  const save = () => {
    const file = bundle(format, diagrams);
    saveBlob(file.name, file.data);
    toast("toast.exportedAll", "info", { count: String(diagrams.length) });
    onClose();
  };

  return (
    <Modal title={t("exportAll.title")} onClose={onClose}>
      <div className="modal-body stacked">
        <p className="field-hint">{t("exportAll.count", { count: String(diagrams.length) })}</p>
        <fieldset className="export-all-formats">
          <legend className="visually-hidden">{t("exportAll.format")}</legend>
          {(["markdown", "zip"] as const).map((f) => (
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
        <button className="primary" disabled={diagrams.length === 0} onClick={save}>
          {t("exportAll.save")}
        </button>
      </div>
    </Modal>
  );
}
