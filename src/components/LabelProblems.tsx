import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { formulaFault, iconAsWritten, iconFault } from "../labelFaults";
import { iconsLike, isNoIcon, labelIconHtml } from "../labelIcons";
import { loadMath } from "../math";
import { labelRuns, textRuns } from "../model/markdownLabel";
import { mathFaultOf, mathVersion, onMath } from "../render/mathBox";
import { useT } from "../i18n";

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** `label` with one icon in place of another, however it was written there. */
function withIcon(label: string, was: string, now: string): string {
  const [name, next] = [was, now].map((ref) => escaped(ref.slice(ref.indexOf(":") + 1)));
  const written = new RegExp(`\\bfa[bklrs]?:fa-${name}(?![\\w-])`, "gi");
  if (written.test(label)) return label.replace(written, iconAsWritten(now));
  return label.replace(new RegExp(`\\bfa-${name}(?![\\w-])`, "gi"), `fa-${next}`);
}

/** `label` with one command of its formulas in place of another. */
function withCommand(label: string, was: string, now: string): string {
  const written = new RegExp(`${escaped(was)}(?![a-zA-Z])`, "g");
  return label.replace(/\$\$[\s\S]+?\$\$/g, (formula) => formula.replace(written, () => now));
}

/**
 * What in a label cannot be drawn, under the field it is typed in: an icon by a
 * name there is none of, a formula with a mistake, each with what it may have
 * meant a click away.
 */
export function LabelProblems({
  label,
  markdown = false,
  math = false,
  onFix,
}: {
  label: string;
  markdown?: boolean;
  /** Read as a sequence diagram's text, where only a formula means anything. */
  math?: boolean;
  onFix: (label: string) => void;
}) {
  const t = useT();
  useSyncExternalStore(onMath, mathVersion);
  const [icons, formulas] = useMemo(() => {
    const runs = (math ? textRuns(label, true) : labelRuns(label, markdown)).flat();
    const of = (key: "icon" | "math") => [...new Set(runs.flatMap((r) => r[key] ?? []))];
    return [of("icon"), of("math")];
  }, [label, markdown, math]);

  /** The icons there are none of, each with those nearest to it. */
  const [near, setNear] = useState<Record<string, string[]>>({});
  useEffect(() => {
    let alive = true;
    if (formulas.length > 0) void loadMath(formulas).catch(() => {});
    void (async () => {
      const found: Record<string, string[]> = {};
      for (const ref of icons) {
        await labelIconHtml(ref);
        if (isNoIcon(ref)) found[ref] = await iconsLike(ref);
      }
      if (alive) setNear(found);
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, [icons, formulas]);

  const problems = [
    ...icons
      .filter((ref) => near[ref])
      .map((ref) => ({
        key: ref,
        said: iconFault(ref, [], t),
        fixes: near[ref].map((to) => [iconAsWritten(to), withIcon(label, ref, to)]),
      })),
    ...formulas.flatMap((tex) => {
      const fault = mathFaultOf(tex);
      if (!fault) return [];
      return {
        key: tex,
        said: formulaFault({ ...fault, like: [] }, t),
        fixes: fault.like.map((to) => [to, withCommand(label, fault.at, to)]),
      };
    }),
  ];

  // There from the start and empty, or a screen reader says nothing of what
  // comes into it.
  return (
    <div className="label-problems" role="status">
      {problems.map(({ key, said, fixes }) => (
        <p key={key}>
          {said}
          {fixes.map(([to, fixed]) => (
            <button key={to} type="button" className="mini" onClick={() => onFix(fixed)}>
              {t("fault.use", { name: to })}
            </button>
          ))}
        </p>
      ))}
    </div>
  );
}
