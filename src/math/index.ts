/**
 * The formulas in a diagram's labels, read by KaTeX and left drawn in
 * `render/mathBox.ts` for the canvas and the renderer to pick up.
 *
 * KaTeX comes only when there is a formula to read. It is the one Mermaid draws
 * them with, so the two agree on what is a formula and what is a mistake.
 */
import { mathKnown, setMathBoxes, type MathBox } from "../render/mathBox";
import { layoutMath } from "./layout";

const pending = new Map<string, Promise<void>>();

function drawn(katex: typeof import("katex").default, tex: string): MathBox | null {
  try {
    const markup = katex.renderToString(tex, {
      output: "mathml",
      displayMode: true,
      throwOnError: true,
      strict: "ignore",
      // Diagram text is untrusted: no links, no HTML, no outsize boxes.
      trust: false,
      maxSize: 20,
      maxExpand: 500,
    });
    const math = new DOMParser()
      .parseFromString(markup, "text/html")
      .getElementsByTagName("math")[0];
    return math ? layoutMath(math) : null;
  } catch {
    // Said wrong, it is shown as it was written, which is how it gets fixed.
    return null;
  }
}

/** Have these formulas drawn, and say when they are. */
export async function loadMath(formulas: Iterable<string>): Promise<void> {
  const wanted = [...new Set(formulas)].filter((tex) => !mathKnown(tex));
  const fresh = wanted.filter((tex) => !pending.has(tex));
  if (fresh.length > 0) {
    const work = import("katex")
      .then(({ default: katex }) =>
        setMathBoxes(fresh.map((tex) => [tex, drawn(katex, tex)] as const)),
      )
      .finally(() => fresh.forEach((tex) => pending.delete(tex)));
    for (const tex of fresh) pending.set(tex, work);
  }
  await Promise.all(wanted.map((tex) => pending.get(tex)));
}
