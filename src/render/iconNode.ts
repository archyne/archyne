/**
 * A flowchart node drawn as an icon: `a@{ icon: "logos:aws", form: "circle" }`.
 *
 * The icon, on a plate when the node has a `form`, and the name above or below
 * it, outside the plate. The canvas, the renderer, the measuring and the routing
 * all ask here how large each of them is, so that a line ends where the plate is
 * drawn. The proportions are Mermaid's.
 */
import { isFrameless, type Shape, type ShapeNodeData } from "../model/types";

/** What Mermaid draws an icon at when the file does not say. */
export const ICON_SIZE = 48;
/** An icon is not made smaller than this by dragging. */
const LEAST = 8;

export type IconForm = "circle" | "rounded" | "square";
const FORMS: readonly string[] = ["circle", "rounded", "square"] satisfies IconForm[];

/** What the plate is drawn as, among the flowchart's shapes. */
export const plateShape = (form: IconForm): Shape => (form === "rounded" ? "round" : form);

export const iconFormOf = (data: ShapeNodeData): IconForm | null =>
  data.iconForm && FORMS.includes(data.iconForm) ? (data.iconForm as IconForm) : null;

/** Whether the node is one: with a picture as well, the picture is what is drawn. */
export const isIconNode = (data: ShapeNodeData): boolean => Boolean(data.icon && !data.img);

/** Whether the node has no box, and is as large as the picture and name it shows. */
export const hugsPicture = (data: ShapeNodeData): boolean =>
  isIconNode(data) || Boolean(data.img && isFrameless(data.styles));

const plateFor = (icon: number, form: IconForm | null) =>
  form === null ? icon : form === "circle" ? Math.round(icon * Math.SQRT2) + 40 : icon + 15;

/** The largest icon whose plate fits in `room`. */
export function iconWithin(room: number, form: IconForm | null): number {
  const icon = form === null ? room : form === "circle" ? (room - 40) / Math.SQRT2 : room - 15;
  return Math.max(LEAST, Math.round(icon));
}

export interface IconLook {
  form: IconForm | null;
  /** The side of the icon, and of what it stands on: its own, without a form. */
  icon: number;
  plate: number;
}

/** The icon at its own size, or in `room` when the node has been given one. */
export function iconLook(data: ShapeNodeData, room?: number): IconLook {
  const form = iconFormOf(data);
  const icon =
    room === undefined
      ? Math.max(data.imgWidth ?? ICON_SIZE, data.imgHeight ?? ICON_SIZE)
      : iconWithin(room, form);
  return { form, icon, plate: plateFor(icon, form) };
}
