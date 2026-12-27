import { lazy, Suspense, useState } from "react";
import { hasMarkup } from "../model/labelMarkup";
import { useT } from "../i18n";

const LabelIconPicker = lazy(() =>
  import("./LabelIconPicker").then((m) => ({ default: m.LabelIconPicker })),
);
const Problems = lazy(() =>
  import("./LabelProblems").then((m) => ({ default: m.LabelProblems })),
);

/** What is wrong in a label, for the few that hold anything that could be. */
export function LabelProblems(props: React.ComponentProps<typeof Problems>) {
  if (!hasMarkup(props.label)) return null;
  return (
    <Suspense fallback={null}>
      <Problems {...props} />
    </Suspense>
  );
}

/** The button under a label's field that opens the icons: see `useInsertIcon`. */
export function InsertIcon({ onPick }: { onPick: (icon: string) => void }) {
  const t = useT();
  const [picking, setPicking] = useState(false);
  return (
    <div className="icon-actions">
      <button type="button" className="mini" onClick={() => setPicking(true)}>
        {t("labelIcon.insert")}
      </button>
      {picking && (
        <Suspense fallback={null}>
          <LabelIconPicker onPick={onPick} onClose={() => setPicking(false)} />
        </Suspense>
      )}
    </div>
  );
}
