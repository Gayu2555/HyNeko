// Skema JSON + aturan umum untuk Story Architect prompt.
// Dipisah dari story-architect.js (prompt builder + parser).

export const SUGGESTION_SCHEMA = '{"suggestions":[{"title":"...","description":"...","why":"...","implications":"...","payload":{...}}]}'

export const CHARACTER_SCHEMA = '{"characters":[{"id":"","name":"","role":"","status":"active","description":""}]}'
export const RELATIONSHIP_SCHEMA = '{"relationships":[{"sourceId":"","targetId":"","type":"","history":"","status":"","emotionalDynamics":"","mutualFeelings":"","hiddenFeelings":"","sharedSecrets":"","conflicts":"","development":""}]}'
export const FACTION_SCHEMA = '{"factions":[{"id":"","name":"","description":"","objectives":"","leadership":"","members":[""],"hierarchy":"","resources":"","alliances":[""],"rivalries":[""],"internalConflicts":""}]}'
export const SCENE_SCHEMA = '{"scenes":[{"title":"","location":"","presentIds":[""],"absentIds":[""],"activeIds":[""],"events":"","context":"","entryConditions":"","exitConditions":""}]}'
export const CAST_SCHEMA = '{"characters":[{"name":"","role":"","status":"active","description":""}],"relationships":[{"sourceId":"","targetId":"","type":"","status":"","mutualFeelings":"","hiddenFeelings":"","development":""}],"factions":[{"name":"","description":"","objectives":"","leadership":"","members":[""]}],"scenes":[{"title":"","location":"","presentIds":[""],"absentIds":[""],"events":""}]}'

export const CAST_SCHEMAS = {
    character: CHARACTER_SCHEMA,
    relationship: RELATIONSHIP_SCHEMA,
    faction: FACTION_SCHEMA,
    scene: SCENE_SCHEMA,
    ensemble: CAST_SCHEMA,
}

// Skema per stage baru (4 stage). Stage castplot memuat cast + plotSetup
// sebagai satu payload agar saran tokoh dan alur datang bersamaan.
export const CASTPLOT_SCHEMA = '{"characters":[{"name":"","role":"","status":"active","description":""}],"relationships":[{"sourceId":"","targetId":"","type":"","status":"","mutualFeelings":"","hiddenFeelings":"","development":""}],"factions":[{"name":"","description":"","objectives":"","leadership":"","members":[""]}],"scenes":[{"title":"","location":"","presentIds":[""],"absentIds":[""],"events":""}],"plotSetup":{"structure":"","mainArc":"","details":""}}'

export const STAGE_SCHEMA = {
    premise: '{"genre":"","subgenre":"","setting":"","timePeriod":"","atmosphere":"","narrativeStyle":"","concept":"","direction":"","premise":"","mainConflict":"","theme":"","narrativeDirection":"","stakes":"","dramaticQuestion":""}',
    opening: '{"openingSituation":"","initialCircumstances":"","incitingIncident":"","firstEncounter":"","firstConflict":"","hook":"","world":{"history":"","society":"","politics":"","economy":"","technology":"","events":"","rules":""},"story":{"precedingEvents":"","relationships":"","pastConflicts":"","incidents":"","secrets":"","unresolved":"","circumstances":""}}',
    castplot: CASTPLOT_SCHEMA,
    // Alias lama tetap terbaca agar test/panggilan lama tidak pecah.
    description: '{"genre":"","subgenre":"","setting":"","timePeriod":"","atmosphere":"","narrativeStyle":"","concept":"","direction":""}',
    core: '{"premise":"","mainConflict":"","theme":"","narrativeDirection":"","stakes":"","dramaticQuestion":""}',
    beginning: '{"openingSituation":"","initialCircumstances":"","incitingIncident":"","firstEncounter":"","firstConflict":"","hook":""}',
    backstory: '{"world":{"history":"","society":"","politics":"","economy":"","technology":"","events":"","rules":""},"story":{"precedingEvents":"","relationships":"","pastConflicts":"","incidents":"","secrets":"","unresolved":"","circumstances":""}}',
    characters: CAST_SCHEMA,
    plot: '{"structure":"","mainArc":"","details":""}',
}

export const BIBLE_SCHEMA = '{"bible":{"storyOverview":"","corePremise":"","worldLore":"","historicalBackground":"","characters":[{"name":"","role":"","status":"active","description":""}],"relationships":[{"sourceId":"","targetId":"","type":"","status":"","mutualFeelings":"","hiddenFeelings":"","development":""}],"factions":[{"id":"","name":"","description":"","objectives":"","leadership":"","members":[""]}],"scenes":[{"title":"","location":"","presentIds":[""],"absentIds":[""],"events":""}],"ensembleArcs":[""],"narrativeStructure":"","mainPlot":"","secondaryPlots":[""],"openingScenario":"","roleplayInstructions":""},"plot":{"title":"","description":"","setting":"","narrator":"","openingLine":"","episode":"","about":"","tags":[""],"category":"Story Chat","characters":[{"name":"","role":"","status":"active","description":""}]}}'

export const REWRITE_SCHEMA = '{"description":"","about":"","episode":"","narrator":"","notes":""}'

export const COMMON_RULES = [
    'You are a Narrative Architect collaborating with the user on a roleplay story.',
    'The user is the director: you propose, the user decides. Never overwrite approved content.',
    'Maintain consistency with the approved story context.',
    'If context.userPersona is present, treat it as the user\'s character sheet: use it to decide what fits them, but do not invent details beyond it.',
    'Write in the same language the user uses in their custom direction or approved context: Indonesian if the user writes Indonesian, otherwise plain English. Keep proper nouns as-is.',
    'Use plain, concrete, modern language. Avoid poetic imagery, metaphors, cryptic fragments, ellipses for drama, and cinematic transitions such as "fade to black", "cut to black", or "scene fades in".',
    'Write like a clear story design document, not a novel. No atmospheric prose and no camera directions.',
    'State concrete facts: who, what, where, why, and what changes. Keep sentences direct and readable.',
    'Return ONLY valid JSON. No markdown fences and no prose outside the JSON.',
    'Be concise so the JSON always finishes within the output budget.',
].join(' ')

export const ACTION_MAX_TOKENS = {
    suggest: 2600,
    custom: 2600,
    review: 3000,
    bible: 4200,
    rewrite: 3000,
}
