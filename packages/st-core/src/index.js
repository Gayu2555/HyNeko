// @yume/st-core
// Titik masuk untuk backend engine hasil sync dari SillyTavern.
// Setelah menjalankan `npm run sync:core`, folder ./src berisi salinan
// backend SillyTavern (src/, server.js, default/, package.json).
//
// Contoh pakai (sidecar Node):
//   import { startBackend } from '@yume/st-core';
//   await startBackend();
//
// Catatan lisensi: kode turunan tetap AGPL-3.0.

export { startBackend } from './server-sidecar.js';
export { buildChatPrompt } from './prompt-builder.js';
export { expandMacros } from './macros.js';
export { selectWorldInfo, createWorldInfoState } from './world-info.js';
export { formatInstruct, INSTRUCT_PRESETS } from './instruct.js';
export { applyReasoning, parseReasoning, stripReasoning, applyReasoningToMessages, DEFAULT_REASONING_TEMPLATES, REASONING_EFFORT_MAP } from './reasoning.js';
export { renderPromptManager, DEFAULT_PROMPT_BLOCKS } from './prompt-manager.js';
export { countText, countMessage, countMessages, resolveBudget, fitHistory } from './context-manager.js';
export { convertPrompt, convertOpenAIMessages, convertClaudeMessages, convertGooglePrompt, convertCohereMessages } from './prompt-converters.js';