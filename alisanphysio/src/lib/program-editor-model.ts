/**
 * The shapes the shared programme / saved-day editor works with. Kept in a
 * plain module (no React) so server pages, server actions, the saved-day
 * helpers and the editor component all agree on one contract.
 */

/** One exercise as the editor saves it (also the unit a saved day copies). */
export interface EditorExercise {
  name: string;
  sets: number | null;
  reps: string | null;
  instructions: string | null;
  media_url: string | null;
  library_id: string | null;
}

/** One training day. */
export interface EditorDay {
  title: string;
  /**
   * Name of the saved day this day was copied from, shown as a quiet origin
   * line. Informational only — never used to link content.
   */
  sourceTemplateLabel: string | null;
  /**
   * The saved day this day was inserted from or saved as. Used only to offer
   * "Update saved day"; never links content.
   */
  sourceTemplateId: string | null;
  /** The daily routine (0028): done every day next to the workouts, the last in the list. */
  daily?: boolean;
  /** It stood between the workouts when it was read (marked by 0028): places in the database are not the editor's until the next save. */
  moved?: boolean;
  exercises: EditorExercise[];
}

/** What a programme editor page hands the editor. */
export interface EditorInitial {
  title: string;
  monthStartDate: string;
  notes: string;
  days: EditorDay[];
}
