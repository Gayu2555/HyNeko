const ALIASES = {
    anthropic: 'claude',
    'anthropic-compatible': 'claude',
    google: 'gemini',
    'google-gemini': 'gemini',
};

const NATIVE = new Set(['claude', 'gemini', 'cohere']);

const DEFAULT_BASES = {
    openai: 'https://api.openai.com/v1',
    claude: 'https://api.anthropic.com/v1',
    gemini: 'https://generativelanguage.googleapis.com',
    cohere: 'https://api.cohere.com',
    mistral: 'https://api.mistral.ai/v1',
    xai: 'https://api.x.ai/v1',
    deepseek: 'https://api.deepseek.com/v1',
    openrouter: 'https://openrouter.ai/api/v1',
};

function normalize(provider) {
    const name = String(provider || 'openai').toLowerCase();
    return ALIASES[name] || name;
}

function trimBase(baseUrl) {
    return String(baseUrl || '').replace(/\/+$/, '');
}

function hasApiVersion(base) {
    return /\/v\d+(?:beta|alpha)?$/i.test(base);
}

export function resolveBaseUrl(provider, baseUrl) {
    const raw = String(provider || '').toLowerCase();
    const base = trimBase(baseUrl);
    if (base) return base;
    if (raw === 'anthropic-compatible' || raw === 'openai-compatible' || raw === 'router') return '';
    return DEFAULT_BASES[normalize(provider)] || '';
}

function withV1(base) {
    return hasApiVersion(base) ? base : `${base}/v1`;
}

function withV1beta(base) {
    return hasApiVersion(base) ? base : `${base}/v1beta`;
}

function withV2(base) {
    if (/\/v2$/i.test(base)) return base;
    return `${base.replace(/\/v1$/i, '')}/v2`;
}

function clamp(value, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) return undefined;
    return Math.min(max, Math.max(min, number));
}

function cleanStop(stop) {
    const items = Array.isArray(stop) ? stop : typeof stop === 'string' ? stop.split(/\n|,/) : [];
    return items
        .map((item) => {
            const raw = String(item ?? '').replace(/\r/g, '');
            // Stop sequence berupa giliran pemain sengaja memakai newline di depan
            // agar hanya cocok saat model memulai baris baru, bukan di tengah kalimat.
            return raw.startsWith('\n') ? raw : raw.trim();
        })
        .filter((item) => item.trim())
        .slice(0, 4);
}

function penaltyMode(providerName, mode) {
    const value = String(mode || 'auto').toLowerCase();
    if (['openai', 'llama', 'vllm', 'off'].includes(value)) return value;
    if (['openai', 'openrouter', 'deepseek', 'mistral', 'xai'].includes(providerName)) return 'openai';
    return 'off';
}

function applyOpenAISampling(body, input, providerName, sampling = true) {
    if (!sampling) return;
    const topP = clamp(input.topP, 0, 1);
    if (topP !== undefined) body.top_p = topP;
    const minP = clamp(input.minP, 0, 1);
    if (minP !== undefined) body.min_p = minP;
    const noRepeat = clamp(input.noRepeatNgramSize, 0, 8);
    if (noRepeat) body.no_repeat_ngram_size = noRepeat;

    const stop = cleanStop(input.stop);
    if (stop.length) body.stop = stop;

    const mode = penaltyMode(providerName, input.penaltyMode);
    if (mode === 'openai') {
        const frequency = clamp(input.frequencyPenalty, -2, 2);
        const presence = clamp(input.presencePenalty, -2, 2);
        if (frequency !== undefined) body.frequency_penalty = frequency;
        if (presence !== undefined) body.presence_penalty = presence;
    } else if (mode === 'llama') {
        const repeat = clamp(input.repeatPenalty, 0.8, 2);
        if (repeat !== undefined) body.repeat_penalty = repeat;
    } else if (mode === 'vllm') {
        const repeat = clamp(input.repeatPenalty, 0.8, 2);
        if (repeat !== undefined) body.repetition_penalty = repeat;
    }
}

