/**
 * The data the ONE programme view renders (components/programme-view): the
 * private link page, the client's dashboard programme page and the staff
 * "view as client" preview all build this same shape. Pure and serialisable,
 * so a server page can pass it to the client component.
 */
import { t, type Lang } from "@/lib/i18n";
import { exerciseEffort, type TrainingDay } from "@/lib/program-detail";
import { dailyLast } from "@/lib/workout-days";
import { effectiveVideo, externalVideoUrl } from "@/lib/youtube";

export interface ViewExercise {
  /** Stable within one render (day number + position); never a database id. */
  key: string;
  name: string;
  /** "3 × 8–12" (sets × reps), "3 sets", or the reps text; null when nothing is set. */
  dose: string | null;
  /** The raw prescription (the PDFs print their own dose wording from it). */
  sets: number | null;
  reps: string | null;
  /** The YouTube video that plays inline: the row's own video, else the library's. */
  videoId: string | null;
  /** That video is a vertical one (a Shorts link). */
  vertical: boolean;
  /** A non-YouTube link of the row's own (a "Watch demo" link), when no video plays. */
  externalUrl: string | null;
  /** Coaching text (the Markdown subset of lib/rich-text). */
  instructions: string | null;
  /** The library exercise it came from: stays the same when Alişan saves the programme again. */
  libraryId: string | null;
  /** Skipped by Alişan this month: shown dimmed, never asked for (lib/adjustments). */
  off?: boolean;
  /** He changed it: the name before, and the name in the program itself. */
  was?: string;
  planned?: string;
}

export interface ViewDay {
  title: string;
  /** The daily routine: the last day, not a workout, without a number (lib/workout-days). */
  daily?: boolean;
  exercises: ViewExercise[];
}

/** One exercise as every source has it: name, sets, reps, text and the two video links. */
export interface RawViewExercise {
  name: string;
  sets: number | null;
  reps: string | null;
  instructions: string | null;
  media_url: string | null;
  library_video_url: string | null;
  library_id?: string | null;
}

export function viewExercise(raw: RawViewExercise, key: string, lang: Lang): ViewExercise {
  const video = effectiveVideo(raw.media_url, raw.library_video_url);
  return {
    key,
    name: raw.name,
    dose: exerciseEffort({ sets: raw.sets, reps: raw.reps }, lang),
    sets: raw.sets,
    reps: raw.reps,
    videoId: video?.id ?? null,
    vertical: video?.vertical ?? false,
    externalUrl: externalVideoUrl(raw.media_url, raw.library_video_url),
    instructions: raw.instructions,
    libraryId: raw.library_id ?? null,
  };
}

/** Days for the view; an untitled day is "Day N" in the viewer's language. */
export function viewDays(days: { title: string | null; daily?: boolean; exercises: RawViewExercise[] }[], lang: Lang): ViewDay[] {
  return dailyLast(days)
    .map((day, index) => ({
      title: day.title?.trim() || (day.daily ? t(lang, "daily.title") : t(lang, "prog.day", { n: index + 1 })),
      ...(day.daily && { daily: true }),
      exercises: day.exercises.map((exercise, position) => viewExercise(exercise, `${index + 1}-${position + 1}`, lang)),
    }));
}

/** The dashboard's days (lib/program-detail TrainingDay) as view days. */
export function viewDaysFromTraining(days: TrainingDay[], lang: Lang): ViewDay[] {
  return days.map((day, index) => ({
    title: day.title,
    ...(day.daily && { daily: true }),
    exercises: day.exercises.map((exercise, position) =>
      viewExercise(
        {
          name: exercise.name,
          sets: exercise.sets,
          reps: exercise.reps,
          instructions: exercise.instructions,
          media_url: exercise.media_url,
          library_video_url: exercise.exercise_library?.youtube_url ?? null,
          library_id: exercise.library_id ?? null,
        },
        `${index + 1}-${position + 1}`,
        lang,
      ),
    ),
  }));
}

/**
 * The picture of a day: the first landscape still among its exercises. Never a
 * vertical video (its still has black bars); null draws the plain tile.
 */
export function dayPicture(day: ViewDay): string | null {
  return day.exercises.find((e) => e.videoId && !e.vertical)?.videoId ?? null;
}
