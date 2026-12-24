/** The daily routine: what it is made of. Pure. */

/** An exercise as far as this needs it. */
export interface RoutineExercise {
  sets: number | null;
  reps: string | null;
  instructions: string | null;
  /** It has a video, or another link to look at. */
  video: boolean;
}

/** One exercise with nothing but a text: Alişan wrote the whole routine down in one piece. */
export const isWritten = (exercises: readonly RoutineExercise[]): boolean => {
  const [only, second] = exercises;
  return only !== undefined && second === undefined && !only.video && (only.sets ?? 1) <= 1 && !only.reps?.trim() && Boolean(only.instructions?.trim());
};
