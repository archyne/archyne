import { Fragment, memo, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { labelRuns, textRuns, type Run } from "../model/markdownLabel";
import { readMath } from "../math/read";
import { MATH_EM, mathBox, mathFaultOf, mathVersion, onMath } from "../render/mathBox";
import { formulaFault, iconFault } from "../labelFaults";
import { useT } from "../i18n";

/**
 * A Font Awesome icon among a label's words, or a mark in its place when there
 * is none by that name: the picture has nothing there, and here is where it can
 * be put right. `memo` for `IconView`'s reason.
 */
const LabelIcon = memo(function LabelIcon({ name }: { name: string }) {
  const t = useT();
  const [html, setHtml] = useState("");
  const [wrong, setWrong] = useState(false);
  useEffect(() => {
    let alive = true;
    void import("../labelIcons")
      .then(async ({ labelIconHtml, isNoIcon }) => {
        const svg = await labelIconHtml(name);
        if (!alive) return;
        setHtml(svg);
        setWrong(isNoIcon(name));
      })
      // Offline and never seen before: the words are there without it.
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [name]);
  const markup = useMemo(() => ({ __html: html }), [html]);
  if (wrong) {
    const said = iconFault(name, [], t);
    return (
      <span className="label-icon label-wrong" role="img" aria-label={said} title={said} />
    );
  }
  return <span className="label-icon" aria-hidden="true" dangerouslySetInnerHTML={markup} />;
});

/**
 * A formula: its TeX until it has been read, and for good if it cannot be —
 * marked then, and with the reason under the pointer.
 */
const Formula = memo(function Formula({ tex }: { tex: string }) {
  const t = useT();
  useSyncExternalStore(onMath, mathVersion);
  useEffect(() => {
    void readMath([tex]).catch(() => {});
  }, [tex]);
  const box = mathBox(tex);
  const markup = useMemo(() => ({ __html: box?.markup ?? "" }), [box]);
  if (!box) {
    const fault = mathFaultOf(tex);
    if (!fault) return `$$${tex}$$`;
    return (
      <span className="label-wrong" title={formulaFault(fault, t)}>
        {`$$${tex}$$`}
      </span>
    );
  }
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
