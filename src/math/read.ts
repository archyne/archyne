/**
 * How a formula gets read, for whoever draws labels: with KaTeX, brought in by
 * the first diagram that has one. Importing this is what turns formulas on.
 */
import { setMathReader } from "../render/mathBox";

export const readMath = (formulas: string[]): Promise<void> =>
  import("./index").then(({ loadMath }) => loadMath(formulas));

// Whatever is laid out by the size of its labels asks for them as it is parsed.
setMathReader(readMath);