export function isOpenAICompatible(provider) {
    return !NATIVE.has(normalize(provider));
}

export function isSamplingFieldError(detail) {
    const text = String(detail || '').toLowerCase();
    if (!text) return false;
    const mentionsField = /(frequency_penalty|presence_penalty|top_p|min_p|no_repeat_ngram_size|repeat_penalty|repetition_penalty|stop_sequences|stop)/.test(text);
    const rejected = /(unknown|unsupported|unrecognized|not supported|unexpected|extra|invalid|unrecognized request argument)/.test(text);
    return mentionsField && rejected;
}

export function buildUpstreamRequest(input) {
    const {
        provider,
        baseUrl,
        apiKey = '',
        model,
        temperature = 0.8,
        maxTokens = 512,
        converted = {},
        sampling = true,
    } = input;

    const name = normalize(provider);
    const base = resolveBaseUrl(provider, baseUrl);

    if (name === 'claude') {
        const topP = sampling ? clamp(input.topP, 0, 1) : undefined;
        const stop = sampling ? cleanStop(input.stop) : [];
        return {
            kind: 'claude',
            url: `${withV1(base)}/messages`,
            headers: {
                'Content-Type': 'application/json',
                'anthropic-version': '2023-06-01',
                ...(apiKey ? { 'x-api-key': apiKey } : {}),
            },
            body: {
                model,
                ...(converted.system ? { system: converted.system } : {}),
                messages: converted.messages || [],
                ...(converted.tools ? { tools: converted.tools } : {}),
                max_tokens: maxTokens,
                temperature,
                ...(topP !== undefined ? { top_p: topP } : {}),
                ...(stop.length ? { stop_sequences: stop } : {}),
                stream: true,
            },
        };
    }

    if (name === 'gemini') {
        const keyQuery = apiKey ? `&key=${encodeURIComponent(apiKey)}` : '';
        const topP = sampling ? clamp(input.topP, 0, 1) : undefined;
        const stop = sampling ? cleanStop(input.stop) : [];
        return {
            kind: 'gemini',
            url: `${withV1beta(base)}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse${keyQuery}`,
            headers: { 'Content-Type': 'application/json' },
            body: {
                contents: converted.contents || [],
                ...(converted.systemInstruction ? { systemInstruction: converted.systemInstruction } : {}),
                ...(converted.tools ? { tools: converted.tools } : {}),
                generationConfig: {
                    temperature,
                    maxOutputTokens: maxTokens,
                    ...(topP !== undefined ? { topP } : {}),
                    ...(stop.length ? { stopSequences: stop } : {}),
                },
            },
        };
    }

    if (name === 'cohere') {
        const messages = (converted.messages || []).map((m) => ({
            role: m.role === 'CHATBOT' || m.role === 'assistant' ? 'assistant' : 'user',
            content: m.message ?? m.content ?? '',
        }));
        const topP = sampling ? clamp(input.topP, 0, 1) : undefined;
        const frequency = sampling ? clamp(input.frequencyPenalty, -2, 2) : undefined;
        const presence = sampling ? clamp(input.presencePenalty, -2, 2) : undefined;
        const stop = sampling ? cleanStop(input.stop) : [];
        return {
            kind: 'cohere',
            url: `${withV2(base)}/chat`,
            headers: {
                'Content-Type': 'application/json',
                ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
            },
            body: {
                model,
                ...(converted.preamble ? { preamble: converted.preamble } : {}),
                messages,
                temperature,
                max_tokens: maxTokens,
                ...(topP !== undefined ? { p: topP } : {}),
                ...(frequency !== undefined ? { frequency_penalty: frequency } : {}),
                ...(presence !== undefined ? { presence_penalty: presence } : {}),
                ...(stop.length ? { stop_sequences: stop } : {}),
                stream: true,
            },
        };
    }

    const body = {
        model,
        messages: converted.messages || [],
        ...(converted.tools ? { tools: converted.tools } : {}),
        max_tokens: maxTokens,
        temperature,
        stream: true,
    };
    applyOpenAISampling(body, input, name, sampling);
    return {
        kind: 'openai',
        url: `${base}/chat/completions`,
        headers: {
            'Content-Type': 'application/json',
            ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body,
    };
}

function openAIChunk(text) {
    return `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`;
}

function textFromEvent(kind, payload) {
    let data;
    try {
        data = JSON.parse(payload);
    } catch {
        return '';
    }

    if (kind === 'claude') {
        if (data.type === 'content_block_delta' && data.delta?.text) return openAIChunk(data.delta.text);
        if (data.type === 'error') return openAIChunk(`\n[upstream error: ${data.error?.message || 'unknown'}]\n`);
        return '';
    }

    if (kind === 'gemini') {
        const root = Array.isArray(data) ? data[data.length - 1] : data;
        const parts = root?.candidates?.[0]?.content?.parts || [];
        const text = parts.map((p) => p.text || '').join('');
        return text ? openAIChunk(text) : '';
    }

    if (kind === 'cohere') {
        if (data.type === 'content-delta' && data.delta?.message?.content?.text) {
            return openAIChunk(data.delta.message.content.text);
        }
        if (data.event_type === 'text-generation' && data.text) return openAIChunk(data.text);
        if (data.type === 'error') return openAIChunk(`\n[upstream error: ${data.message || 'unknown'}]\n`);
    }

    return '';
}

function normalizeFinishReason(value) {
    const text = String(value || '').toLowerCase();
    if (!text) return '';
    if (text.includes('max_tokens') || text.includes('length') || text.includes('max_output')) return 'length';
    if (text.includes('safety') || text.includes('blocked') || text.includes('content_filter')) return 'content_filter';
    return 'stop';
}

function finishReasonFromEvent(kind, data) {
    if (kind === 'claude') {
        if (data?.type === 'message_delta') return normalizeFinishReason(data.delta?.stop_reason);
        if (data?.type === 'message_stop') return 'stop';
        return '';
    }
    if (kind === 'gemini') {
        const root = Array.isArray(data) ? data[data.length - 1] : data;
        const reason = root?.candidates?.[0]?.finishReason;
        return reason ? normalizeFinishReason(reason) : '';
    }
    if (kind === 'cohere') {
        const reason = data?.delta?.finish_reason || data?.finish_reason;
        if (data?.type === 'message-end' || data?.type === 'message_end' || reason) return normalizeFinishReason(reason || 'stop');
        return '';
    }
    return normalizeFinishReason(data?.choices?.[0]?.finish_reason);
}

export function createStreamNormalizer(kind) {
    if (!kind || kind === 'openai') {
        return {
            push: (text) => text,
            flush: () => '',
        };
    }

    let buffer = '';
    let finishReason = '';

    const processLine = (line) => {
        const clean = line.replace(/\r$/, '');
        if (!clean.startsWith('data:')) return '';
        const payload = clean.slice(5).trim();
        if (!payload || payload === '[DONE]') return '';
        try {
            const data = JSON.parse(payload);
            const reason = finishReasonFromEvent(kind, data);
            if (reason) finishReason = reason;
        } catch { /* abaikan event non-JSON */ }
        return textFromEvent(kind, payload);
    };

    return {
        push(text) {
            buffer += text;
            let out = '';
            let index;
            while ((index = buffer.indexOf('\n')) >= 0) {
                const line = buffer.slice(0, index);
                buffer = buffer.slice(index + 1);
                out += processLine(line);
            }
            return out;
        },
        flush() {
            const rest = buffer;
            buffer = '';
            return rest ? processLine(rest) : '';
        },
        get finishReason() {
            return finishReason;
        },
    };
}
