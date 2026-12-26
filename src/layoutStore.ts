import { create } from "zustand";

/**
 * Drawer state for narrow viewports, the width of the side panel, and which
 * panels are hidden.
 *
 * The three-panel layout is fixed-width (170px palette + canvas + 380px side
 * panel), which leaves nothing for the canvas below roughly 1100px. Under the
 * breakpoint the palette and side panel become overlay drawers instead, so
 * the canvas keeps the full width and either panel is one tap away.
 *
 * Opening one closes the other: on a screen this narrow, two overlays at once
 * would cover the diagram entirely.
 *
 * `sideWidth` is the one part of that the user owns. It stays `null` until
 * somebody drags the divider, and while it is null the stylesheet decides —
 * which is what keeps the responsive steps (380 → 320 → drawer) working for
 * everyone who never touches it.
 *
 * `paletteHidden` and `sideHidden` are the wide layout's: a panel put away to
 * give the canvas its room, and remembered. They are apart from the drawers'
 * `paletteOpen` and `sideOpen` because the defaults are opposite — a column is
 * there until hidden, a drawer is away until opened — and the stylesheet reads
 * them only above the drawer breakpoint, so a panel hidden on a big screen can
 * still be opened on a small one.
 */
const STORAGE_KEY = "graph:layout";

/**
 * Both floors are also written into `.side` in the stylesheet, which is what
 * enforces them at paint time — keep the two in step.
 *
 * Narrower than the first and the code editor is a column of broken lines;
 * past the second, the canvas the app exists for is a sliver.
 */
export const MIN_SIDE_WIDTH = 260;
const MIN_CANVAS_WIDTH = 520;

/**
 * What the panel may be right now, given the window it has to fit in.
 *
 * Used while dragging, so the divider stops where the panel stops instead of
 * banking hundreds of unusable pixels you then have to drag back. A window
 * that later gets narrower is *not* clamped through here: that would rewrite
 * the stored preference, and closing a laptop lid should not cost you the
 * width you chose on the big screen. The stylesheet fits it to the window.
 */
export function clampSideWidth(px: number, viewport = window.innerWidth): number {
  const max = Math.max(viewport - MIN_CANVAS_WIDTH, MIN_SIDE_WIDTH);
  return Math.round(Math.min(Math.max(px, MIN_SIDE_WIDTH), max));
}

interface LayoutState {
  paletteOpen: boolean;
  sideOpen: boolean;
  /** User-chosen width in px, or null to follow the stylesheet. */
  sideWidth: number | null;
  /** The palette's column is put away (wide layout only). */
  paletteHidden: boolean;
  /** The side panel's column is put away (wide layout only). */
  sideHidden: boolean;
  setPaletteHidden: (hidden: boolean) => void;
  setSideHidden: (hidden: boolean) => void;
  togglePalette: () => void;
  toggleSide: () => void;
  closeDrawers: () => void;
  setSideWidth: (px: number) => void;
  resetSideWidth: () => void;
}

type Stored = Pick<LayoutState, "sideWidth" | "paletteHidden" | "sideHidden">;

/** What was stored, each part read on its own: one bad value costs only itself. */
export function loadLayout(): Stored {
  const none: Stored = { sideWidth: null, paletteHidden: false, sideHidden: false };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return none;
    const { sideWidth, paletteHidden, sideHidden } = JSON.parse(raw) as Record<string, unknown>;
    return {
      sideWidth: typeof sideWidth === "number" && Number.isFinite(sideWidth) ? sideWidth : null,
      paletteHidden: paletteHidden === true,
      sideHidden: sideHidden === true,
    };
  } catch {
    return none;
  }
}

/** Only what differs from the default is written, and nothing when nothing does. */
function persist({ sideWidth, paletteHidden, sideHidden }: Stored) {
  const kept = {
    ...(sideWidth === null ? {} : { sideWidth }),
    ...(paletteHidden ? { paletteHidden } : {}),
    ...(sideHidden ? { sideHidden } : {}),
  };
  try {
    if (Object.keys(kept).length === 0) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
  } catch {
    // Storage unavailable; the layout still holds for this session.
  }
}

export const useLayoutStore = create<LayoutState>((set, get) => ({
  paletteOpen: false,
  sideOpen: false,
  ...loadLayout(),
  setPaletteHidden: (hidden) => {
    set({ paletteHidden: hidden });
    persist(get());
  },
  setSideHidden: (hidden) => {
    set({ sideHidden: hidden });
    persist(get());
  },
  togglePalette: () => set((s) => ({ paletteOpen: !s.paletteOpen, sideOpen: false })),
  toggleSide: () => set((s) => ({ sideOpen: !s.sideOpen, paletteOpen: false })),
  closeDrawers: () => set({ paletteOpen: false, sideOpen: false }),
  setSideWidth: (px) => {
    const width = clampSideWidth(px);
    set({ sideWidth: width });
    persist(get());
  },
  resetSideWidth: () => {
    set({ sideWidth: null });
    persist(get());
  },
}));
