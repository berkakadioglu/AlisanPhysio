/**
 * How a record (a finished workout, a pain report, a skip or change) names an
 * exercise. `save_program` deletes and re-inserts every day and exercise, so
 * their ids change on every Save; the library id, or the normalised name when
 * the exercise is not from the library, stays the same.
 */
export function normalizedExerciseName(name: string): string {
  return name
    .normalize("NFC")
    .replace(/İ/g, "i")
    .replace(/ı/g, "i")
    .toLowerCase()
    .replace(/[‘’`´]/g, "'")
    .replace(/[–—−]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export function exerciseKey(libraryId: string | null | undefined, name: string): string {
  return libraryId || normalizedExerciseName(name);
}

/**
 * A record and an exercise mean the same one: the key, or else the name,
 * because an exercise can join the library (or lose its entry) after the
 * record was made.
 */
export function sameExercise(
  record: { key: string; name: string },
  exercise: { name: string; libraryId?: string | null },
): boolean {
  return (
    record.key === exerciseKey(exercise.libraryId, exercise.name) ||
    normalizedExerciseName(record.name) === normalizedExerciseName(exercise.name)
  );
}
