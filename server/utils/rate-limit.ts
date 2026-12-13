// Re-export dari st-core (JS murni, bisa diuji node:test).
// @ts-ignore - pure JS module shared with the test suite
import { checkRateLimit, resetAllRateLimits, resetRateLimit, LOGIN_RATE_LIMIT, LOGIN_RATE_WINDOW_MS, REGISTER_RATE_LIMIT, REGISTER_RATE_WINDOW_MS, LLM_RATE_LIMIT, LLM_RATE_WINDOW_MS } from '~~/packages/st-core/src/rate-limit.js'

export { checkRateLimit, resetAllRateLimits, resetRateLimit, LOGIN_RATE_LIMIT, LOGIN_RATE_WINDOW_MS, REGISTER_RATE_LIMIT, REGISTER_RATE_WINDOW_MS, LLM_RATE_LIMIT, LLM_RATE_WINDOW_MS }
export type { RateLimitResult } from '~~/packages/st-core/src/rate-limit.js'
