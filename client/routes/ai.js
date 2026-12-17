import { Router } from 'express'
import { isAiConfigured } from '../lib/anthropic.js'
import { transformText, WRITING_ACTIONS } from '../services/aiWriter.js'

export function createAiRoutes() {
  const router = Router()

  router.get('/ai/status', (_req, res) => {
    res.json({
      enabled: isAiConfigured(),
      actions: Object.entries(WRITING_ACTIONS).map(([id, def]) => ({ id, label: def.label })),
    })
  })

  router.post('/ai/transform', async (req, res) => {
    const { action, text, tone, targetLanguage, customInstruction, documentContext } = req.body ?? {}

    if (!action || typeof action !== 'string') {
      return res.status(400).json({ error: 'action is required' })
    }
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'Select text or place your cursor in a paragraph first' })
    }

    try {
      const output = await transformText({
        action,
        text,
        tone,
        targetLanguage,
        customInstruction,
        documentContext,
      })
      res.json(output)
    } catch (err) {
      const status = err.statusCode || 500
      res.status(status).json({ error: err.message || 'AI transformation failed' })
    }
  })

  return router
}
