import { Children, cloneElement, isValidElement, type ReactNode } from "react";
import { useHand, type Hand } from "./useHand";

type Props = Record<string, unknown> & { children?: ReactNode; style?: React.CSSProperties };

/**
 * SVG elements, their borders and lines gone over by hand: what `sketchMarkup`
 * does to an export. Only elements that are here as they are, not those another
 * component makes.
 */
export function ByHand({ id, children }: { id: string; children: ReactNode }) {
  const hand = useHand();
  return hand ? over(children, id, hand) : children;
}

function over(children: ReactNode, id: string, hand: Hand): ReactNode {
  return Children.map(children, (child, i) => {
    if (!isValidElement<Props>(child) || typeof child.type !== "string") return child;
    const props = child.props;
    const seed = `${id}.${i}`;
    if (child.type === "g") return cloneElement(child, {}, over(props.children, seed, hand));
    const drawn = hand.sketchElement(child.type, (name) => props[name], seed);
    if (!drawn) return child;
    const {
      transform,
      className,
      stroke,
      strokeWidth,
      strokeDasharray,
      markerEnd,
      markerStart,
    } = props as React.SVGProps<SVGPathElement>;
    const line = (
      <path
        {...{ transform, className, strokeWidth, strokeDasharray, markerEnd, markerStart }}
        d={drawn.d}
        stroke={stroke ?? (className === "hb" ? "var(--text)" : undefined)}
        style={{
          ...props.style,
          fill: "none",
          strokeLinecap: "round",
          ...(drawn.closed ? { strokeWidth: 1.3, pointerEvents: "none" } : {}),
        }}
      />
    );
    return drawn.closed ? (
      <>
        {cloneElement(child, { style: { ...props.style, stroke: "none" } })}
        {line}
      </>
    ) : (
      line
    );
  });
}
