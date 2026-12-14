// @yume/st-core — barrel publik engine.
// Konsumen (server, frontend, test) mengimpor dari sini, bukan path panjang.
//
// SENGAJA TIDAK termasuk (ber-side-effect / butuh env server):
//   db.js, store.js, api-keys.js, object-store.js, auth.js, ssrf.js,
//   rate-limit.js — impor langsung dari modulnya bila memang di server.
// Barrel ini aman diimpor di browser dan test murni.
//
// Catatan lisensi: kode turunan tetap AGPL-3.0.

// --- Prompt engine ---
export { buildChatPrompt } from './prompt-builder.js';
export { expandMacros, expandHistoryContent, HISTORY_MACRO_ALLOWLIST } from './macros.js';
export { renderPromptManager, DEFAULT_PROMPT_BLOCKS } from './prompt-manager.js';
export { migratePromptBlocks } from './prompt-blocks.js';
export { countText, countMessage, countMessages, resolveBudget, fitHistory, safetyMarginFor, tokenizerFactorFor } from './context-manager.js';
export { formatInstruct, INSTRUCT_PRESETS } from './instruct.js';
export { applyReasoning, parseReasoning, stripReasoning, stripReasoningText, findReasoningTemplate, applyReasoningToMessages, DEFAULT_REASONING_TEMPLATES } from './reasoning.js';
export { convertPrompt, convertOpenAIMessages, convertClaudeMessages, convertGooglePrompt, convertCohereMessages } from './prompt-converters.js';
export { selectWorldInfo, createWorldInfoState, createSessionStates } from './world-info.js';
export { buildStyleRules } from './style-flags.js';
export { isStyleFlagOn, activeStyleFlags, STYLE_FLAGS, ENVIRONMENT_FLAGS, CHARACTER_FLAGS } from './style-flags.js';
export { buildWritingStyleRules, resolveWritingStyle, WRITING_STYLES } from './writing-style.js';
export { splitResponseOptions, optionToUserMessage } from './response-options.js';
export { parseRoll, isRollCommand, rollDice } from './dice.js';
export { splitInlineSegments, parseInlineMarkdown, splitSpeakerLabel, splitSpeakerBlocks, splitSpeakerTurns, parseSpeakerMessage, parseMessageSegments } from './chat-render.js';

// --- Story engine ---
export { ACTION_MAX_TOKENS, buildArchitectPrompt } from './story-architect.js';
export { parseJsonLoose, repairTruncatedJson, salvageArrayObjects, parseArchitectOutput } from './story-architect-parse.js';
export {
STORY_STAGES, SUGGESTION_STAGES, STAGE_IDS, STAGE_FIELDS, BIBLE_FIELDS, LEGACY_STAGE_ALIASES,
canonicalStageId, emptyStageData, normalizeStageData, mergeStageData,
  emptyBible, normalizeBible, plotFieldsFromBible, buildPlotFromBible, buildSyntheticBible,
} from './story-stages.js';
export {
  CAST_TABS, CHAR_FIELDS, RELATIONSHIP_FIELDS, FACTION_FIELDS, SCENE_FIELDS,
  emptyCast, normalizeCharacter, normalizeCast, mergeCast, removeCastCharacter, characterById,
} from './story-cast.js';
export { directScene, tickWorld } from './scene-director.js';
export { applyStateUpdates, parseStateBlock, stripStateBlock, trimNarration, dynamicSampling, INSTRUCTIVE_TEMP_CEILING, worldSnapshot, ensureFactionBonds, addMemory } from './scene-state.js';
export { mentionsName } from './scene-utils.js';

// --- Providers & repetition & discovery ---
export { resolveBaseUrl, isOpenAICompatible, isSamplingFieldError, buildUpstreamRequest, createStreamNormalizer, normalizeProvider, normalizeProviderKey, SUPPORTED_PROVIDERS } from './providers.js';
export { firstSentence, similarity, isNearDuplicate, hasRepeatedOpening, pickOpeningDirective, dedupeHistory, buildRepetitionHint } from './repetition-guard.js';
export {
  parseCount, normalizeTags, parseQuery, matchScore, storyTimestamp,
  searchStories, searchSourcebooks, engagementScore, recencyScore, interestScore,
  discoveryScore, rankingScore, rankStories, topTags, formatRelative,
} from './discovery.js';
