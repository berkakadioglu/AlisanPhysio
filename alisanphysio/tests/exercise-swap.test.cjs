/* eslint-disable @typescript-eslint/no-require-imports -- Uses the existing dependency-free Node test loader. */
require("./load-ts.cjs");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { swapExercise } = require("../src/app/admin/editor/swap.ts");

const CAT_COW = {
  id: "lib-cat-cow",
  name: "Cat-Cow",
  default_instructions: "Goal: spinal mobility\n- Move one segment at a time",
  youtube_url: "https://youtu.be/AAAAAAAAAAA",
};
const THORACIC = {
  id: "lib-thoracic",
  name: "Thoracic Rotation",
  default_instructions: "Goal: upper-back rotation\n- Keep the hips still",
  youtube_url: "https://www.youtube.com/watch?v=BBBBBBBBBBB",
};
const NO_DEFAULTS = { id: "lib-plain", name: "Side plank", default_instructions: null, youtube_url: null };

const row = (over) => ({ instructions: CAT_COW.default_instructions, media_url: null, library_id: CAT_COW.id, ...over });

test("B: untouched cues follow the new exercise (the reported bug: Cat-Cow's text stayed)", () => {
  const { patch, choice } = swapExercise(row(), CAT_COW, THORACIC);
  assert.equal(patch.instructions, THORACIC.default_instructions);
  assert.equal(choice, null);
  // Line endings / surrounding whitespace / a trailing empty bullet don't count as an edit.
  const loose = swapExercise(row({ instructions: "Goal: spinal mobility\r\n- Move one segment at a time\n- \n" }), CAT_COW, THORACIC);
  assert.equal(loose.patch.instructions, THORACIC.default_instructions);
  // A new exercise without default cues clears the old ones.
  assert.equal(swapExercise(row(), CAT_COW, NO_DEFAULTS).patch.instructions, "");
});

test("B: empty cues are pre-filled; edited cues are kept and offered as a choice", () => {
  assert.equal(swapExercise(row({ instructions: "" }), CAT_COW, THORACIC).patch.instructions, THORACIC.default_instructions);
  assert.equal(swapExercise(row({ instructions: null, library_id: null }), undefined, THORACIC).patch.instructions, THORACIC.default_instructions);

  const edited = "Goal: spinal mobility\n- Move one segment at a time\n- **Exhale** as you round";
  const { patch, choice } = swapExercise(row({ instructions: edited }), CAT_COW, THORACIC);
  assert.equal("instructions" in patch, false, "the coach's text stays until they choose");
  assert.deepEqual(choice, { name: "Thoracic Rotation", text: THORACIC.default_instructions, video: false });
  // Nothing to offer when the new exercise has no default text (or the same text).
  assert.equal(swapExercise(row({ instructions: edited }), CAT_COW, NO_DEFAULTS).choice, null);
  assert.equal(swapExercise(row({ instructions: THORACIC.default_instructions, library_id: null }), undefined, THORACIC).choice, null);
});

test("B: the old video override is cleared when it was the old entry's video, offered otherwise", () => {
  // Same video as Cat-Cow's library entry (another URL spelling): cleared.
  const same = swapExercise(row({ media_url: "https://www.youtube.com/watch?v=AAAAAAAAAAA" }), CAT_COW, THORACIC);
  assert.equal(same.patch.media_url, null);
  assert.equal(same.choice, null);
  // The coach's own video: kept, and offered as a choice.
  const own = swapExercise(row({ media_url: "https://youtu.be/CCCCCCCCCCC" }), CAT_COW, THORACIC);
  assert.equal("media_url" in own.patch, false);
  assert.deepEqual(own.choice, { name: "Thoracic Rotation", text: null, video: true });
  // Both at once.
  const both = swapExercise(row({ instructions: "My own cues", media_url: "https://youtu.be/CCCCCCCCCCC" }), CAT_COW, THORACIC);
  assert.deepEqual(both.choice, { name: "Thoracic Rotation", text: THORACIC.default_instructions, video: true });
  // An override that already is the new entry's video: nothing to choose.
  assert.equal(swapExercise(row({ media_url: THORACIC.youtube_url }), CAT_COW, THORACIC).choice, null);
  // No override: nothing to do.
  assert.equal("media_url" in swapExercise(row(), CAT_COW, THORACIC).patch, false);
});

test("B: picking the entry the row already links changes nothing", () => {
  const { patch, choice } = swapExercise(row({ instructions: "edited", media_url: "https://youtu.be/CCCCCCCCCCC" }), CAT_COW, CAT_COW);
  assert.deepEqual(patch, {});
  assert.equal(choice, null);
});
