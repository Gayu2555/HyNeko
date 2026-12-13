// =========================================================
// Story Architect — barrel kompatibilitas.
// Implementasi dipecah ke:
//   story-architect-schemas.js  (skema JSON + ACTION_MAX_TOKENS)
//   story-architect-prompt.js   (buildArchitectPrompt + compactContext)
//   story-architect-parse.js    (parseJsonLoose/repair/salvage/parseArchitectOutput)
// Impor lama dari './story-architect.js' tetap jalan.
// Lisensi turunan: AGPL-3.0.
// =========================================================

export { ACTION_MAX_TOKENS } from './story-architect-schemas.js';
export { buildArchitectPrompt } from './story-architect-prompt.js';
export {
    parseJsonLoose,
    repairTruncatedJson,
    salvageArrayObjects,
    parseArchitectOutput,
} from './story-architect-parse.js';
