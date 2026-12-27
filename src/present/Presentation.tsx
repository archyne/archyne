import { useCallback, useEffect, useRef, useState } from "react";
import { MermaidPreview } from "../components/MermaidPreview";
import { useT } from "../i18n";
import { openableHref } from "../render/nodeLink";
import { useThemeStore } from "../theme";
import { drawSlide, slidesNow, type Drawing } from "./slides";
import { stopPresenting } from "./state";
import "./present.css";

/** How long the controls and the pointer stay after the last movement. */
const IDLE = 2500;
/** A diagram of two boxes is not made to fill a wall. */
const LARGEST = 2.5;

/** In the slide's own tree, out of the page's styles and it out of theirs. */
const SLIDE_CSS = `
:host { direction: ltr; display: flex; align-items: center; justify-content: center; }
svg.slide { width: 100%; height: 100%; }
[data-id], [data-for] { transition: opacity 0.35s ease, visibility 0.35s; }
.later { opacity: 0; visibility: hidden; }
@media (prefers-reduced-motion: reduce) { [data-id], [data-for] { transition: none; } }
`;

/**
 * The diagrams of the workspace one at a time, over the whole screen: a slide to
 * each, and within one a step to each `step` its links have.
 */
export function Presentation() {
  const t = useT();
  const theme = useThemeStore((s) => s.resolved);
  const [{ slides, at }] = useState(slidesNow);
  const [index, setIndex] = useState(at);
  /** Infinity is the last step of a slide come back to, however many it has. */
  const [step, setStep] = useState(0);
  const [drawn, setDrawn] = useState<{ index: number; drawing: Drawing } | null>(null);
  const [error, setError] = useState<{ index: number; message: string } | null>(null);
  const [idle, setIdle] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const cache = useRef(new Map<string, Promise<Drawing>>());

  const slide = slides[index];
  const drawing = drawn?.index === index ? drawn.drawing : null;
  const failed = error?.index === index ? error.message : null;
  const count = drawing?.svg ? drawing.stages.count : 0;
  const now = Math.min(step, count);
  const ready = drawing !== null || failed !== null;

  const next = useCallback(() => {
    if (!ready) return;
    if (now < count) setStep(now + 1);
    else if (index < slides.length - 1) {
      setIndex(index + 1);
      setStep(0);
    }
  }, [ready, now, count, index, slides.length]);
  const previous = useCallback(() => {
    if (now > 0) setStep(now - 1);
    else if (index > 0) {
      setIndex(index - 1);
      setStep(Infinity);
    }
  }, [now, index]);

  // The slide, and the one after it before it is asked for.
  useEffect(() => {
    let alive = true;
    const of = (i: number) => {
      const key = `${theme} ${i}`;
      const got = cache.current.get(key) ?? drawSlide(slides[i].code, theme);
      cache.current.set(key, got);
      return got;
    };
    if (!slides[index]) return;
    of(index)
      .then(
        (drawing) => alive && setDrawn({ index, drawing }),
        (err: unknown) =>
          alive &&
          setError({ index, message: err instanceof Error ? err.message : String(err) }),
      )
      .then(() => {
        if (alive && slides[index + 1]) of(index + 1).catch(() => {});
      });
    return () => {
      alive = false;
    };
  }, [index, slides, theme]);

  // The renderer's own output, which escapes what a label holds.
  useEffect(() => {
    const el = host.current;
    if (!el || !drawing?.svg) return;
    const root = el.shadowRoot ?? el.attachShadow({ mode: "open" });
    root.innerHTML = `<style>${SLIDE_CSS}</style>${drawing.svg}`;
    const svg = root.querySelector("svg")!;
    svg.classList.add("slide");
    svg.style.maxWidth = `${Number(svg.getAttribute("width")) * LARGEST}px`;
    svg.style.maxHeight = `${Number(svg.getAttribute("height")) * LARGEST}px`;
  }, [drawing]);
  useEffect(() => {
    const root = host.current?.shadowRoot;
    if (!root || !drawing?.svg || drawing.stages.count === 0) return;
    const { nodes, edges } = drawing.stages;
    for (const el of root.querySelectorAll("[data-id],[data-for]")) {
      const id = el.getAttribute("data-id");
      const link = el.getAttribute("data-for") ?? (el.localName === "path" ? id : null);
      const comes = (link === null ? undefined : edges.get(link)) ?? nodes.get(id ?? "") ?? 0;
      el.classList.toggle("later", comes > now);
    }
  }, [drawing, now]);

  // The whole screen, where the browser gives it. Escape leaves that without a
  // key reaching the page, and leaves the presentation with it.
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const el = stage.current!;
    el.focus();
    let entered = false;
    const changed = () => {
      if (document.fullscreenElement === el) entered = true;
      else if (entered) stopPresenting();
    };
    document.addEventListener("fullscreenchange", changed);
    el.requestFullscreen?.().catch(() => {});
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      if (document.fullscreenElement === el) document.exitFullscreen().catch(() => {});
      back?.focus?.();
    };
  }, []);

  // Before the page's own keys, none of which are for what is behind this.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      const buttons = [
        ...stage.current!.querySelectorAll<HTMLElement>("button:not([disabled])"),
      ];
      if (e.key === "Tab") {
        const i = buttons.indexOf(document.activeElement as HTMLElement);
        const to = e.shiftKey
          ? i <= 0
            ? buttons.length - 1
            : i - 1
          : (i + 1) % buttons.length;
        buttons[to]?.focus();
        setIdle(false);
        e.preventDefault();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const pressed = (e.target as HTMLElement).localName === "button";
      if (pressed && (e.key === "Enter" || e.key === " ")) return;
      const rtl = document.documentElement.dir === "rtl";
      const act: Record<string, (() => void) | undefined> = {
        ArrowRight: rtl ? previous : next,
        ArrowLeft: rtl ? next : previous,
        ArrowDown: next,
        ArrowUp: previous,
        PageDown: next,
        PageUp: previous,
        " ": e.shiftKey ? previous : next,
        Enter: next,
        Backspace: previous,
        Home: () => (setIndex(0), setStep(0)),
        End: () => (setIndex(slides.length - 1), setStep(Infinity)),
        Escape: stopPresenting,
      };
      if (!act[e.key]) return;
      e.preventDefault();
      act[e.key]!();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [next, previous, slides.length]);

  useEffect(() => {
    let timer = setTimeout(() => setIdle(true), IDLE);
    const awake = () => {
      setIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setIdle(true), IDLE);
    };
    window.addEventListener("pointermove", awake);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointermove", awake);
    };
  }, []);

  // A link opens beside the presentation; anywhere else goes on.
  const onClick = (e: MouseEvent) => {
    const a = e
      .composedPath()
      .find((el): el is Element => el instanceof Element && el.localName === "a");
    if (!a) return next();
    e.preventDefault();
    // Mermaid's own drawings are in the page, where `openDrawnLinks` would too.
    e.stopPropagation();
    const url = openableHref(a.getAttribute("href") ?? a.getAttribute("xlink:href") ?? "");
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  };
  const click = useRef(onClick);
  useEffect(() => {
    click.current = onClick;
  });
  // A convenience for the pointer alone: the keys and the buttons are the ways.
  const area = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = area.current!;
    const on = (e: MouseEvent) => click.current(e);
    el.addEventListener("click", on);
    return () => el.removeEventListener("click", on);
  }, []);

  const where = slide
    ? t("present.at", { name: `\u2068${slide.name}\u2069`, n: index + 1, total: slides.length })
    : t("canvas.emptyTitle");
  const steps = count > 0 ? t("present.step", { n: now, total: count }) : "";
  const last = index >= slides.length - 1 && now >= count;

  return (
    <div
      ref={stage}
      className={`present${idle ? " idle" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={t("present.title")}
      tabIndex={-1}
    >
      <div className="present-area" ref={area}>
        {failed ? (
          <p className="present-message">{t("panel.cannotRender", { message: failed })}</p>
        ) : drawing && !drawing.svg ? (
          <MermaidPreview code={slide.code} className="present-mermaid" />
        ) : (
          <div
            ref={host}
            key={index}
            className="present-slide"
            role="img"
            aria-label={slide?.name}
          />
        )}
        {!slide && <p className="present-message">{t("canvas.emptyTitle")}</p>}
      </div>
      <div className="present-bar">
        <button onClick={previous} disabled={index === 0 && now === 0}>
          {t("present.previous")}
        </button>
        <p role="status">
          {where}
          {steps && ` — ${steps}`}
        </p>
        <button onClick={next} disabled={last}>
          {t("present.next")}
        </button>
        <button onClick={stopPresenting}>{t("present.end")}</button>
      </div>
    </div>
  );
}
