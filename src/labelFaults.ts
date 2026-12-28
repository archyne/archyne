/** What is wrong with something in a label, said in the reader's language. */
import { t as say, type Translate } from "./i18n";
import type { MathFault } from "./render/mathBox";

/** "Did you mean …?", or nothing when there is nothing near it. */
const like = (names: string[], t: Translate): string =>
  names.length > 0 ? ` ${t("fault.like", { like: names.join(", ") })}` : "";

export function formulaFault(fault: MathFault, t: Translate = say): string {
  const { kind, at, message } = fault;
  return t(`fault.${kind}`, { at, message }) + like(fault.like, t);
}

/** An icon as a label writes it: `fa:fa-user`, for the `fa:user` it is known by. */
export const iconAsWritten = (ref: string): string => ref.replace(":", ":fa-");

export function iconFault(ref: string, near: string[] = [], t: Translate = say): string {
  return t("fault.icon", { at: iconAsWritten(ref) }) + like(near.map(iconAsWritten), t);
}

/** What Mermaid says of a diagram it drew all the same. */
export interface RenderWarning {
  code: string;
  message: string;
}

/**
 * What a reader should know of a picture Mermaid drew: the formulas it could
 * not read, which it leaves in the words they were written in. With what is
 * wrong with each and where it is, where that can be told.
 */
export async function explainWarnings(
  warnings: readonly RenderWarning[],
  code: string,
): Promise<string> {
  const said = warnings.filter((w) => w.code === "MATH_ERROR");
  if (said.length === 0) return "";
  const faults = await import("./math")
    .then(({ mathFaultsIn }) => mathFaultsIn(code))
    .catch(() => []);
  if (faults.length === 0) return said.map((w) => w.message).join("\n");
  return faults
    .map(({ line, tex, fault }) =>
      say("fault.line", { line, formula: `$$${tex}$$`, reason: formulaFault(fault) }),
    )
    .join("\n");
}
