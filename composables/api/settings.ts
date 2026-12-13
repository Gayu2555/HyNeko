// Opsi prompt/model dari localStorage + persistensi.
// Dipecah dari useApi.ts: hanya urusan opts/blocks/persist.

import { reactive } from 'vue'
import type { PromptBlock, PromptOptions, SharedApiState } from './shared'
import { DEFAULT_BLOCKS, loadBlocks } from './shared'

export function createInitialOpts(): PromptOptions {
  return reactive<PromptOptions>({
    charName: localStorage.getItem('yume_char') || 'Jasmine',
    charDescription: localStorage.getItem('yume_char_desc') || '',
    scenario: localStorage.getItem('yume_scenario') || '',
    userName: 'User',
    personaDescription: localStorage.getItem('yume_persona') || '',
    worldInfoJson: localStorage.getItem('yume_wi') || '[]',
    instructPreset: localStorage.getItem('yume_instruct') || 'none',
    reasoningName: localStorage.getItem('yume_reasoning') || 'Think XML',
    model: localStorage.getItem('yume_model') || 'gpt-4o-mini',
    contextSize: Number(localStorage.getItem('yume_context_size')) || 8192,
    maxTokens: Number(localStorage.getItem('yume_max_tokens')) || 512,
    temperature: Number(localStorage.getItem('yume_temperature')) || 0.8,
    topP: Number(localStorage.getItem('yume_top_p') ?? 0.95),
    frequencyPenalty: Number(localStorage.getItem('yume_freq_penalty') ?? 0.2),
    presencePenalty: Number(localStorage.getItem('yume_pres_penalty') ?? 0),
    repeatPenalty: Number(localStorage.getItem('yume_repeat_penalty') ?? 1.08),
    stop: localStorage.getItem('yume_stop') || '',
    penaltyMode: (localStorage.getItem('yume_penalty_mode') as PromptOptions['penaltyMode']) || 'auto',
    glossary: localStorage.getItem('yume_glossary') || '',
    directorIntensity: Number(localStorage.getItem('yume_director')) || 1,
    dynamicSampling: localStorage.getItem('yume_dynamic_sampling') !== '0',
    autoUpdateWorld: localStorage.getItem('yume_auto_world') !== '0',
    multiSpeaker: localStorage.getItem('yume_multi_speaker') === '1',
    nsfw: localStorage.getItem('yume_nsfw') === '1',
    customUrl: localStorage.getItem('yume_custom_url') ?? '',
    provider: localStorage.getItem('yume_provider') || 'openai',
    apiKey: '',
    systemPrompt: localStorage.getItem('yume_sysprompt') || 'You are a roleplay character. Stay in character.',
  })
}

export function persistSettings(shared: SharedApiState, blocks: PromptBlock[]) {
  const { base, apiToken, opts } = shared
  localStorage.setItem('yume_api_base', base.value)
  localStorage.setItem('yume_api_token', apiToken.value)
  localStorage.setItem('yume_char', opts.charName)
  localStorage.setItem('yume_char_desc', opts.charDescription)
  localStorage.setItem('yume_scenario', opts.scenario)
  localStorage.setItem('yume_persona', opts.personaDescription)
  localStorage.setItem('yume_wi', opts.worldInfoJson)
  localStorage.setItem('yume_instruct', opts.instructPreset)
  localStorage.setItem('yume_reasoning', opts.reasoningName)
  localStorage.setItem('yume_model', opts.model)
  localStorage.setItem('yume_context_size', String(opts.contextSize))
  localStorage.setItem('yume_max_tokens', String(opts.maxTokens))
  localStorage.setItem('yume_temperature', String(opts.temperature))
  localStorage.setItem('yume_top_p', String(opts.topP))
  localStorage.setItem('yume_freq_penalty', String(opts.frequencyPenalty))
  localStorage.setItem('yume_pres_penalty', String(opts.presencePenalty))
  localStorage.setItem('yume_repeat_penalty', String(opts.repeatPenalty))
  localStorage.setItem('yume_stop', opts.stop)
  localStorage.setItem('yume_penalty_mode', opts.penaltyMode)
  localStorage.setItem('yume_glossary', opts.glossary)
  localStorage.setItem('yume_director', String(opts.directorIntensity))
  localStorage.setItem('yume_dynamic_sampling', opts.dynamicSampling ? '1' : '0')
  localStorage.setItem('yume_auto_world', opts.autoUpdateWorld ? '1' : '0')
  localStorage.setItem('yume_multi_speaker', opts.multiSpeaker ? '1' : '0')
  localStorage.setItem('yume_nsfw', opts.nsfw ? '1' : '0')
  localStorage.setItem('yume_custom_url', opts.customUrl)
  localStorage.setItem('yume_provider', opts.provider)
  localStorage.setItem('yume_sysprompt', opts.systemPrompt)
  localStorage.setItem('yume_blocks', JSON.stringify(blocks))
  localStorage.removeItem('yume_apikey')
}

export function createSettingsActions(shared: SharedApiState) {
  const { blocks } = shared

  function persist() {
    persistSettings(shared, blocks.value)
  }

  function moveBlock(i: number, dir: -1 | 1) {
    const j = i + dir
    if (j < 0 || j >= blocks.value.length) return
    const arr = blocks.value
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
  }

  function resetBlocks() {
    blocks.value = DEFAULT_BLOCKS.map((b) => ({ ...b }))
  }

  return { persist, moveBlock, resetBlocks }
}

export { loadBlocks }
