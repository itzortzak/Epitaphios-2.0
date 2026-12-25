import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const bank = JSON.parse(readFileSync(new URL("../data/questions.json", import.meta.url), "utf8"));
const { questions, question_count, sources, unit_map } = bank;
assert.equal(bank.correct_index_base, 0);
assert.equal(question_count, questions.length);
assert.equal(questions.length, 250);
assert.equal(new Set(questions.map(q => q.id)).size, questions.length);
assert.equal(new Set(questions.map(q => q.prompt.trim())).size, questions.length);
const counts = [0, 0, 0, 0];
const units = {};
const categories = {};
const difficulty = {};
const validCategories = ["INTRO","CONTENT","INTERPRETATION","LEXIS","GRAMMAR","SYNTAX","RHETORIC","CRITICAL","SYNTHESIS"];
for (const q of questions) {
  assert.match(q.id, /^EPT-(?:I|K(?:3[4-9]|4[0-6])|G)-\d{3}$/);
  assert(q.prompt.trim() && q.explanation.trim() && q.unit_name.trim());
  assert.equal(q.options.length, 4, q.id);
  assert(q.options.every(o => typeof o === "string" && o.trim()));
  assert.equal(new Set(q.options.map(o => o.trim())).size, 4, q.id);
  assert(Number.isInteger(q.correct_index) && q.correct_index >= 0 && q.correct_index < 4, q.id);
  assert(validCategories.includes(q.primary_category), q.id);
  assert(["easy", "medium", "hard"].includes(q.difficulty), q.id);
  assert(sources[q.source.id] && q.source.printed_pages && q.source.citation, q.id);
  assert(sources[q.teaching_guidelines.source_id], q.id);
  for (const ref of q.source.supplementary_refs) {
    assert(sources[ref.id] && ref.printed_pages, q.id);
  }
  assert(q.tags.length && q.session_exclusion_group && q.teacher_review_required);
  assert(q.session_exclusion_group.startsWith(q.unit_id + ":"), q.id);
  const c = Number(q.unit_id.slice(1));
  if (q.unit_id === "I") assert.equal(q.teaching_mode, "INTRO");
  else if (q.unit_id === "G") assert.equal(q.teaching_mode, "GENERAL");
  else {
    assert.deepEqual(q.chapter_scope, [c]);
    const expected = c === 34 ? "CONTEXT" : c >= 37 && c <= 41 ? "P" : "TA";
    assert.equal(q.teaching_mode, expected, q.id);
    if (expected === "TA") assert(!["GRAMMAR","SYNTAX","LEXIS"].includes(q.primary_category), q.id);
  }
  if (q.chapter_scope.length) {
    assert.equal(q.chapter_start, Math.min(...q.chapter_scope));
    assert.equal(q.chapter_end, Math.max(...q.chapter_scope));
    assert(q.source.chapter_reference);
  }
  counts[q.correct_index]++;
  units[q.unit_id] = (units[q.unit_id] || 0) + 1;
  categories[q.primary_category] = (categories[q.primary_category] || 0) + 1;
  difficulty[q.difficulty] = (difficulty[q.difficulty] || 0) + 1;
}
assert.deepEqual(counts, [63, 63, 62, 62]);
assert.deepEqual(difficulty, { easy:75, medium:120, hard:55 });
for (const u of unit_map) assert.equal(units[u.id], u.question_count, u.id);
assert.equal(questions.filter(q => q.teaching_mode === "P").length, 150);
console.log("PASS: " + questions.length + " questions; unique IDs/prompts, curriculum modes, sources, options and correct-index distribution.");
console.table(units);
console.table(categories);
console.table(difficulty);
console.log("Correct-index positions (0–3):", counts);
