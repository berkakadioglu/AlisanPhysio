"use client";

import { useEffect, useRef } from "react";
import { REP_MS, repAt, shapesOf, STILL, STILL_AT, type Move } from "@/lib/figure";
import { FigureCanvas, FigureShapes, type FigureFrame } from "./figure";

/**
 * A drawn exercise that moves. The server draws the still pose; from there one
 * requestAnimationFrame loop writes the shapes' attributes, without React. It
 * rests while the figure is off screen, while the tab is hidden, and always
 * for visitors who ask for less motion.
 */
export default function MovingFigure({ move, frame }: { move: Move; frame: FigureFrame }) {
  const canvas = useRef<SVGSVGElement>(null);
  const shapes = useRef<SVGGElement>(null);

  useEffect(() => {
    const svg = canvas.current;
    const group = shapes.current;
    if (!svg || !group) return;

    const draw = (t: number) => {
      shapesOf(move, t).forEach((shape, index) => {
        const node = group.children[index];
        for (const [name, value] of Object.entries(shape.at)) node.setAttribute(name, value);
      });
    };

    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    let onScreen = !("IntersectionObserver" in window);
    let request = 0;
    let last: number | null = null;
    let time = STILL_AT * REP_MS;

    const step = (now: number) => {
      // A long gap (a busy phone) never makes the figure jump.
      time += last === null ? 0 : Math.min(now - last, 100);
      last = now;
      draw(repAt((time % REP_MS) / REP_MS));
      request = requestAnimationFrame(step);
    };
    const update = () => {
      const moves = onScreen && !document.hidden && !calm.matches;
      if (moves && !request) {
        last = null;
        request = requestAnimationFrame(step);
      } else if (!moves && request) {
        cancelAnimationFrame(request);
        request = 0;
      }
      if (calm.matches) {
        time = STILL_AT * REP_MS;
        draw(STILL);
      }
    };

    const observer = onScreen ? null : new IntersectionObserver((entries) => {
      onScreen = entries[entries.length - 1].isIntersecting;
      update();
    });
    observer?.observe(svg);
    document.addEventListener("visibilitychange", update);
    calm.addEventListener("change", update);
    update();
    return () => {
      cancelAnimationFrame(request);
      observer?.disconnect();
      document.removeEventListener("visibilitychange", update);
      calm.removeEventListener("change", update);
    };
  }, [move]);

  return (
    <FigureCanvas frame={frame} ref={canvas}>
      {/* Another exercise is another set of shapes, drawn afresh. */}
      <g key={move} ref={shapes}>
        <FigureShapes move={move} at={STILL} />
      </g>
    </FigureCanvas>
  );
}
