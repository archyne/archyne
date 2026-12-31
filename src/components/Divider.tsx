import { useEffect, useRef, useState } from "react";

/** One arrow press; Shift makes it a stride. */
const STEP = 16;
const BIG_STEP = 64;

interface DividerProps {
  /** `x` is an upright bar that sets a width, `y` a level one that sets a height. */
  axis: "x" | "y";
  className: string;
  label: string;
  hint: string;
  /** Said while the drag lasts, on `body`: the cursor is the whole window's. */
  bodyClass: string;
  /** What to watch for a change of size nobody dragged. Called once, mounted. */
  observed: (divider: HTMLElement) => (Element | null)[];
  /**
   * The size of the part after the divider, right now.
   *
   * Asked for in every handler rather than read from state, which the observer
   * updates a frame late: two arrow presses in a row would both start from the
   * same number and the second would do nothing.
   */
  measure: (divider: HTMLElement) => number;
  min: number;
  max: (divider: HTMLElement) => number;
  onSize: (px: number, divider: HTMLElement) => void;
  onReset: () => void;
}

/**
 * A divider between two parts of the window, the second of which it sizes.
 *
 * A real `role="separator"` with a value, not a bare div with a mousedown
 * handler: what it sizes is a code editor and a form, and "give this one more
 * room" is exactly the thing someone who cannot use a mouse also wants. Arrow
 * keys move it, Home or End put it back, and so does a double-click.
 *
 * The size is measured from the page rather than read from the store, because
 * until the first drag there is no stored size — it is whatever the stylesheet
 * chose, and a drag has to continue from that number instead of jumping to a
 * default.
 */
export function Divider(props: DividerProps) {
  const { axis, bodyClass, min, onReset } = props;
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ now: 0, max: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef<{ at: number; size: number; moved: boolean } | null>(null);
  // The effect below outlives a render, and must not start over at each one.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const divider = ref.current;
    if (!divider) return;
    // Observed rather than derived: the part is only sometimes the size the
    // store holds — before the first drag, and at the breakpoints, the
    // stylesheet decides — and the announced value has to be the real one.
    const read = () => {
      const now = Math.round(latest.current.measure(divider));
      const max = Math.round(latest.current.max(divider));
      setSize((was) => (was.now === now && was.max === max ? was : { now, max }));
    };
    read();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(read);
    for (const el of latest.current.observed(divider)) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    // The pointer is captured here, but the cursor and the text selection are
    // the whole window's business for as long as the drag lasts.
    if (!dragging) return;
    document.body.classList.add(bodyClass);
    return () => document.body.classList.remove(bodyClass);
  }, [dragging, bodyClass]);

  // In Arabic the whole layout mirrors, so the panel is on the left and the
  // pointer has to travel the other way to widen it. Up is up everywhere.
  const mirrored = () => axis === "x" && document.documentElement.dir === "rtl";
  const along = (e: React.PointerEvent) => (axis === "x" ? e.clientX : e.clientY);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragStart.current = { at: along(e), size: props.measure(e.currentTarget), moved: false };
    setDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const from = dragStart.current;
    if (!from) return;
    const moved = along(e) - from.at;
    // A click is not a drag: it must not fix a size nobody chose.
    if (moved === 0 && !from.moved) return;
    from.moved = true;
    props.onSize(from.size + (mirrored() ? moved : -moved), e.currentTarget);
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStart.current) return;
    dragStart.current = null;
    setDragging(false);
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? BIG_STEP : STEP;
    const [grow, shrink] =
      axis === "y"
        ? ["ArrowUp", "ArrowDown"]
        : mirrored()
          ? ["ArrowRight", "ArrowLeft"]
          : ["ArrowLeft", "ArrowRight"];
    const now = props.measure(e.currentTarget);
    if (e.key === grow) props.onSize(now + step, e.currentTarget);
    else if (e.key === shrink) props.onSize(now - step, e.currentTarget);
    else if (e.key === "Home" || e.key === "End") onReset();
    else return;
    e.preventDefault();
    // The arrows also move what is selected on the canvas, by a listener on
    // the window: a key that moved the divider is not for that one too.
    e.stopPropagation();
  };

  return (
    // A focusable separator carrying a value is the ARIA window-splitter
    // pattern, and it is what a resize handle is; the rules below only know
    // the decorative kind of separator, which has neither.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={ref}
      className={`${props.className}${dragging ? " dragging" : ""}`}
      role="separator"
      aria-orientation={axis === "x" ? "vertical" : "horizontal"}
      aria-label={props.label}
      aria-valuenow={size.now}
      aria-valuemin={min}
      aria-valuemax={size.max}
      title={props.hint}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- see above
      tabIndex={0}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onDoubleClick={() => onReset()}
      onKeyDown={onKeyDown}
    />
  );
}
