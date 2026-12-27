import { Fragment, memo, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { labelRuns, textRuns, type Run } from "../model/markdownLabel";
import { MATH_EM, mathBox, mathVersion, onMath, setMathReader } from "../render/mathBox";

const readMath = (formulas: string[]) =>
  import("../math").then(({ loadMath }) => loadMath(formulas));
setMathReader(readMath);

/** A Font Awesome icon among a label's words. `memo` for `IconView`'s reason. */
const LabelIcon = memo(function LabelIcon({ name }: { name: string }) {
  const [html, setHtml] = useState("");
  useEffect(() => {
    let alive = true;
    void import("../labelIcons")
      .then(({ labelIconHtml }) => labelIconHtml(name))
      .then((svg) => alive && setHtml(svg))
      // Offline and never seen before: the words are there without it.
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [name]);
  const markup = useMemo(() => ({ __html: html }), [html]);
  return <span className="label-icon" aria-hidden="true" dangerouslySetInnerHTML={markup} />;
});

/** A formula: its TeX until it has been read, and for good if it cannot be. */
const Formula = memo(function Formula({ tex }: { tex: string }) {
  useSyncExternalStore(onMath, mathVersion);
  useEffect(() => {
    void readMath([tex]).catch(() => {});
  }, [tex]);
  const box = mathBox(tex);
  const markup = useMemo(() => ({ __html: box?.markup ?? "" }), [box]);
  if (!box) return `$$${tex}$$`;
  const height = box.ascent + box.descent;
  return (
    <svg
      className="label-math"
      role="img"
      aria-label={tex}
      style={{
        width: `${box.width}em`,
        height: `${height}em`,
        verticalAlign: `${-box.descent}em`,
      }}
      viewBox={[0, -box.ascent, box.width, height].map((v) => v * MATH_EM).join(" ")}
      // Drawn by `src/math/layout.ts`, which escapes the one thing in it that
      // comes from the diagram: the letters.
      dangerouslySetInnerHTML={markup}
    />
  );
});

/** One piece of a line, inside whatever elements say how it looks. */
function Piece({ run }: { run: Run }) {
  if (run.icon) return <LabelIcon name={run.icon} />;
  let piece: React.ReactNode = run.math ? <Formula tex={run.math} /> : run.text;
  if (run.code) piece = <code>{piece}</code>;
  if (run.small) piece = <small>{piece}</small>;
  if (run.italic) piece = <em>{piece}</em>;
  if (run.bold) piece = <strong>{piece}</strong>;
  if (run.strike) piece = <s>{piece}</s>;
  if (run.underline) piece = <u>{piece}</u>;
  if (run.color) piece = <span style={{ color: run.color }}>{piece}</span>;
  if (run.mark) piece = <mark>{piece}</mark>;
  if (run.script === "sub") piece = <sub>{piece}</sub>;
  if (run.script === "sup") piece = <sup>{piece}</sup>;
  return piece;
}

/**
 * A label's text, line by line, with the bold, the colours, the icons and the
 * formulas Mermaid would draw in it. Built from strings, never from the
 * diagram's own markup: see `model/label.ts` and `model/labelMarkup.ts`.
 *
 * `math` is for the text of a sequence diagram, which is not a label: there
 * only a formula means anything, and a tag is the characters it is made of.
 */
export function Label({
  text,
  markdown = false,
  math = false,
}: {
  text: string;
  markdown?: boolean;
  math?: boolean;
}) {
  const lines = math ? textRuns(text, true) : labelRuns(text, markdown);
  return (
    <>
      {lines.map((runs, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {runs.map((run, j) => (
            <Piece key={j} run={run} />
          ))}
        </Fragment>
      ))}
    </>
  );
}
