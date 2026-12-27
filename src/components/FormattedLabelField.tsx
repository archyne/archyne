import { useRef } from "react";
import { labelToText, textToLabel } from "../model/label";
import { emphasisKey, toggleEmphasis } from "../model/emphasis";
import { useT } from "../i18n";
import { InsertIcon, LabelProblems } from "./LabelTools";
import { useInsertIcon } from "./useInsertIcon";

/**
 * The inspector's label field for a flowchart node or connection, which can
 * be a Mermaid markdown string.
 *
 * Ctrl+B and Ctrl+I bold and italicise the selection and make the label a
 * markdown string; the checkbox below says which it is, and switches. Off,
 * the `**` stay in the text as characters, which is what every renderer will
 * then print — the reader's call, not ours to second-guess.
 */
export function FormattedLabelField({
  label,
  markdown,
  multiline,
  onChange,
}: {
  label: string;
  markdown: boolean;
  multiline: boolean;
  onChange: (patch: { label?: string; markdown?: boolean }) => void;
}) {
  const t = useT();
  const field = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const text = multiline ? labelToText(label, markdown) : label;
  const toLabel = (value: string) => (multiline ? textToLabel(value, markdown) : value);

  const icon = useInsertIcon(text, (next) => onChange({ label: toLabel(next) }));

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement | HTMLInputElement>) => {
    const emphasis = emphasisKey(e);
    if (!emphasis) return;
    e.preventDefault();
    const el = e.currentTarget;
    const next = toggleEmphasis(
      el.value,
      el.selectionStart ?? 0,
      el.selectionEnd ?? 0,
      emphasis,
    );
    onChange({
      label: multiline ? textToLabel(next.value, true) : next.value,
      ...(markdown ? {} : { markdown: true }),
    });
    requestAnimationFrame(() => field.current?.setSelectionRange(next.start, next.end));
  };

  const switchTo = (on: boolean) => {
    // Lines travel with the switch: a markdown string holds them as newlines,
    // a plain label as `<br>`.
    const lines = labelToText(label, markdown);
    onChange({ markdown: on, label: multiline ? textToLabel(lines, on) : label });
  };

  return (
    <>
      <label>
        {t("insp.label")}
        {multiline ? (
          <textarea
            ref={field}
            id="inspector-label"
            className="label-field"
            rows={text.split("\n").length}
            value={text}
            onSelect={icon.onSelect}
            onKeyDown={onKeyDown}
            onChange={(e) => onChange({ label: toLabel(e.target.value) })}
            // Trimming waits for the blur: the field is controlled, and a trim
            // per keystroke ate the space between two words (see label.ts).
            onBlur={(e) => {
              const next = toLabel(e.target.value.trim());
              if (next !== label) onChange({ label: next });
            }}
          />
        ) : (
          <input
            ref={field}
            id="inspector-label"
            value={text}
            onSelect={icon.onSelect}
            onKeyDown={onKeyDown}
            onChange={(e) => onChange({ label: e.target.value })}
          />
        )}
      </label>
      <LabelProblems
        label={label}
        markdown={markdown}
        onFix={(fixed) => onChange({ label: fixed })}
      />
      <InsertIcon onPick={icon.insert} />
      <label className="check" title={t("insp.formattedHint")}>
        <input
          type="checkbox"
          checked={markdown}
          onChange={(e) => switchTo(e.target.checked)}
        />
        {t("insp.formatted")}
      </label>
    </>
  );
}
