import Anthropic from '@anthropic-ai/sdk'

export const DEFAULT_MODEL = process.env.ANTHROPIC_MODEL || 'claude-haiku-4-5-20251001'

/** Return true when an AI provider key is configured. */
export function isAiConfigured() {
  return !!process.env.ANTHROPIC_API_KEY
}

/** Create a configured Anthropic SDK client (supports optional custom baseURL). */
export function createAnthropicClient() {
  if (!process.env.ANTHROPIC_API_KEY) {
    const err = new Error('ANTHROPIC_API_KEY is not configured')
    err.statusCode = 503
    throw err
  }
  const opts = { apiKey: process.env.ANTHROPIC_API_KEY }
  if (process.env.ANTHROPIC_BASE_URL) {
    opts.baseURL = process.env.ANTHROPIC_BASE_URL
  }
  return new Anthropic(opts)
}

/** Resolve the configured model ID dynamically at request time. */
export function getAiModel() {
  return process.env.ANTHROPIC_MODEL || DEFAULT_MODEL
}
