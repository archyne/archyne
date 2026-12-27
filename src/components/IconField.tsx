import { lazy, Suspense, useState } from "react";
import { useT } from "../i18n";
import { IconView } from "./ArchView";

const IconPicker = lazy(() => import("./IconPicker").then((m) => ({ default: m.IconPicker })));

/** The icon field's companion: shows what is set, opens the picker. */
export function IconField({
  value,
  onChange,
  asImage = false,
}: {
  value: string | undefined;
  onChange: (icon: string) => void;
  asImage?: boolean;
}) {
  const t = useT();
  const [picking, setPicking] = useState(false);

  return (
    <>
      <button type="button" className="mini icon-choose" onClick={() => setPicking(true)}>
        <span className="icon-choose-preview" aria-hidden="true">
          {/* In image mode the value is a URL, not a name the icon
              collections know — so it is drawn as the picture it is, rather
              than looked up and silently coming back blank. */}
          {value ? (
            asImage ? (
              <img className="icon-choose-img" src={value} alt="" width={14} height={14} />
            ) : (
              <IconView name={value} size={14} />
            )
          ) : null}
        </span>
        {t("iconPicker.choose")}
      </button>
      {picking && (
        <Suspense fallback={null}>
          <IconPicker
            current={value}
            asImage={asImage}
            onPick={onChange}
            onClose={() => setPicking(false)}
          />
        </Suspense>
      )}
    </>
  );
}
