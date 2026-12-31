import { useId, useState } from "react";
import { useT } from "../i18n";
import type { NameProblem } from "../model/names";
import { toast } from "../toast";

interface Props {
  /** The node it is the name of: another one starts the field afresh. */
  of: string;
  label: string;
  /** In a row of a list, where the label is only said, and the class places the field. */
  inRow?: string;
  value: string;
  id?: string;
  placeholder?: string;
  /** What is typed, as it would be written. */
  clean?: (typed: string) => string;
  /** Having no name is one of the choices. */
  optional?: boolean;
  /** It has a name that is not the file's to change. */
  fixed?: boolean;
  /** Give it the name. Answers why not, or `false` where nothing came of it. */
  give: (name: string) => NameProblem | null | false | Promise<NameProblem | null | false>;
}

const line = (typed: string) => typed.replace(/\n/g, " ").trim();

/**
 * A name in the inspector that other things go by, so that not every one can
 * be given: finished on Enter or on leaving the field, and, where it cannot
 * be, left there to be put right with the reason under it.
 */
export function NameField(props: Props) {
  return <Field key={`${props.of}\n${props.value}`} {...props} />;
}

function Field(props: Props) {
  const { label, inRow, value, id, placeholder, clean = line, optional, fixed, give } = props;
  const t = useT();
  const said = useId();
  const [wrong, setWrong] = useState<{ why: NameProblem; name: string } | null>(null);

  const finish = async (field: HTMLInputElement) => {
    const to = clean(field.value);
    if (to === value || (!to && !optional)) {
      field.value = value;
      setWrong(null);
      return;
    }
    const why = await give(to);
    if (why === false) field.value = value;
    if (!why) return;
    // Something else was picked, and the field is gone: said where it is seen.
    if (!field.isConnected) return void toast(`name.${why}`, "error", { name: to });
    setWrong({ why, name: to });
    // Enter left the field; a click or a Tab went on to something else.
    if (document.activeElement === document.body) field.focus();
  };

  const input = (
    <input
      id={id}
      className={`name-field ${inRow ?? ""}`}
      aria-label={inRow === undefined ? undefined : label}
      defaultValue={value}
      placeholder={placeholder}
      readOnly={fixed}
      aria-invalid={wrong ? true : undefined}
      aria-describedby={wrong ? said : undefined}
      onChange={() => setWrong(null)}
      onBlur={(e) => void finish(e.currentTarget)}
      onKeyDown={(e) => {
        if (e.key === "Escape") e.currentTarget.value = value;
        if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
      }}
    />
  );
  return (
    <>
      {inRow === undefined ? (
        <label>
          {label}
          {input}
        </label>
      ) : (
        input
      )}
      {wrong && (
        <p id={said} className="name-wrong" role="alert">
          {t(`name.${wrong.why}`, { name: wrong.name })}
        </p>
      )}
    </>
  );
}
