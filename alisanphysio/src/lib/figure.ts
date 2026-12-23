/**
 * The drawn exercises of the public home page: a side-view figure on a floor
 * at y = 0 (up is negative), its knees and elbows found by two-bone inverse
 * kinematics. Pure, so the server draws the still pose and the browser only
 * moves the same shapes (components/home/figure.tsx).
 */
export type Move =
  | "squat" | "hinge" | "lunge" | "press" | "row" | "curl" | "raise" | "sit" | "march" | "calf";

export type Point = readonly [number, number];

/** Bone lengths: thigh, shin, torso, upper arm, forearm. */
export const BONES = { thigh: 86, shin: 86, torso: 118, upperArm: 62, forearm: 58 } as const;

/** The pose of a figure that does not move: a little below half way down. */
export const STILL = 0.55;

type Load = "bar" | "back" | "dumbbells" | null;

/** One exercise at a moment: 0 is the top, 1 the bottom of the movement. */
interface Stance {
  hip: Point;
  /** Of the torso, in degrees from upright. */
  lean: number;
  near: Point;
  far: Point;
  /** How far the far heel is off the floor, in degrees. */
  farHeel?: number;
  /** Both heels up, 0 to 1. */
  heels?: number;
  hand: (shoulder: Point) => Point;
  load: Load;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const between = (a: Point, b: Point, t: number): Point => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
const radians = (degrees: number) => (degrees * Math.PI) / 180;
const STANDING: Point = [0, -184];

const MOVES: Record<Move, (t: number) => Stance> = {
  squat: (t) => ({
    hip: between(STANDING, [-58, -84], t), lean: mix(3, 34, t), near: [22, 0], far: [-4, 0],
    hand: (s) => [s[0] + 16, s[1] + 20], load: "back",
  }),
  hinge: (t) => ({
    hip: between(STANDING, [-50, -160], t), lean: mix(3, 66, t), near: [14, 0], far: [-10, 0],
    hand: (s) => between([s[0] + 10, s[1] + 118], [26, -62], t), load: "bar",
  }),
  lunge: (t) => ({
    hip: between(STANDING, [-6, -96], t), lean: mix(2, 7, t),
    near: between([12, 0], [66, 0], Math.min(1, t * 1.6)),
    far: between([-8, 0], [-118, -10], Math.min(1, t * 1.25)),
    farHeel: t > 0.15 ? mix(0, 38, t) : 0,
    hand: (s) => [s[0] + 4, s[1] + 118], load: "dumbbells",
  }),
  press: (t) => ({
    hip: STANDING, lean: mix(-1, 2, t), near: [20, 0], far: [-16, 0],
    hand: (s) => between([s[0] + 8, s[1] - 119], [s[0] + 34, s[1] + 4], t), load: "bar",
  }),
  row: (t) => ({
    hip: [-44, -160], lean: 62, near: [14, 0], far: [-10, 0],
    hand: (s) => between([s[0] - 4, s[1] + 116], [s[0] - 52, s[1] + 52], t), load: "dumbbells",
  }),
  curl: (t) => ({
    hip: STANDING, lean: 1, near: [14, 0], far: [-10, 0],
    hand: (s) => {
      const angle = radians(mix(4, 132, t));
      return [s[0] + 4 + Math.sin(angle) * 56, s[1] + 60 + Math.cos(angle) * 56];
    },
    load: "dumbbells",
  }),
  raise: (t) => ({
    hip: STANDING, lean: 0, near: [14, 0], far: [-10, 0],
    hand: (s) => {
      const angle = radians(mix(4, 88, t));
      return [s[0] + Math.sin(angle) * 117, s[1] + Math.cos(angle) * 117];
    },
    load: "dumbbells",
  }),
  sit: (t) => ({
    hip: between(STANDING, [-66, -92], t), lean: mix(2, 28, t), near: [22, 0], far: [-4, 0],
    hand: (s) => between([s[0] + 6, s[1] + 117], [s[0] + 108, s[1] + 30], t), load: null,
  }),
  march: (t) => ({
    hip: STANDING, lean: 0, near: between([12, 0], [70, -88], t), far: [-8, 0],
    hand: (s) => between([s[0] + 4, s[1] + 117], [s[0] - 40, s[1] + 104], t), load: null,
  }),
  calf: (t) => ({
    hip: between([0, -204], STANDING, t), lean: 1, near: [14, 0], far: [-10, 0], heels: 1 - t,
    hand: (s) => [s[0] + 4, s[1] + 118], load: "dumbbells",
  }),
};

export const ALL_MOVES = Object.keys(MOVES) as Move[];

/** The middle joint of two bones between `from` and `to`; a target out of reach is moved within it. */
function bend(from: Point, to: Point, first: number, second: number, side: 1 | -1): [Point, Point] {
  let dx = to[0] - from[0];
  let dy = to[1] - from[1];
  let distance = Math.hypot(dx, dy) || 1;
  const reach = first + second - 0.5;
  let end = to;
  if (distance > reach) {
    dx *= reach / distance;
    dy *= reach / distance;
    distance = reach;
    end = [from[0] + dx, from[1] + dy];
  }
  const along = (first * first - second * second + distance * distance) / (2 * distance);
  const off = Math.sqrt(Math.max(0, first * first - along * along)) * side;
  const ux = dx / distance;
  const uy = dy / distance;
  return [[from[0] + ux * along - uy * off, from[1] + uy * along + ux * off], end];
}

export interface Pose {
  hip: Point;
  farHip: Point;
  shoulder: Point;
  head: Point;
  nearKnee: Point;
  nearAnkle: Point;
  farKnee: Point;
  farAnkle: Point;
  elbow: Point;
  hand: Point;
  farHeel: number;
  lift: number;
  load: Load;
}

export function poseOf(move: Move, t: number): Pose {
  const m = MOVES[move](t);
  const angle = radians(m.lean);
  const shoulder: Point = [m.hip[0] + Math.sin(angle) * BONES.torso, m.hip[1] - Math.cos(angle) * BONES.torso];
  const head: Point = [shoulder[0] + Math.sin(angle * 1.05) * 50 + 3, shoulder[1] - Math.cos(angle * 1.05) * 50];
  const lift = 20 * (m.heels ?? 0);
  const farHeel = m.farHeel ?? 0;
  const farHip: Point = [m.hip[0] - 3, m.hip[1]];
  const [nearKnee, nearAnkle] = bend(m.hip, [m.near[0], m.near[1] - 13 - lift], BONES.thigh, BONES.shin, -1);
  const [farKnee, farAnkle] = bend(farHip, [m.far[0], m.far[1] - 13 - lift - farHeel * 0.35], BONES.thigh, BONES.shin, -1);
  const [elbow, hand] = bend(shoulder, m.hand(shoulder), BONES.upperArm, BONES.forearm, 1);
  return { hip: m.hip, farHip, shoulder, head, nearKnee, nearAnkle, farKnee, farAnkle, elbow, hand, farHeel, lift, load: m.load };
}

/** What a shape is part of; the stylesheet gives each its colour. */
export type Part = "near" | "far" | "arm" | "head" | "weight" | "hole";

export type Shape =
  | { tag: "path"; part: Part; width: number; at: { d: string } }
  | { tag: "circle"; part: Part; at: { cx: string; cy: string; r: string } }
  | { tag: "rect"; part: Part; at: { x: string; y: string; width: string; height: string; rx: string } };

/** One decimal: small, and the same text on the server and in every browser. */
const n = (value: number) => String(Math.round(value * 10) / 10 || 0);

const limb = (part: Part, width: number, ...points: Point[]): Shape => ({
  tag: "path", part, width, at: { d: `M${points.map((p) => `${n(p[0])} ${n(p[1])}`).join("L")}` },
});
const foot = (part: Part, ankle: Point, heel: number, lift: number): Shape => {
  const angle = radians(Math.min(62, heel * 1.5) + lift * 1.3);
  const y = ankle[1] + 3;
  return limb(part, 20, [ankle[0], y], [ankle[0] + 30 * Math.cos(angle), y + 30 * Math.sin(angle)]);
};
const disc = (part: Part, [x, y]: Point, r: number): Shape => ({ tag: "circle", part, at: { cx: n(x), cy: n(y), r: n(r) } });
const block = (x: number, y: number, width: number, height: number): Shape => ({
  tag: "rect", part: "weight", at: { x: n(x), y: n(y), width: n(width), height: n(height), rx: "5" },
});

function weights(pose: Pose): Shape[] {
  const [x, y] = pose.hand;
  if (pose.load === null) return [];
  if (pose.load === "dumbbells") return [block(x - 30, y - 5, 60, 10), block(x - 32, y - 15, 17, 30), block(x + 15, y - 15, 17, 30)];
  const centre: Point = pose.load === "back" ? [pose.shoulder[0] - 10, pose.shoulder[1] - 10] : [x, y];
  return [disc("weight", centre, 37), disc("hole", centre, 25), disc("weight", centre, 8)];
}

/**
 * The shapes of one exercise at t, from back to front. An exercise always has
 * the same shapes in the same order, so moving it only changes attributes.
 */
export function shapesOf(move: Move, t: number): Shape[] {
  const p = poseOf(move, t);
  const load = weights(p);
  const behind = p.load === "back";
  return [
    ...(behind ? load : []),
    limb("far", 34, p.hip, p.farKnee, p.farAnkle),
    foot("far", p.farAnkle, p.farHeel, p.lift),
    limb("near", 36, p.hip, p.nearKnee, p.nearAnkle),
    foot("near", p.nearAnkle, 0, p.lift),
    limb("near", 46, p.hip, p.shoulder),
    disc("head", p.head, 29),
    ...(behind ? [] : load),
    limb("arm", 25, p.shoulder, p.elbow, p.hand),
  ];
}

/** One repetition, in milliseconds. */
export const REP_MS = 2600;
/** Where in a repetition the still pose is, on the way down: a figure starts moving from there. */
export const STILL_AT = 0.42 * (Math.acos(1 - 2 * STILL) / Math.PI);

/** Down, a short hold, up, a short rest: the pose at `u` (0 to 1) of a repetition. */
export function repAt(u: number): number {
  const k = u < 0.42 ? u / 0.42 : u < 0.52 ? 1 : u < 0.92 ? 1 - (u - 0.52) / 0.4 : 0;
  return 0.5 - 0.5 * Math.cos(Math.PI * k);
}
