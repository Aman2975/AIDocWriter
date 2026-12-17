import { createAnthropicClient, getAiModel } from '../lib/anthropic.js'

const VALID_TONES = new Set(['formal', 'casual', 'academic', 'technical', 'persuasive'])

/**
 * Action catalog for context-aware text transformations.
 * Each entry builds the focused instruction sent to the model.
 */
export const WRITING_ACTIONS = {
  grammar: {
    label: 'Fix Grammar & Spelling',
    buildPrompt: () =>
      'Correct all grammar, spelling, punctuation, and capitalization errors while preserving the author\'s exact voice, structure, and markdown formatting.',
  },
  rewrite: {
    label: 'Rewrite & Improve',
    buildPrompt: () =>
      'Rewrite the text to improve clarity, flow, and phrasing while strictly preserving the original meaning and markdown formatting.',
  },
  paraphrase: {
    label: 'Paraphrase',
    buildPrompt: () =>
      'Restructure the sentences and paraphrase the text using fresh wording while preserving the exact intended meaning.',
  },
  expand: {
    label: 'Expand Text',
    buildPrompt: () =>
      'Expand this text with relevant detail, clearer explanations, and concrete elaboration while matching the existing tone and style.',
  },
  summarize: {
    label: 'Summarize / Condense',
    buildPrompt: () =>
      'Condense and summarize this text into a tighter, concise version without losing key facts or meaning.',
  },
  readability: {
    label: 'Improve Readability',
    buildPrompt: () =>
      'Improve readability, vocabulary precision, and paragraph flow so the text is effortless to scan and understand.',
  },
  remove_repetition: {
    label: 'Remove Repetition',
    buildPrompt: () =>
      'Eliminate repetitive words, redundant phrases, and filler expressions while keeping the text natural and complete.',
  },
  polish_notes: {
    label: 'Polish Rough Notes',
    buildPrompt: () =>
      'Turn these rough notes or bullet fragments into clean, cohesive, well-structured writing.',
  },
  format: {
    label: 'Auto-Format Markdown',
    buildPrompt: () =>
      'Organize and format this text using clean Markdown (clear headings, bullet/numbered lists, emphasis) without altering the underlying content.',
  },
  tone: {
    label: 'Change Tone',
    buildPrompt: ({ tone = 'formal' }) => {
      const normalized = VALID_TONES.has(tone) ? tone : 'formal'
      return `Rewrite the text in a ${normalized} tone and writing style while keeping all facts and core meaning intact.`
    },
  },
  emoji_add: {
    label: 'Add Natural Emojis',
    buildPrompt: () =>
      'Insert a few natural, context-appropriate emojis where they enhance readability or warmth without overdoing it.',
  },
  emoji_remove: {
    label: 'Remove Emojis',
    buildPrompt: () =>
      'Remove all emojis from the text cleanly while keeping spacing, punctuation, and wording natural.',
  },
  translate: {
    label: 'Translate & Localize',
    buildPrompt: ({ targetLanguage = 'Spanish' }) =>
      `Translate and naturally localize this text into ${targetLanguage.trim() || 'Spanish'}. Preserve all Markdown formatting, links, and structure.`,
  },
  custom: {
    label: 'Custom Instruction',
    buildPrompt: ({ customInstruction }) =>
      `Follow this user instruction carefully: ${customInstruction}`,
  },
}

/**
 * Transform a selected text block using the configured AI model.
 * @param {{
 *   action: string,
 *   text: string,
 *   tone?: string,
 *   targetLanguage?: string,
 *   customInstruction?: string,
 *   documentContext?: string,
 * }} params
 */
export async function transformText({
  action,
  text,
  tone,
  targetLanguage,
  customInstruction,
  documentContext,
}) {
  const spec = WRITING_ACTIONS[action]
  if (!spec) {
    const err = new Error(`Unsupported writing action: ${action}`)
    err.statusCode = 400
    throw err
  }

  if (action === 'custom' && (!customInstruction || !customInstruction.trim())) {
    const err = new Error('customInstruction is required for custom action')
    err.statusCode = 400
    throw err
  }

  const client = createAnthropicClient()
  const instruction = spec.buildPrompt({ tone, targetLanguage, customInstruction })

  const system = [
    'You are a precision writing engine inside a Markdown document editor.',
    'Rules:',
    '1. Apply ONLY the requested transformation to the target text.',
    '2. Return ONLY the transformed text — no preamble, no explanations, no quotes, and no outer markdown code fences.',
    '3. Preserve Markdown syntax (headings, lists, bold, links) unless formatting changes are requested.',
    documentContext
      ? `\nSurrounding document context (for tone/terminology consistency only — do NOT include this in your output):\n${documentContext.slice(0, 3000)}`
      : '',
  ].filter(Boolean).join('\n')

  const response = await client.messages.create({
    model: getAiModel(),
    max_tokens: 2048,
    system,
    messages: [
      {
        role: 'user',
        content: `Task: ${instruction}\n\nTarget text:\n${text}`,
      },
    ],
  })

  const result = response.content
    .filter(block => block.type === 'text')
    .map(block => block.text)
    .join('')
    .trim()

  return { result, action }
}
