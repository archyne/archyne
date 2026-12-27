import { useEffect, useState } from "react";
import { iconAsWritten } from "../labelFaults";
import { searchLabelIcons, type LabelIconChoice } from "../labelIcons";
import { useT } from "../i18n";
import { Modal } from "./Modal";

/**
 * Choosing an icon to put among a label's words.
 *
 * Not `IconPicker`, which chooses the icon a node *is* from the vendors' logos:
 * a label can hold only Font Awesome's, which is what Mermaid reads there.
 */
export function LabelIconPicker({
  onPick,
  onClose,
}: {
  /** Called with the icon as a label writes it: `fa:fa-user`. */
  onPick: (icon: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState<LabelIconChoice[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(
      () => {
        searchLabelIcons(query).then(
          (icons) => {
            if (!alive) return;
            setShown(icons);
            setFailed(false);
          },
          () => alive && setFailed(true),
        );
      },
      query ? 150 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <Modal title={t("labelIcon.title")} onClose={onClose}>
      <div className="modal-body stacked">
        <input
          className="icon-search"
          placeholder={t("labelIcon.search")}
          aria-label={t("palette.search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="icon-picker-scroll">
          <div className="panel-title">
            {t(query.trim() ? "iconPicker.results" : "iconPicker.common")}
          </div>
          <div className="icon-grid">
            {(shown ?? []).map(({ ref, html }) => {
              const name = iconAsWritten(ref);
              return (
                <button
                  key={ref}
                  type="button"
                  className="icon-add label-icon-choice"
                  title={name}
                  aria-label={name}
                  onClick={() => {
                    onPick(name);
                    onClose();
                  }}
                  onMouseEnter={() => setHovered(name)}
                  onFocus={() => setHovered(name)}
                  // Font Awesome's own drawing, from the bundled set.
                  dangerouslySetInnerHTML={{ __html: html }}
                />
              );
            })}
          </div>
          {failed && <p className="field-hint">{t("labelIcon.offline")}</p>}
          {!failed && shown?.length === 0 && (
            <p className="field-hint">{t("labelIcon.nothing")}</p>
          )}
        </div>
        <div className="icon-readout" aria-live="polite">
          {hovered}
        </div>
      </div>
      <div className="modal-actions">
        <button onClick={onClose}>{t("common.cancel")}</button>
      </div>
    </Modal>
  );
}
