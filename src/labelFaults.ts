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

/**
 * Mermaid's error, or something better to say. It refuses a whole diagram for
 * one formula, and names neither the formula nor where it is.
 */
export async function explainRenderError(error: unknown, code: string): Promise<string> {
  const message = error instanceof Error ? error.message : String(error);
  if (!message.includes("KaTeX")) return message;
  const faults = await import("./math")
    .then(({ mathFaultsIn }) => mathFaultsIn(code))
    .catch(() => []);
  if (faults.length === 0) return message;
  return faults
    .map(({ line, tex, fault }) =>
      say("fault.line", { line, formula: `$$${tex}$$`, reason: formulaFault(fault) }),
    )
    .join("\n");
}
