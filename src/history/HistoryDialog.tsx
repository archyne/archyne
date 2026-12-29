import { useEffect, useState } from "react";
import { Modal } from "../components/Modal";
import { useWorkspace } from "../workspace";
import { useGraphStore } from "../store";
import { useI18n, useT, type MessageKey } from "../i18n";
import { deleteVersion, listVersions, useHistoryRevision, type Version } from "./versions";
import { restoreVersion, saveVersion } from "./actions";
import { CompareView } from "./CompareView";
import { relativeTime } from "./time";
import "./history.css";

/**
 * Version history: the active document's versions down the side, newest
 * first, and the one picked compared beside them with what is on screen, or
 * with another version — the way a document editor shows its history, list and
 * difference at once.
 *
 * It opens on the newest version that differs from the canvas, since "what
 * changed since then?" is the question that brings people here. A name typed
 * above "Save version" keeps the moment for good; unnamed points are thinned
 * out after the newest sixty.
 */
export function HistoryDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const locale = useI18n((s) => s.locale);
  const docId = useWorkspace((s) => s.activeId);
  const current = useGraphStore((s) => s.code);
  const revision = useHistoryRevision((s) => s.revision);
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  /** The version it is compared with; none is what is on screen. */
  const [against, setAgainst] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let alive = true;
    void listVersions(docId).then((list) => {
      if (!alive) return;
      setVersions(list);
      setNow(Date.now());
    });
    return () => {
      alive = false;
    };
  }, [docId, revision]);

  // "Just now" should not still say so an hour later.
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(tick);
  }, []);

  const absolute = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const labelOf = (v: Version) => v.name ?? t(`history.reason.${v.reason}` as MessageKey);
  // The one picked, or else the newest that is not what is on screen.
  const selected =
    versions?.find((v) => v.id === picked) ??
    versions?.find((v) => v.code !== current) ??
    versions?.[0] ??
    null;
  const at = (v: Version) =>
    t("history.versionAt", { label: labelOf(v), when: absolute.format(v.at) });
  const other = versions?.find((v) => v.id === against && v.id !== selected?.id) ?? null;
  // From the older to the newer whichever was picked first, so that what is
  // marked as added was added. The list has the newest on top.
  const older =
    versions?.find((v) => v === selected || v === other) === selected && other
      ? other
      : selected;
  const newer = !other ? current : older === other ? selected!.code : other.code;

  return (
    <Modal title={t("history.title")} className="import-modal history-modal" onClose={onClose}>
      <div className="modal-body history-body">
        <div className="history-side">
          <form
            className="history-save"
            onSubmit={(e) => {
              e.preventDefault();
              void saveVersion(name).then(() => setName(""));
            }}
          >
            <input
              type="text"
              value={name}
              maxLength={80}
              placeholder={t("history.namePlaceholder")}
              aria-label={t("history.namePlaceholder")}
              onChange={(e) => setName(e.target.value)}
            />
            <button type="submit" className="editor-action">
              {t("history.saveVersion")}
            </button>
          </form>

          <p className="field-hint">{t("history.whenKept")}</p>

          {versions !== null && versions.length === 0 && (
            <p className="palette-hint">{t("history.empty")}</p>
          )}

          <ol className="history-list" aria-label={t("history.title")}>
            {versions?.map((v) => (
              <li
                key={v.id}
                className={[
                  "history-item",
                  v.name ? "named" : "",
                  selected?.id === v.id ? "selected" : "",
                ].join(" ")}
              >
                <button
                  type="button"
                  className="history-open"
                  aria-pressed={selected?.id === v.id}
                  title={t("history.compare")}
                  onClick={() => setPicked(v.id)}
                >
                  <span className="history-label">{labelOf(v)}</span>
                  <time dateTime={new Date(v.at).toISOString()} title={absolute.format(v.at)}>
                    {relativeTime(v.at, now, locale)}
                  </time>
                </button>
                <button
                  type="button"
                  className="history-delete"
                  aria-label={`${t("history.delete")}: ${labelOf(v)}`}
                  title={t("history.delete")}
                  onClick={() => void deleteVersion(v.id)}
                >
                  ×
                </button>
              </li>
            ))}
          </ol>
        </div>

        <div className="history-main">
          {selected && older ? (
            <>
              <div className="compare-pair">
                <h3 className="compare-heading">{at(selected)}</h3>
                <label>
                  {t("history.compareWith")}
                  <select
                    value={other?.id ?? ""}
                    onChange={(e) => setAgainst(e.target.value ? Number(e.target.value) : null)}
                  >
                    <option value="">{t("history.onScreen")}</option>
                    {versions
                      ?.filter((v) => v.id !== selected.id)
                      .map((v) => (
                        <option key={v.id} value={v.id}>
                          {at(v)}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              <CompareView key={older.id} version={older} current={newer} />
            </>
          ) : (
            versions !== null && <p className="palette-hint">{t("history.pick")}</p>
          )}
        </div>
      </div>
      <div className="modal-actions">
        <button onClick={onClose}>{t("common.close")}</button>
        <button
          className="primary"
          disabled={!selected || selected.code === current}
          onClick={() => selected && void restoreVersion(selected).then(onClose)}
        >
          {t("history.restore")}
        </button>
      </div>
    </Modal>
  );
}
