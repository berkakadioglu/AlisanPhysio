/**
 * Which editor a row is in. It only changes wording: a per-row video is "for
 * this client" in a client's programme, "this programme" in a catalogue
 * programme and "this saved day" in a saved day.
 */
export type RowScope = "client" | "programme" | "savedDay";

/** The i18n key suffix of a scope ("ed.video.only{Client|Programme|SavedDay}"). */
export function scopeKeyOf(scope: RowScope): "Client" | "Programme" | "SavedDay" {
  return scope === "client" ? "Client" : scope === "savedDay" ? "SavedDay" : "Programme";
}

/**
 * The label and helper (i18n keys) of a LINKED row's video field.
 * - The library has a video: "Change video", and the helper says what a paste
 *   leads to (replace it in the library, or use it only here).
 * - No library video yet: "Add a video"; the first link goes to the library.
 * Saving always says so; errors are shown in place of the helper by the row.
 */
export function videoFieldCopy({
  libraryHasVideo,
  scope,
  busy,
  hasNote,
}: {
  libraryHasVideo: boolean;
  scope: RowScope;
  /** A library write from this field is in flight. */
  busy: boolean;
  /** An inline note (pending choice, confirmation, Undo) is showing under the field. */
  hasNote: boolean;
}): { label: string; hint: string } {
  const label = libraryHasVideo ? "ed.video.changeLabel" : "ed.video.addLabel";
  const hint = busy
    ? "ed.video.saving"
    : libraryHasVideo
      ? `ed.video.changeHint${scopeKeyOf(scope)}`
      : hasNote
        ? "ed.video.pasteHint"
        : "ed.video.addHint";
  return { label, hint };
}
