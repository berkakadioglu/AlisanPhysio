import type { ReactNode, Ref } from "react";
import { shapesOf, STILL, type Move } from "@/lib/figure";
import styles from "./figure.module.css";

/** The window onto the figure, in the drawing's own units; `below` is what shows under the floor. */
export interface FigureFrame {
  width: number;
  height: number;
  below: number;
}

/** The figure's shapes, for the still drawing and as the start of the moving one. */
export function FigureShapes({ move, at }: { move: Move; at: number }) {
  return shapesOf(move, at).map((shape, index) => {
    const className = styles[shape.part];
    if (shape.tag === "path") return <path key={index} className={className} strokeWidth={shape.width} {...shape.at} />;
    if (shape.tag === "circle") return <circle key={index} className={className} {...shape.at} />;
    return <rect key={index} className={className} {...shape.at} />;
  });
}

/** The drawing's box and floor. Decoration: what it shows is always written next to it. */
export function FigureCanvas({ frame, ref, children }: { frame: FigureFrame; ref?: Ref<SVGSVGElement>; children: ReactNode }) {
  const { width, height, below } = frame;
  return (
    <svg
      ref={ref}
      className={styles.figure}
      viewBox={`${-width / 2} ${below - height} ${width} ${height}`}
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
    >
      <path className={styles.floor} d="M-900 10H900" />
      {children}
    </svg>
  );
}

/** A drawn exercise that stands still. */
export default function Figure({ move, at = STILL, frame }: { move: Move; at?: number; frame: FigureFrame }) {
  return (
    <FigureCanvas frame={frame}>
      <FigureShapes move={move} at={at} />
    </FigureCanvas>
  );
}
