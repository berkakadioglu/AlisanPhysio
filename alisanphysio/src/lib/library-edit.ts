/**
 * "Edit in library" from a programme / saved-day editor row: the library
 * dialog saves the entry, then the editor syncs itself from what the server
 * actually wrote (pure, so it is tested without a browser).
 */

/** What updateLibraryExercise wrote (name trimmed, video normalized, categories deduped). */
export interface SavedLibraryEntry {
  id: string;
  name: string;
  youtube_url: string | null;
  default_instructions: string | null;
  category_ids: string[];
}

/**
 * The editor's view of a library save:
 * - `patch`: the fields for the library overlay, exactly as saved, so every
 *   row shows the new video, "From the exercise library" and text-sync state
 *   before router.refresh() lands;
 * - `rows`: the day's rows, where each row LINKED to the entry that still
 *   carries the entry's old name takes the new name. They stay linked (typing
 *   a name in the row would unlink it). A row with a name of its own keeps it.
 *   The same array comes back when nothing is renamed, so the editor is not
 *   marked as changed for nothing.
 */
export function planLibraryEdit<R extends { name: string; library_id: string | null }>(
  rows: R[],
  before: { id: string; name: string },
  saved: SavedLibraryEntry,
): {
  patch: Omit<SavedLibraryEntry, "id">;
  rows: R[];
  renamed: number;
} {
  const patch = {
    name: saved.name,
    youtube_url: saved.youtube_url,
    default_instructions: saved.default_instructions,
    category_ids: [...saved.category_ids],
  };
  const oldName = before.name.trim();
  const newName = saved.name.trim();
  if (!newName || oldName === newName) return { patch, rows, renamed: 0 };

  let renamed = 0;
  const next = rows.map((row) => {
    if (row.library_id !== before.id || row.name.trim() !== oldName) return row;
    renamed += 1;
    return { ...row, name: newName };
  });
  return { patch, rows: renamed > 0 ? next : rows, renamed };
}
