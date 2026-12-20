import { Fragment } from "react";
import { labelRuns } from "../model/markdownLabel";

/**
 * A label's text, line by line — and, for a Mermaid markdown string, with its
 * bold and italic drawn as `<strong>` and `<em>`. Built from strings, never
 * from markup: see `model/label.ts` and `model/markdownLabel.ts`.
 */
export function Label({ text, markdown = false }: { text: string; markdown?: boolean }) {
  const lines = labelRuns(text, markdown);
  return (
    <>
      {lines.map((runs, i) => (
        <Fragment key={i}>
          {i > 0 && <br />}
          {runs.map((run, j) => {
            let piece: React.ReactNode = run.text;
            if (run.italic) piece = <em>{piece}</em>;
            if (run.bold) piece = <strong>{piece}</strong>;
            return <Fragment key={j}>{piece}</Fragment>;
          })}
        </Fragment>
      ))}
    </>
  );
}
